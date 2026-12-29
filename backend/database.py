import os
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
)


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
    and `resolved_at` for legacy rows without changing existing live RHI scores.
    """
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

        roads = db.query(Road).all()
        for road in roads:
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
