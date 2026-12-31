import io
import os
import re
import sys
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import List, Optional

# Ensure project root is on sys.path so running from inside backend/ works seamlessly
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(CURRENT_DIR)
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)
if CURRENT_DIR not in sys.path:
    sys.path.insert(0, CURRENT_DIR)

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from backend.ai_detector import EVIDENCE_DIR, ML_WEIGHTS_PATH, STATIC_DIR, detect_road_damage, get_yolo_model
from backend.ml.severity import (
    LOW_CONFIDENCE_THRESHOLD,
    MIN_DETECTION_CONF,
    USER_REPORTABLE_CLASSES,
    VALID_DETECTION_SOURCES,
    enforce_low_confidence_guardrail,
    get_supported_ai_classes,
    get_supported_canonical_classes,
)
from backend.contractors import (
    enrich_road_dict,
    get_contractor_detail,
    get_contractors_rollup,
    normalize_region_filter,
)
from backend.database import Base, backfill_derived_state, engine, get_db, run_schema_migrations
from backend.models import Complaint, Road
from backend.routing import RoutingServiceError, compute_smooth_routes, get_nearby_hazards
from backend.seed import AUTHORITY_ROUTING, REGION_ROUTING, seed_database
from backend.state_engine import (
    ACCEPTED_COMPLAINT_STATUSES,
    RESOLVED_STATUSES,
    compute_active_deduction,
    compute_region_snapshot,
    is_active_status,
    is_resolved_status,
    recalculate_road_state,
)

MAX_UPLOAD_BYTES = 8 * 1024 * 1024  # 8 MB limit for evidence / repair-proof uploads
ALLOWED_IMAGE_TYPES = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}
ALLOWED_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def _initialize_database():
    """Creates tables, runs safe idempotent migrations, seeds missing regions, and backfills state."""
    Base.metadata.create_all(bind=engine)
    run_schema_migrations()
    seed_database()
    backfill_derived_state()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    _initialize_database()
    yield


app = FastAPI(
    title="RoadWatch Backend API",
    description="AI-Powered Civic Road Accountability Platform API (Supporting Kothri Kalan MP & Bengaluru BBMP)",
    version="1.3.0",
    lifespan=lifespan,
)

# Enable CORS for local Vite dev server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount static evidence directory
os.makedirs(EVIDENCE_DIR, exist_ok=True)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


