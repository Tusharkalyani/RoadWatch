"""
Central database-backed state recalculation engine for RoadWatch.

Every write operation (creating a complaint, changing status, uploading repair
proof, bulk-repairing a stretch, or editing road audit values) MUST call
`recalculate_road_state(db, road_id)` inside the same transaction so derived
metrics stay 100% deterministic and never drift.
"""

from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, Iterable, List, Optional

from sqlalchemy.orm import Session

from backend.models import Complaint, Road

RESOLVED_STATUSES = frozenset({"Resolved", "Repaired", "Closed"})
VALID_COMPLAINT_STATUSES = (
    "Open",
    "Acknowledged",
    "In Progress",
    "Pending Verification",
    "Resolved",
    "Reopened",
)
# Allow legacy/synonym resolved labels if sent via PATCH
ACCEPTED_COMPLAINT_STATUSES = VALID_COMPLAINT_STATUSES + ("Repaired", "Closed")

SEVERITY_DEDUCTIONS: Dict[str, float] = {
    "Critical": 12.0,
    "High": 7.0,
    "Medium": 3.0,
    "Low": 1.0,
}
MAX_DEFECT_DEDUCTION = 60.0

_REGION_ALIASES = {
    "blr": "BLR",
    "bengaluru": "BLR",
    "bangalore": "BLR",
    "bbmp": "BLR",
    "mp": "MP",
    "kothri_kalan": "MP",
    "kothri": "MP",
    "sehore": "MP",
    "nh46": "MP",
    "nh-46": "MP",
    "all": None,
}


def normalize_region_code(region: Optional[str]) -> Optional[str]:
    """Normalizes region query params ('BLR', 'bengaluru', 'MP', 'kothri_kalan', 'ALL')."""
    if not region:
        return None
    key = region.strip().lower()
    if key in _REGION_ALIASES:
        return _REGION_ALIASES[key]
    return region.strip().upper()


def is_resolved_status(status: Optional[str]) -> bool:
    """Returns True when a complaint status counts as resolved / closed."""
    if not status:
        return False
    return status.strip() in RESOLVED_STATUSES


def is_active_status(status: Optional[str]) -> bool:
    """Returns True when a complaint is unresolved and impacts road health / SLAs."""
    return not is_resolved_status(status)


