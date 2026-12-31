import os
import re
import sys
from datetime import datetime, timezone
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(CURRENT_DIR)
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

DEFAULT_DB_FILE = os.path.join(PROJECT_ROOT, "roadwatch.db").replace("\\", "/")
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{DEFAULT_DB_FILE}")

# SQLite requires check_same_thread=False for FastAPI concurrency
connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(
    DATABASE_URL,
    connect_args=connect_args,
    echo=False
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# Idempotent additive schema migrations so existing roadwatch.db rows stay intact
_ROAD_NEW_COLUMNS = (
    ("base_rhi", "FLOAT"),
    ("active_complaints_count", "INTEGER NOT NULL DEFAULT 0"),
    ("dlp_status", "VARCHAR(16)"),
    ("updated_at", "DATETIME"),
)

_COMPLAINT_NEW_COLUMNS = (
    ("resolved_at", "DATETIME"),
    ("resolution_notes", "TEXT"),
    ("resolved_by_role", "VARCHAR(64)"),
    ("after_image_url", "VARCHAR(512)"),
    ("repair_cost_cr", "FLOAT"),
    ("updated_at", "DATETIME"),
    ("detection_source", "VARCHAR(48) NOT NULL DEFAULT 'AI-Detected'"),
    ("needs_human_review", "BOOLEAN NOT NULL DEFAULT 0"),
    ("ai_confidence", "FLOAT"),
    ("is_sample_data", "BOOLEAN NOT NULL DEFAULT 0"),
)

# Synthetic non-personal office placeholders replacing realistic 10-digit Indian mobile numbers
DEMO_OFFICE_CONTACTS = {
    "BLR": {
        "EE": "+91-80-0000-0001 (Demo Office)",
        "AEE": "+91-80-0000-0002 (Demo Office)",
        "AE": "+91-80-0000-0003 (Demo Office)",
    },
    "MP": {
        "EE": "+91-7562-000001 (Demo Office)",
        "AEE": "+91-7562-000002 (Demo Office)",
        "AE": "+91-7562-000003 (Demo Office)",
    },
}

_SEED_TRACKING_IDS = frozenset({
    "RW-2026-001", "RW-2026-002", "RW-2026-003", "RW-2026-004", "RW-2026-005", "RW-2026-006",
    "RW-BLR-001", "RW-BLR-002", "RW-BLR-003", "RW-BLR-004",
})

_NON_TRAINED_CLASSES = frozenset({"Road Cave-in", "Waterlogging"})

_PHONE_DIGIT_PATTERN = re.compile(r"(?:\+?91[\s\-]?)?[6-9]\d{4}[\s\-]?\d{5}")


def sanitize_demo_contact(value, role: str = "EE", region: str = "BLR"):
    """
    Replaces any realistic 10-digit Indian mobile number with a clearly
    synthetic non-personal demo office placeholder.
    """
    if not value:
        return None
    text_val = str(value).strip()
    if "demo" in text_val.lower() or "example" in text_val.lower():
        return text_val
    region_key = "MP" if str(region).upper() == "MP" else "BLR"
    role_key = role.upper() if role.upper() in ("EE", "AEE", "AE") else "EE"
    if _PHONE_DIGIT_PATTERN.search(text_val) or re.fullmatch(r"\d{10}", re.sub(r"\D", "", text_val)):
        return DEMO_OFFICE_CONTACTS[region_key][role_key]
    return text_val


def _get_existing_columns(conn, table_name: str) -> set:
    if DATABASE_URL.startswith("sqlite"):
        rows = conn.execute(text(f"PRAGMA table_info({table_name})")).fetchall()
        return {row[1] for row in rows}
    inspector = inspect(conn)
    if not inspector.has_table(table_name):
        return set()
    return {col["name"] for col in inspector.get_columns(table_name)}


def run_schema_migrations():
    """Safely adds any newly introduced columns without dropping or overwriting data."""
    with engine.begin() as conn:
        road_cols = _get_existing_columns(conn, "roads")
        if road_cols:
            for col_name, col_ddl in _ROAD_NEW_COLUMNS:
                if col_name not in road_cols:
                    conn.execute(text(f"ALTER TABLE roads ADD COLUMN {col_name} {col_ddl}"))

        complaint_cols = _get_existing_columns(conn, "complaints")
        if complaint_cols:
            for col_name, col_ddl in _COMPLAINT_NEW_COLUMNS:
                if col_name not in complaint_cols:
                    conn.execute(text(f"ALTER TABLE complaints ADD COLUMN {col_name} {col_ddl}"))


def backfill_derived_state():
    """
    Idempotently backfills `base_rhi`, `active_complaints_count`, `dlp_status`,
    `resolved_at`, `detection_source`, `ai_confidence`, `needs_human_review`,
    `is_sample_data`, and sanitized demo engineer contact numbers.
    """
    from backend.ml.severity import LOW_CONFIDENCE_THRESHOLD
    from backend.models import Complaint, Road
    from backend.state_engine import (
        compute_active_deduction,
        compute_dlp_status,
        is_active_status,
        is_resolved_status,
    )

    db = SessionLocal()
    try:
        now_utc = datetime.now(timezone.utc)
        today = now_utc.date()

        all_complaints = db.query(Complaint).all()
        by_road = {}
        dirty = False

        for c in all_complaints:
            if c.road_id is not None:
                by_road.setdefault(c.road_id, []).append(c)
            if is_resolved_status(c.status) and c.resolved_at is None:
                c.resolved_at = c.updated_at or c.created_at or now_utc
                dirty = True

            # Mark known seed complaints honestly as sample data
            if c.tracking_id in _SEED_TRACKING_IDS and not c.is_sample_data:
                c.is_sample_data = True
                dirty = True

            # Normalize legacy detection source / ai_confidence / review flags
            if c.tracking_id in _SEED_TRACKING_IDS and c.damage_type in _NON_TRAINED_CLASSES:
                if c.detection_source != "User-Reported" or c.ai_confidence is not None:
                    c.detection_source = "User-Reported"
                    c.ai_confidence = None
                    c.needs_human_review = False
                    dirty = True
            elif (c.detection_source or "AI-Detected") != "User-Reported":
                if c.ai_confidence is None and c.confidence is not None and c.confidence > 0:
                    c.ai_confidence = round(float(c.confidence), 3)
                    dirty = True
                if c.ai_confidence is not None and c.ai_confidence < LOW_CONFIDENCE_THRESHOLD:
                    if not c.needs_human_review:
                        c.needs_human_review = True
                        dirty = True
                    if c.severity in ("Critical", "High"):
                        c.severity = "Medium"
                        dirty = True
            else:
                if c.ai_confidence is not None:
                    c.ai_confidence = None
                    dirty = True

        roads = db.query(Road).all()
        for road in roads:
            # Sanitize any realistic 10-digit Indian mobile numbers in existing DBs
            sanitized_ee = sanitize_demo_contact(road.ee_contact, role="EE", region=road.region)
            sanitized_aee = sanitize_demo_contact(road.aee_contact, role="AEE", region=road.region)
            sanitized_ae = sanitize_demo_contact(road.ae_contact, role="AE", region=road.region)
            if (
                sanitized_ee != road.ee_contact
                or sanitized_aee != road.aee_contact
                or sanitized_ae != road.ae_contact
            ):
                road.ee_contact = sanitized_ee
                road.aee_contact = sanitized_aee
                road.ae_contact = sanitized_ae
                dirty = True

            r_complaints = by_road.get(road.id, [])
            active_list = [c for c in r_complaints if is_active_status(c.status)]
            active_count = len(active_list)
            deduction = compute_active_deduction(active_list)

            # Initialize base_rhi = current_rhi + active_deduction so live RHI stays unchanged
            if road.base_rhi is None:
                current_score = float(road.road_health_score if road.road_health_score is not None else 100.0)
                road.base_rhi = round(min(100.0, max(0.0, current_score + deduction)), 1)
                dirty = True

            expected_rhi = round(max(0.0, min(100.0, float(road.base_rhi) - deduction)), 1)
            expected_dlp = compute_dlp_status(road.dlp_expiry_date, active_count, today=today)

            if (
                road.active_complaints_count != active_count
                or road.dlp_status != expected_dlp
                or abs(float(road.road_health_score or 0.0) - expected_rhi) > 0.05
            ):
                road.road_health_score = expected_rhi
                road.active_complaints_count = active_count
                road.dlp_status = expected_dlp
                road.updated_at = now_utc
                dirty = True

        if dirty:
            db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