def calculate_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Euclidean approx distance in degrees squared."""
    return (lat1 - lat2) ** 2 + (lon1 - lon2) ** 2


def find_nearest_road(lat: float, lon: float, db: Session, region: Optional[str] = None) -> Optional[Road]:
    """Finds the nearest road polyline to the given coordinates, auto-detecting region if needed."""
    if not region:
        # Lat < 18.0 is South India / Bengaluru; Lat >= 18.0 is Central India / MP
        region = "BLR" if lat < 18.0 else "MP"

    query = db.query(Road).filter(Road.region == region)
    roads = query.all()
    if not roads:
        roads = db.query(Road).all()

    if not roads:
        return None

    best_road = None
    min_dist = float("inf")

    for r in roads:
        coords = r.coordinates or []
        for pt in coords:
            d = calculate_distance(lat, lon, pt[0], pt[1])
            if d < min_dist:
                min_dist = d
                best_road = r

    return best_road or roads[0]


def generate_tracking_id(db: Session, region: str) -> str:
    """Generates a collision-free sequential tracking ID (e.g. RW-BLR-013)."""
    prefix = "RW-BLR" if region == "BLR" else "RW-2026"
    pattern = re.compile(rf"^{re.escape(prefix)}-(\d+)$")
    existing_ids = db.query(Complaint.tracking_id).filter(Complaint.tracking_id.like(f"{prefix}-%")).all()
    max_num = 0
    for (tid,) in existing_ids:
        if not tid:
            continue
        m = pattern.match(str(tid).strip())
        if m:
            max_num = max(max_num, int(m.group(1)))
    return f"{prefix}-{(max_num + 1):03d}"


def resolve_complaint_by_identifier(db: Session, identifier: str) -> Optional[Complaint]:
    """Finds a complaint by tracking_id (case-insensitive) or numeric primary key id."""
    text_id = (identifier or "").strip()
    if not text_id:
        return None

    by_tracking = (
        db.query(Complaint)
        .options(joinedload(Complaint.road))
        .filter(func.lower(Complaint.tracking_id) == text_id.lower())
        .first()
    )
    if by_tracking:
        return by_tracking

    if text_id.isdigit():
        return (
            db.query(Complaint)
            .options(joinedload(Complaint.road))
            .filter(Complaint.id == int(text_id))
            .first()
        )
    return None


def load_enriched_road(db: Session, road_id: Optional[int], include_full_complaints: bool = False):
    """Fetches a freshly serialized Road dict (with live DLP status & complaints)."""
    if road_id is None:
        return None
    road = (
        db.query(Road)
        .options(joinedload(Road.complaints))
        .filter(Road.id == road_id)
        .first()
    )
    if not road:
        return None
    return enrich_road_dict(road, include_full_complaints=include_full_complaints)


def _apply_repair_cost(road: Optional[Road], complaint: Complaint, new_cost_cr: Optional[float]):
    """Applies incremental repair spend delta (Crores -> Lakhs) onto parent road budget."""
    if new_cost_cr is None:
        return
    if new_cost_cr < 0:
        raise HTTPException(status_code=400, detail="repair_cost_cr must be non-negative.")

    prev_cost_cr = float(complaint.repair_cost_cr or 0.0)
    delta_cr = float(new_cost_cr) - prev_cost_cr
    complaint.repair_cost_cr = round(float(new_cost_cr), 4)

    if road is not None and abs(delta_cr) > 1e-6:
        delta_lakhs = delta_cr * 100.0
        road.budget_spent = round(max(0.0, float(road.budget_spent or 0.0) + delta_lakhs), 2)
        road.budget_unspent = round(
            max(0.0, float(road.budget_released or 0.0) - float(road.budget_spent or 0.0)),
            2,
        )


def _normalize_target_status(raw_status: str) -> str:
    cleaned = (raw_status or "").strip()
    if cleaned not in ACCEPTED_COMPLAINT_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status '{raw_status}'. Allowed: {', '.join(ACCEPTED_COMPLAINT_STATUSES)}",
        )
    if cleaned in ("Repaired", "Closed"):
        return "Resolved"
    return cleaned


def _sla_hours_for_severity(severity: str) -> int:
    return {
        "Critical": 48,
        "High": 168,
        "Medium": 360,
        "Low": 720,
    }.get(severity, 168)


def _build_routing(region: str, road: Optional[Road]):
    road_type = road.road_type if road else "MDR"
    region_map = REGION_ROUTING.get(region, REGION_ROUTING["BLR"])
    routing_info = region_map.get(road_type, region_map.get("MDR", AUTHORITY_ROUTING["MDR"]))
    routed_auth_text = routing_info["authority"]
    if region == "BLR" and road and road.bbmp_division:
        routed_auth_text = f"{routed_auth_text} ({road.bbmp_division} Division)"
    return road_type, routed_auth_text, routing_info["escalation"]


def _save_validated_image_upload(file_bytes: bytes, content_type: str, filename: str, prefix: str = "rw_after") -> str:
    """Validates image type, size, and decodability before saving into static/evidence/."""
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded image file is empty.")
    if len(file_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=400,
            detail=f"Image exceeds maximum allowed size ({MAX_UPLOAD_BYTES // (1024 * 1024)} MB).",
        )

    ext = os.path.splitext(filename or "")[1].lower()
    ctype = (content_type or "").split(";")[0].strip().lower()
    if ctype not in ALLOWED_IMAGE_TYPES and ext not in ALLOWED_IMAGE_EXTS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported image type. Upload JPG, PNG, or WebP.",
        )

    try:
        with Image.open(io.BytesIO(file_bytes)) as img:
            img.verify()
        # Re-open and convert safely to clean JPEG so stored evidence renders universally
        with Image.open(io.BytesIO(file_bytes)) as img_to_save:
            rgb_img = img_to_save.convert("RGB")
            rgb_img.thumbnail((1600, 1600))
            out_name = f"{prefix}_{uuid.uuid4().hex[:10]}.jpg"
            out_path = os.path.join(EVIDENCE_DIR, out_name)
            rgb_img.save(out_path, "JPEG", quality=88)
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise HTTPException(status_code=400, detail="Invalid or corrupted image file.") from exc

    return f"/static/evidence/{out_name}"


# ---------- Request Schemas ----------

class CreateComplaintRequest(BaseModel):
    road_id: Optional[int] = None
    region: Optional[str] = None
    damage_type: Optional[str] = None
    defect_type: Optional[str] = None
    severity: str = Field("High", pattern="^(Low|Medium|High|Critical)$")
    confidence: Optional[float] = Field(None, ge=0.0, le=1.0)
    ai_confidence: Optional[float] = Field(None, ge=0.0, le=1.0)
    detection_source: str = Field("User-Reported")
    needs_human_review: bool = Field(False)
    latitude: Optional[float] = Field(None, ge=-90.0, le=90.0)
    lat: Optional[float] = Field(None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(None, ge=-180.0, le=180.0)
    lng: Optional[float] = Field(None, ge=-180.0, le=180.0)
    evidence_image_url: Optional[str] = None
    evidence_url: Optional[str] = None
    agency: Optional[str] = None
    status: str = Field("Open")
    resolution_notes: Optional[str] = None


class UpdateComplaintRequest(BaseModel):
    status: Optional[str] = None
    resolution_notes: Optional[str] = None
    resolved_by_role: Optional[str] = None
    after_image_url: Optional[str] = None
    repair_cost_cr: Optional[float] = Field(None, ge=0.0)


class BulkRepairRequest(BaseModel):
    resolution_notes: Optional[str] = None
    resolved_by_role: Optional[str] = None
    repair_cost_cr: Optional[float] = Field(None, ge=0.0)


class UpdateRoadRequest(BaseModel):
    budget_sanctioned: Optional[float] = Field(None, ge=0.0)
    sanctioned_cr: Optional[float] = Field(None, ge=0.0)
    budget_released: Optional[float] = Field(None, ge=0.0)
    released_cr: Optional[float] = Field(None, ge=0.0)
    budget_spent: Optional[float] = Field(None, ge=0.0)
    spent_cr: Optional[float] = Field(None, ge=0.0)
    rhi: Optional[float] = Field(None, ge=0.0, le=100.0)
    base_rhi: Optional[float] = Field(None, ge=0.0, le=100.0)
    dlp_expiry_date: Optional[str] = None
    dlp_validity: Optional[str] = None
    dlp_period: Optional[str] = None
    last_repaired_date: Optional[str] = None


class SmoothRouteRequest(BaseModel):
    start_lat: float = Field(..., ge=-90.0, le=90.0)
    start_lng: float = Field(..., ge=-180.0, le=180.0)
    end_lat: float = Field(..., ge=-90.0, le=90.0)
    end_lng: float = Field(..., ge=-180.0, le=180.0)
    vehicle_mode: str = Field("two_wheeler", pattern="^(two_wheeler|car)$")
    region: Optional[str] = None


# ---------- Health & ML Endpoints ----------

@app.get("/api/health")
def health_check():
    return {
        "status": "healthy",
        "service": "RoadWatch AI Platform API",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "ai_engine": "YOLOv8 + OpenCV/PIL",
        "weights_path": ML_WEIGHTS_PATH,
        "weights_exists": os.path.exists(ML_WEIGHTS_PATH),
        "supported_regions": ["MP (Kothri Kalan / Sehore)", "BLR (Bengaluru Urban BBMP)"]
    }


@app.get("/api/ml/status")
def get_ml_status():
    """Returns runtime status of the canonical YOLOv8 ML model & exact trained classes."""
    try:
        model = get_yolo_model()
        raw_names = model.names if model and hasattr(model, "names") else {}
        return {
            "status": "ready" if model is not None else "unavailable",
            "model_architecture": "Ultralytics YOLOv8",
            "weights_file": ML_WEIGHTS_PATH,
            "weights_exists": os.path.exists(ML_WEIGHTS_PATH),
            "classes": raw_names,
            "supported_ai_classes": get_supported_ai_classes(model),
            "supported_canonical_classes": get_supported_canonical_classes(model),
            "user_reportable_classes": USER_REPORTABLE_CLASSES,
            "min_detection_conf": MIN_DETECTION_CONF,
            "low_confidence_threshold": LOW_CONFIDENCE_THRESHOLD,
            "sla_matrix": {
                "Critical": "48 Hours (Cave-in or ≥15% bbox area; high-conf only)",
                "High": "7 Days (Pothole / Waterlogging ≥7% bbox area or Alligator Crack ≥5%)",
                "Medium": "15 Days (Crack / Missing Signage, 3–7% area, or low-conf capped <45%)",
                "Low": "30 Days (<3% bbox area)"
            }
        }
    except Exception as e:
        return {
            "status": "error",
            "detail": str(e)
        }


@app.post("/api/inspect/analyze")
async def analyze_for_review(file: UploadFile = File(...)):
    """
    Side-effect-free Step 1 AI inspection endpoint.
    Runs canonical YOLOv8 (`backend/ml/weights/best.pt`), saves an annotated
    preview image (or clean preview when empty), and returns structured results
    for user review. NEVER creates a complaint or modifies road RHI in the DB.
    """
    image_bytes = await file.read()
    if not image_bytes:
        raise HTTPException(status_code=400, detail="Empty image uploaded.")
    if len(image_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=400,
            detail=f"Image exceeds maximum allowed size ({MAX_UPLOAD_BYTES // (1024 * 1024)} MB).",
        )

    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            img.verify()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise HTTPException(status_code=400, detail="Invalid or corrupted image file.") from exc

    return detect_road_damage(
        image_bytes,
        filename_hint=file.filename or "upload.jpg",
        save_preview_when_empty=True,
    )


@app.post("/api/ml/analyze")
async def analyze_image_endpoint(file: UploadFile = File(...)):
    """Direct ML model test endpoint (accepts image, returns raw detection + SLA mapping)."""
    image_bytes = await file.read()
    if not image_bytes:
        raise HTTPException(status_code=400, detail="Empty image uploaded.")
    from backend.ml.analyzer import analyze_image
    return analyze_image(image_bytes)


# ---------- Summary & Overview Endpoints (100% DB-Backed) ----------

@app.get("/api/stats")
def get_stats(region: Optional[str] = None, db: Session = Depends(get_db)):
    return compute_region_snapshot(db=db, region=region)


@app.get("/api/overview")
def get_overview(region: Optional[str] = None, db: Session = Depends(get_db)):
    return compute_region_snapshot(db=db, region=region)


# ---------- Roads Endpoints ----------

@app.get("/api/roads")
def get_roads(region: Optional[str] = None, limit: int = 200, db: Session = Depends(get_db)):
    """Returns monitored roads with polylines, contractor details, budget breakdown, DLP status, and health scores."""
    today = datetime.now(timezone.utc).date()
    query = db.query(Road).options(joinedload(Road.complaints))
    norm_region = normalize_region_filter(region)
    if norm_region:
        query = query.filter(Road.region == norm_region)

    roads = query.limit(limit).all()
    return [enrich_road_dict(r, today=today, include_full_complaints=False) for r in roads]


@app.get("/api/roads/{road_id}")
def get_road_detail(road_id: int, db: Session = Depends(get_db)):
    road = load_enriched_road(db, road_id, include_full_complaints=True)
    if not road:
        raise HTTPException(status_code=404, detail="Road not found")
    return road


@app.patch("/api/roads/{road_id}")
def update_road(road_id: int, payload: UpdateRoadRequest, db: Session = Depends(get_db)):
    """Updates editable road audit fields and returns updated road + recalculated region summary."""
    road = db.query(Road).filter(Road.id == road_id).first()
    if not road:
        raise HTTPException(status_code=404, detail="Road not found")

    if payload.sanctioned_cr is not None:
        road.budget_sanctioned = round(payload.sanctioned_cr * 100.0, 2)
    elif payload.budget_sanctioned is not None:
        road.budget_sanctioned = round(payload.budget_sanctioned, 2)

    if payload.released_cr is not None:
        road.budget_released = round(payload.released_cr * 100.0, 2)
    elif payload.budget_released is not None:
        road.budget_released = round(payload.budget_released, 2)

    if payload.spent_cr is not None:
        road.budget_spent = round(payload.spent_cr * 100.0, 2)
    elif payload.budget_spent is not None:
        road.budget_spent = round(payload.budget_spent, 2)

    if (
        payload.budget_released is not None
        or payload.released_cr is not None
        or payload.budget_spent is not None
        or payload.spent_cr is not None
    ):
        road.budget_unspent = round(
            max(0.0, float(road.budget_released or 0.0) - float(road.budget_spent or 0.0)),
            2,
        )

    if payload.dlp_validity is not None:
        road.dlp_expiry_date = payload.dlp_validity.strip() or None
    elif payload.dlp_expiry_date is not None:
        road.dlp_expiry_date = payload.dlp_expiry_date.strip() or None

    if payload.dlp_period is not None:
        road.dlp_period = payload.dlp_period.strip() or None

    if payload.last_repaired_date is not None:
        road.last_repaired_date = payload.last_repaired_date.strip() or None

    if payload.base_rhi is not None:
        road.base_rhi = round(payload.base_rhi, 1)
    elif payload.rhi is not None:
        active_complaints = db.query(Complaint).filter(Complaint.road_id == road.id).all()
        deduction = compute_active_deduction(active_complaints)
        road.base_rhi = round(min(100.0, max(0.0, float(payload.rhi) + deduction)), 1)

    recalculate_road_state(db, road.id)
    db.commit()

    return {
        "road": load_enriched_road(db, road.id, include_full_complaints=True),
        "summary": compute_region_snapshot(db, region=road.region),
    }


@app.post("/api/roads/{road_id}/repair")
def bulk_repair_road(
    road_id: int,
    payload: Optional[BulkRepairRequest] = None,
    db: Session = Depends(get_db),
):
    """
    Marks all active complaints on `road_id` as Resolved, optionally adds repair
    spend to road budget, recalculates live RHI & DLP status, and returns fresh summary.
    """
    road = db.query(Road).filter(Road.id == road_id).first()
    if not road:
        raise HTTPException(status_code=404, detail="Road not found")

    body = payload or BulkRepairRequest()
    now_utc = datetime.now(timezone.utc)
    note_text = (body.resolution_notes or "").strip() or "Stretch-level repair completed and logged in civic audit."
    role_text = (body.resolved_by_role or "").strip() or "Field Engineer"

    all_complaints = db.query(Complaint).filter(Complaint.road_id == road_id).all()
    resolved_ticket_ids: List[str] = []

    for comp in all_complaints:
        if is_active_status(comp.status):
            comp.status = "Resolved"
            comp.resolved_at = now_utc
            comp.resolution_notes = note_text
            comp.resolved_by_role = role_text
            comp.updated_at = now_utc
            resolved_ticket_ids.append(comp.tracking_id)

    if body.repair_cost_cr is not None and body.repair_cost_cr > 0:
        added_lakhs = float(body.repair_cost_cr) * 100.0
        road.budget_spent = round(max(0.0, float(road.budget_spent or 0.0) + added_lakhs), 2)
        road.budget_unspent = round(
            max(0.0, float(road.budget_released or 0.0) - float(road.budget_spent or 0.0)),
            2,
        )

    recalculate_road_state(db, road.id, mark_repaired=True)
    db.commit()

    return {
        "road": load_enriched_road(db, road.id, include_full_complaints=True),
        "resolved_ticket_ids": resolved_ticket_ids,
        "summary": compute_region_snapshot(db, region=road.region),
    }


# ---------- Contractors Endpoints (100% Live DB Computation) ----------

@app.get("/api/contractors")
def list_contractors(
    region: Optional[str] = Query(None, description="Optional region code or alias (MP, BLR, kothri_kalan, bengaluru, ALL)"),
    db: Session = Depends(get_db),
):
    """Returns contractor-level accountability rollups sorted lowest-performing/highest-risk first."""
    return get_contractors_rollup(db=db, region=region)


@app.get("/api/contractors/{contractor_slug}")
def read_contractor_detail(
    contractor_slug: str,
    region: Optional[str] = Query(None, description="Optional region code or alias (MP, BLR, kothri_kalan, bengaluru, ALL)"),
    db: Session = Depends(get_db),
):
    """Returns a single contractor's aggregated scorecard, assigned roads, and open complaints."""
    detail = get_contractor_detail(db=db, contractor_slug=contractor_slug, region=region)
    if not detail:
        raise HTTPException(status_code=404, detail="Contractor not found")
    return detail