def parse_dlp_date(value: Any) -> Optional[date]:
    """
    Safely parses DLP expiry dates whether stored as DD.MM.YYYY, YYYY-MM-DD,
    DD-MM-YYYY, DD/MM/YYYY, ISO timestamp, date, or datetime.
    """
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value

    text = str(value).strip()
    if not text:
        return None

    for fmt in ("%d.%m.%Y", "%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue

    try:
        iso_candidate = text.replace("Z", "+00:00")
        return datetime.fromisoformat(iso_candidate).date()
    except ValueError:
        return None


def as_utc_datetime(dt: Optional[datetime]) -> Optional[datetime]:
    """Normalizes naive or aware datetimes to UTC for safe comparison."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def compute_dlp_status(
    dlp_expiry_date: Any,
    active_complaints_count: int,
    today: Optional[date] = None,
) -> str:
    """Returns 'Active', 'Breach', 'Expired', or 'N/A' for a road stretch."""
    expiry = parse_dlp_date(dlp_expiry_date)
    if expiry is None:
        return "N/A"
    ref_date = today or datetime.now(timezone.utc).date()
    if expiry >= ref_date:
        return "Breach" if active_complaints_count > 0 else "Active"
    return "Expired"


def compute_active_deduction(complaints: Iterable[Complaint]) -> float:
    """
    Calculates capped deterministic severity deduction across all active
    (unresolved) complaints for a road stretch.
    """
    total = 0.0
    for c in complaints:
        if not is_active_status(getattr(c, "status", None)):
            continue
        sev = getattr(c, "severity", "Medium") or "Medium"
        total += SEVERITY_DEDUCTIONS.get(sev, 3.0)
    return round(min(MAX_DEFECT_DEDUCTION, total), 1)


def recalculate_road_state(
    db: Session,
    road_id: Optional[int],
    today: Optional[date] = None,
    mark_repaired: bool = False,
) -> Optional[Road]:
    """
    Recomputes a road's live RHI, active complaint count, and DLP status from
    the authoritative complaints table inside the caller's DB transaction.

    Note: Caller is responsible for `db.commit()` (this flushes pending changes).
    """
    if road_id is None:
        return None

    road = db.query(Road).filter(Road.id == road_id).first()
    if not road:
        return None

    db.flush()
    all_complaints: List[Complaint] = (
        db.query(Complaint).filter(Complaint.road_id == road_id).all()
    )
    active_complaints = [c for c in all_complaints if is_active_status(c.status)]
    active_count = len(active_complaints)
    deduction = compute_active_deduction(active_complaints)

    # Backfill base_rhi deterministically if this row predates the column
    if road.base_rhi is None:
        current_score = float(road.road_health_score if road.road_health_score is not None else 100.0)
        road.base_rhi = round(min(100.0, max(0.0, current_score + deduction)), 1)

    new_rhi = round(max(0.0, min(100.0, float(road.base_rhi) - deduction)), 1)
    now_utc = datetime.now(timezone.utc)

    road.road_health_score = new_rhi
    road.active_complaints_count = active_count
    road.dlp_status = compute_dlp_status(road.dlp_expiry_date, active_count, today=today)
    road.updated_at = now_utc

    if mark_repaired:
        road.last_repaired_date = now_utc.strftime("%d.%m.%Y")

    db.flush()
    return road


def compute_region_snapshot(
    db: Session,
    region: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Computes 100% live, database-backed KPIs, budget utilization, and
    accountability flowchart stage counts for a region (or ALL).
    """
    now_utc = datetime.now(timezone.utc)
    today = now_utc.date()
    norm_region = normalize_region_code(region)

    road_query = db.query(Road)
    comp_query = db.query(Complaint)
    if norm_region:
        road_query = road_query.filter(Road.region == norm_region)
        comp_query = comp_query.filter(Complaint.region == norm_region)

    roads: List[Road] = road_query.all()
    complaints: List[Complaint] = comp_query.all()

    total_roads = len(roads)
    total_complaints = len(complaints)

    # Group complaints by road for consistent live DLP computation
    active_by_road: Dict[int, int] = {}
    active_complaints: List[Complaint] = []
    resolved_complaints = 0
    acknowledged_complaints = 0
    in_progress_complaints = 0
    pending_verification_complaints = 0
    reopened_complaints = 0
    open_only_complaints = 0
    critical_sla_count = 0
    overdue_sla_count = 0
    recent_24h_complaints_count = 0
    ai_verified_count = 0
    cutoff_24h = now_utc - timedelta(hours=24)

    for c in complaints:
        created_utc = as_utc_datetime(getattr(c, "created_at", None))
        if created_utc and created_utc >= cutoff_24h:
            recent_24h_complaints_count += 1

        src = (getattr(c, "detection_source", None) or "AI-Detected").strip()
        ai_conf = getattr(c, "ai_confidence", None)
        if src != "User-Reported" and (ai_conf if ai_conf is not None else (c.confidence or 0.0)) > 0:
            ai_verified_count += 1

        st = (c.status or "Open").strip()
        if is_resolved_status(st):
            resolved_complaints += 1
            continue

        active_complaints.append(c)
        if c.road_id is not None:
            active_by_road[c.road_id] = active_by_road.get(c.road_id, 0) + 1

        if st == "Open":
            open_only_complaints += 1
        elif st == "Acknowledged":
            acknowledged_complaints += 1
        elif st == "In Progress":
            in_progress_complaints += 1
        elif st == "Pending Verification":
            pending_verification_complaints += 1
        elif st == "Reopened":
            reopened_complaints += 1

        if (c.severity or "") == "Critical":
            critical_sla_count += 1

        deadline_utc = as_utc_datetime(c.sla_deadline)
        if deadline_utc and deadline_utc < now_utc:
            overdue_sla_count += 1

    active_sla_count = len(active_complaints)

    # Live DLP & health/class breakdown stats across all monitored stretches
    dlp_active_count = 0
    dlp_breach_count = 0
    dlp_tracked_count = 0
    healthy_stretches_count = 0
    critical_stretches_count = 0
    nh_stretches_count = 0
    sh_stretches_count = 0
    municipal_stretches_count = 0
    total_km_audited = 0.0

    for r in roads:
        rhi_val = float(r.road_health_score or 0.0)
        if rhi_val >= 50.0:
            healthy_stretches_count += 1
        else:
            critical_stretches_count += 1

        rtype = (r.road_type or "").strip().upper()
        if rtype == "NH":
            nh_stretches_count += 1
        elif rtype == "SH":
            sh_stretches_count += 1
        else:
            municipal_stretches_count += 1

        total_km_audited += float(r.length_km or 0.0)

        dlp_state = compute_dlp_status(
            r.dlp_expiry_date,
            active_by_road.get(r.id, 0),
            today=today,
        )
        if dlp_state != "N/A":
            dlp_tracked_count += 1
        if dlp_state in ("Active", "Breach"):
            dlp_active_count += 1
        if dlp_state == "Breach":
            dlp_breach_count += 1

    total_km_audited = round(total_km_audited, 1)

    avg_rhi = (
        round(sum(float(r.road_health_score or 0.0) for r in roads) / total_roads, 1)
        if total_roads
        else 0.0
    )

    total_sanctioned_lakhs = round(sum(float(r.budget_sanctioned or 0.0) for r in roads), 2)
    total_released_lakhs = round(sum(float(r.budget_released or 0.0) for r in roads), 2)
    total_spent_lakhs = round(sum(float(r.budget_spent or 0.0) for r in roads), 2)
    total_unspent_lakhs = round(sum(float(r.budget_unspent or 0.0) for r in roads), 2)
    total_unutilized_lakhs = round(max(0.0, total_sanctioned_lakhs - total_spent_lakhs), 2)

    total_sanctioned_cr = round(total_sanctioned_lakhs / 100.0, 2)
    total_released_cr = round(total_released_lakhs / 100.0, 2)
    total_spent_cr = round(total_spent_lakhs / 100.0, 2)
    total_unutilized_cr = round(total_unutilized_lakhs / 100.0, 2)

    utilization_pct = (
        round((total_spent_lakhs / total_sanctioned_lakhs) * 100.0, 1)
        if total_sanctioned_lakhs > 0
        else 0.0
    )
    released_utilization_pct = (
        round((total_spent_lakhs / total_released_lakhs) * 100.0, 1)
        if total_released_lakhs > 0
        else 0.0
    )

    return {
        "region": norm_region or "ALL",
        # Unified keys (both legacy & spec aliases stay 100% consistent)
        "total_roads": total_roads,
        "total_stretches": total_roads,
        "total_km_audited": total_km_audited,
        "healthy_stretches_count": healthy_stretches_count,
        "critical_stretches_count": critical_stretches_count,
        "nh_stretches_count": nh_stretches_count,
        "sh_stretches_count": sh_stretches_count,
        "municipal_stretches_count": municipal_stretches_count,
        "total_complaints": total_complaints,
        "open_complaints": active_sla_count,
        "active_sla_complaints": active_sla_count,
        "open_only_complaints": open_only_complaints,
        "acknowledged_complaints": acknowledged_complaints,
        "in_progress_complaints": in_progress_complaints,
        "pending_verification_complaints": pending_verification_complaints,
        "reopened_complaints": reopened_complaints,
        "resolved_complaints": resolved_complaints,
        "resolved_complaints_count": resolved_complaints,
        "recent_24h_complaints_count": recent_24h_complaints_count,
        "critical_alerts": critical_sla_count,
        "critical_sla_count": critical_sla_count,
        "overdue_sla_count": overdue_sla_count,
        "average_health_score": avg_rhi,
        "avg_rhi": avg_rhi,
        "avg_road_health": avg_rhi,
        "dlp_tracked_count": dlp_tracked_count,
        "dlp_active_count": dlp_active_count,
        "dlp_breach_count": dlp_breach_count,
        "total_sanctioned_cr": total_sanctioned_cr,
        "total_released_cr": total_released_cr,
        "total_spent_cr": total_spent_cr,
        "unutilized_cr": total_unutilized_cr,
        "utilization_pct": utilization_pct,
        "budget_summary": {
            "sanctioned_lakhs": total_sanctioned_lakhs,
            "released_lakhs": total_released_lakhs,
            "spent_lakhs": total_spent_lakhs,
            "unspent_lakhs": total_unspent_lakhs,
            "unutilized_lakhs": total_unutilized_lakhs,
            "sanctioned_cr": total_sanctioned_cr,
            "released_cr": total_released_cr,
            "spent_cr": total_spent_cr,
            "unutilized_cr": total_unutilized_cr,
            "utilization_pct": utilization_pct,
            "released_utilization_pct": released_utilization_pct,
        },
        "pipeline_stages": {
            "captured": total_complaints,
            "ai_verified": ai_verified_count,
            "dlp_flagged": dlp_breach_count,
            "sla_escalated": active_sla_count,
            "repaired_verified": resolved_complaints,
        },
    }