# ---------- Complaints Lifecycle Endpoints ----------

@app.get("/api/complaints")
def get_complaints(
    region: Optional[str] = None,
    severity: Optional[str] = None,
    status: Optional[str] = None,
    road_id: Optional[int] = None,
    db: Session = Depends(get_db)
):
    """Returns complaints with evidence URLs, resolution metadata, SLA, and routing info."""
    query = db.query(Complaint).options(joinedload(Complaint.road))
    norm_region = normalize_region_filter(region)
    if norm_region:
        query = query.filter(Complaint.region == norm_region)
    if severity and severity != "All":
        query = query.filter(Complaint.severity == severity)
    if status and status != "All":
        if status == "Active":
            query = query.filter(Complaint.status.notin_(RESOLVED_STATUSES))
        elif status == "Resolved":
            query = query.filter(Complaint.status.in_(RESOLVED_STATUSES))
        else:
            query = query.filter(Complaint.status == status)
    if road_id:
        query = query.filter(Complaint.road_id == road_id)

    complaints = query.order_by(Complaint.created_at.desc()).all()
    return [c.to_dict() for c in complaints]


@app.get("/api/complaints/{ticket_or_id}")
def get_complaint_detail(ticket_or_id: str, db: Session = Depends(get_db)):
    complaint = resolve_complaint_by_identifier(db, ticket_or_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Complaint not found")
    return complaint.to_dict()


@app.post("/api/complaints")
def create_complaint(payload: CreateComplaintRequest, db: Session = Depends(get_db)):
    """Persists a new defect complaint, recalculates parent road state, and returns refreshed summary."""
    damage_type = (payload.damage_type or payload.defect_type or "Pothole").strip()
    target_status = _normalize_target_status(payload.status)

    lat = payload.latitude if payload.latitude is not None else payload.lat
    lng = payload.longitude if payload.longitude is not None else payload.lng

    road = None
    if payload.road_id is not None:
        road = db.query(Road).filter(Road.id == payload.road_id).first()
        if not road:
            raise HTTPException(status_code=404, detail=f"Road {payload.road_id} not found")

    # Fill missing coords from the selected road midpoint when omitted
    if (lat is None or lng is None) and road and road.coordinates:
        mid_pt = road.coordinates[len(road.coordinates) // 2]
        lat = float(mid_pt[0]) if lat is None else lat
        lng = float(mid_pt[1]) if lng is None else lng

    if lat is None or lng is None:
        effective_region_hint = normalize_region_filter(payload.region) or (road.region if road else "BLR")
        if effective_region_hint == "MP":
            lat, lng = (23.0775 if lat is None else lat), (76.8513 if lng is None else lng)
        else:
            lat, lng = (12.945 if lat is None else lat), (77.585 if lng is None else lng)

    effective_region = normalize_region_filter(payload.region) or ("BLR" if lat < 18.0 else "MP")
    if road is None:
        road = find_nearest_road(lat, lng, db, region=effective_region)

    final_region = road.region if road else effective_region
    _, default_authority, escalation_ladder = _build_routing(final_region, road)
    routed_auth_text = (payload.agency or "").strip() or default_authority

    now_utc = datetime.now(timezone.utc)
    tracking_id = generate_tracking_id(db, final_region)
    evidence_url = (payload.evidence_image_url or payload.evidence_url or "/static/evidence/blr_pothole_02.jpg").strip()

    detection_source = (payload.detection_source or "User-Reported").strip()
    if detection_source not in VALID_DETECTION_SOURCES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid detection_source '{detection_source}'. Allowed: {', '.join(VALID_DETECTION_SOURCES)}",
        )

    if detection_source == "User-Reported":
        stored_ai_conf = None
        stored_conf = 0.0
    else:
        raw_conf = payload.ai_confidence if payload.ai_confidence is not None else payload.confidence
        stored_ai_conf = round(float(raw_conf), 3) if raw_conf is not None else None
        stored_conf = stored_ai_conf if stored_ai_conf is not None else 0.0

    final_severity, enforced_review = enforce_low_confidence_guardrail(
        severity=payload.severity,
        ai_confidence=stored_ai_conf,
        detection_source=detection_source,
    )
    needs_review = bool(payload.needs_human_review or enforced_review)
    sla_deadline = now_utc + timedelta(hours=_sla_hours_for_severity(final_severity))

    complaint = Complaint(
        region=final_region,
        tracking_id=tracking_id,
        road_id=road.id if road else None,
        damage_type=damage_type,
        severity=final_severity,
        confidence=stored_conf,
        ai_confidence=stored_ai_conf,
        detection_source=detection_source,
        needs_human_review=needs_review,
        is_sample_data=False,
        latitude=float(lat),
        longitude=float(lng),
        routed_authority=routed_auth_text,
        escalation_path=escalation_ladder,
        sla_deadline=sla_deadline,
        status=target_status,
        evidence_image_url=evidence_url,
        created_at=now_utc,
        resolved_at=now_utc if is_resolved_status(target_status) else None,
        resolution_notes=(payload.resolution_notes or "").strip() or None,
        updated_at=now_utc,
    )
    db.add(complaint)
    db.flush()

    if road:
        recalculate_road_state(db, road.id)

    db.commit()
    db.refresh(complaint)

    return {
        "success": True,
        "complaint": complaint.to_dict(),
        "updated_road": load_enriched_road(db, road.id, include_full_complaints=False) if road else None,
        "summary": compute_region_snapshot(db, region=final_region),
    }


@app.patch("/api/complaints/{ticket_or_id}/status")
def update_complaint_status_legacy(
    ticket_or_id: str,
    status: str = Query(...),
    db: Session = Depends(get_db),
):
    """Backward-compatible status update endpoint synced with state_engine."""
    complaint = resolve_complaint_by_identifier(db, ticket_or_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Complaint not found")

    target_status = _normalize_target_status(status)
    now_utc = datetime.now(timezone.utc)
    was_resolved = is_resolved_status(complaint.status)
    now_resolved = is_resolved_status(target_status)

    complaint.status = target_status
    complaint.updated_at = now_utc
    if now_resolved and not was_resolved:
        complaint.resolved_at = now_utc
    elif not now_resolved:
        complaint.resolved_at = None

    recalculate_road_state(db, complaint.road_id, mark_repaired=(now_resolved and not was_resolved))
    db.commit()
    db.refresh(complaint)

    data = complaint.to_dict()
    data["updated_road"] = load_enriched_road(db, complaint.road_id, include_full_complaints=False)
    data["summary"] = compute_region_snapshot(db, region=complaint.region)
    return data


@app.patch("/api/complaints/{ticket_or_id}")
def update_complaint(
    ticket_or_id: str,
    payload: UpdateComplaintRequest,
    db: Session = Depends(get_db),
):
    """
    Updates complaint lifecycle status, resolution notes, role, after-image URL,
    and optional repair cost. Atomically recalculates parent road state & summary.
    """
    complaint = resolve_complaint_by_identifier(db, ticket_or_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Complaint not found")

    road = db.query(Road).filter(Road.id == complaint.road_id).first() if complaint.road_id else None
    now_utc = datetime.now(timezone.utc)
    was_resolved = is_resolved_status(complaint.status)
    newly_resolved = False

    if payload.status is not None:
        target_status = _normalize_target_status(payload.status)
        complaint.status = target_status
        now_resolved = is_resolved_status(target_status)
        if now_resolved:
            if not was_resolved or complaint.resolved_at is None:
                complaint.resolved_at = now_utc
                newly_resolved = True
        else:
            complaint.resolved_at = None

    if payload.resolution_notes is not None:
        complaint.resolution_notes = payload.resolution_notes.strip() or None

    if payload.resolved_by_role is not None:
        complaint.resolved_by_role = payload.resolved_by_role.strip() or None

    if payload.after_image_url is not None:
        complaint.after_image_url = payload.after_image_url.strip() or None

    if payload.repair_cost_cr is not None:
        _apply_repair_cost(road, complaint, payload.repair_cost_cr)

    complaint.updated_at = now_utc

    recalculate_road_state(db, complaint.road_id, mark_repaired=newly_resolved)
    db.commit()
    db.refresh(complaint)

    return {
        "complaint": complaint.to_dict(),
        "updated_road": load_enriched_road(db, complaint.road_id, include_full_complaints=False),
        "summary": compute_region_snapshot(db, region=complaint.region),
    }


@app.post("/api/complaints/{ticket_or_id}/repair-proof")
async def upload_repair_proof(
    ticket_or_id: str,
    file: Optional[UploadFile] = File(None),
    resolution_notes: Optional[str] = Form(None),
    resolved_by_role: Optional[str] = Form(None),
    status: str = Form("Pending Verification"),
    repair_cost_cr: Optional[float] = Form(None),
    db: Session = Depends(get_db),
):
    """
    Uploads optional repair completion photo + notes and transitions ticket to
    Pending Verification or Resolved, atomically recalculating road & summary state.
    """
    complaint = resolve_complaint_by_identifier(db, ticket_or_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Complaint not found")

    target_status = _normalize_target_status(status)
    if target_status not in ("Pending Verification", "Resolved"):
        raise HTTPException(
            status_code=400,
            detail="Repair proof status must be 'Pending Verification' or 'Resolved'.",
        )

    if file is not None and (file.filename or file.content_type):
        file_bytes = await file.read()
        if file_bytes:
            saved_url = _save_validated_image_upload(
                file_bytes=file_bytes,
                content_type=file.content_type or "",
                filename=file.filename or "repair_proof.jpg",
                prefix="rw_after",
            )
            complaint.after_image_url = saved_url

    road = db.query(Road).filter(Road.id == complaint.road_id).first() if complaint.road_id else None
    now_utc = datetime.now(timezone.utc)
    was_resolved = is_resolved_status(complaint.status)
    now_resolved = is_resolved_status(target_status)

    complaint.status = target_status
    if resolution_notes is not None:
        complaint.resolution_notes = resolution_notes.strip() or complaint.resolution_notes
    if resolved_by_role is not None:
        complaint.resolved_by_role = resolved_by_role.strip() or complaint.resolved_by_role
    if repair_cost_cr is not None:
        _apply_repair_cost(road, complaint, repair_cost_cr)

    if now_resolved:
        complaint.resolved_at = now_utc
    else:
        complaint.resolved_at = None
    complaint.updated_at = now_utc

    recalculate_road_state(db, complaint.road_id, mark_repaired=(now_resolved and not was_resolved))
    db.commit()
    db.refresh(complaint)

    return {
        "complaint": complaint.to_dict(),
        "updated_road": load_enriched_road(db, complaint.road_id, include_full_complaints=False),
        "summary": compute_region_snapshot(db, region=complaint.region),
    }


@app.post("/api/complaints/detect")
async def detect_and_file_complaint(
    file: UploadFile = File(...),
    latitude: float = Form(12.945),
    longitude: float = Form(77.585),
    road_id: Optional[int] = Form(None),
    region: Optional[str] = Form(None),
    db: Session = Depends(get_db)
):
    """
    Accepts an uploaded road damage image, runs YOLOv8 defect detection,
    computes severity + SLA, smart-routes to jurisdiction authority (MP or BBMP),
    records the complaint in DB, recalculates parent road state atomically,
    and returns full accountability receipt + refreshed summary.
    """
    image_bytes = await file.read()
    if not image_bytes:
        raise HTTPException(status_code=400, detail="Empty image uploaded.")
    if len(image_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=400,
            detail=f"Image exceeds maximum allowed size ({MAX_UPLOAD_BYTES // (1024 * 1024)} MB).",
        )

    # Run AI inference and annotation
    detection_res = detect_road_damage(
        image_bytes,
        filename_hint=file.filename or "upload.jpg",
        save_preview_when_empty=False,
    )

    # Honest empty detection: NEVER file a database complaint when nothing is detected
    if not detection_res.get("detected"):
        return {
            "success": False,
            "detected": False,
            "status": detection_res.get("status", "no_damage_detected"),
            "message": detection_res.get("message", "No road damage detected in this image."),
            "complaint": None,
            "updated_road": None,
            "ai_detection": detection_res,
        }

    # Determine region from coordinates if not passed
    effective_region = normalize_region_filter(region)
    if not effective_region:
        effective_region = "BLR" if latitude < 18.0 else "MP"

    # Match or find road
    road = None
    if road_id:
        road = db.query(Road).filter(Road.id == road_id).first()

    if not road:
        road = find_nearest_road(latitude, longitude, db, region=effective_region)

    final_region = road.region if road else effective_region
    road_type, routed_auth_text, escalation_ladder = _build_routing(final_region, road)
    tracking_id = generate_tracking_id(db, final_region)

    now_utc = datetime.now(timezone.utc)
    sla_hours = detection_res["sla_hours"]
    sla_deadline = now_utc + timedelta(hours=sla_hours)

    complaint = Complaint(
        region=final_region,
        tracking_id=tracking_id,
        road_id=road.id if road else None,
        damage_type=detection_res["primary_damage"],
        severity=detection_res["severity"],
        confidence=detection_res["confidence"],
        ai_confidence=detection_res["confidence"],
        detection_source="AI-Detected",
        needs_human_review=bool(detection_res.get("needs_human_review")),
        is_sample_data=False,
        latitude=latitude,
        longitude=longitude,
        routed_authority=routed_auth_text,
        escalation_path=escalation_ladder,
        sla_deadline=sla_deadline,
        status="Open",
        evidence_image_url=detection_res["evidence_image_url"],
        created_at=now_utc,
        updated_at=now_utc,
    )

    db.add(complaint)
    db.flush()

    if road:
        recalculate_road_state(db, road.id)

    db.commit()
    db.refresh(complaint)

    return {
        "success": True,
        "message": "AI Defect Analysis Complete & Official Complaint Filed",
        "complaint": complaint.to_dict(),
        "updated_road": load_enriched_road(db, road.id, include_full_complaints=False) if road else None,
        "summary": compute_region_snapshot(db, region=final_region),
        "ai_detection": detection_res,
        "routing": {
            "region": final_region,
            "road_name": road.name if road else "Unmapped Local Road",
            "road_type": road_type,
            "contractor": road.contractor_name if road else "Municipal Road Wing",
            "executive_engineer": road.executive_engineer if road else None,
            "ee_contact": road.ee_contact if road else None,
            "routed_authority": routed_auth_text,
            "escalation_ladder": escalation_ladder
        }
    }


# ---------- Smooth Route & Live Nearby Hazard Endpoints ----------

@app.post("/api/routes/smooth")
def get_smooth_route(payload: SmoothRouteRequest, db: Session = Depends(get_db)):
    """
    Computes fastest vs. lowest-hazard (smoothest) routes via OSRM and scores
    each candidate against live unresolved complaints and low-RHI stretches.
    """
    if (
        abs(payload.start_lat - payload.end_lat) < 1e-5
        and abs(payload.start_lng - payload.end_lng) < 1e-5
    ):
        raise HTTPException(
            status_code=400,
            detail="Origin and destination must be at least a short distance apart.",
        )

    try:
        return compute_smooth_routes(
            db=db,
            start_lat=payload.start_lat,
            start_lng=payload.start_lng,
            end_lat=payload.end_lat,
            end_lng=payload.end_lng,
            vehicle_mode=payload.vehicle_mode,
            region=payload.region,
        )
    except RoutingServiceError as exc:
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.message, "error": "routing_unavailable"},
        )


@app.get("/api/hazards/nearby")
def list_nearby_hazards(
    lat: float = Query(..., ge=-90.0, le=90.0, description="Latitude in decimal degrees"),
    lng: float = Query(..., ge=-180.0, le=180.0, description="Longitude in decimal degrees"),
    radius_m: float = Query(250.0, gt=0.0, le=1000.0, description="Search radius in meters (max 1000)"),
    region: Optional[str] = Query(None, description="Optional region code or alias (MP, BLR, bengaluru, kothri_kalan, ALL)"),
    db: Session = Depends(get_db),
):
    """
    Returns active unresolved hazards within radius_m of (lat, lng), sorted
    nearest-first by exact Haversine distance in meters.
    """
    return get_nearby_hazards(
        db=db,
        lat=lat,
        lng=lng,
        radius_m=radius_m,
        region=region,
    )
