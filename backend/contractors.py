import re
from collections import defaultdict
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session, joinedload

from backend.models import Complaint, Road
from backend.state_engine import (
    as_utc_datetime as _as_utc_datetime,
    compute_dlp_status,
    is_active_status,
    normalize_region_code,
    parse_dlp_date,
)


def normalize_region_filter(region: Optional[str]) -> Optional[str]:
    """Normalizes region query params ('BLR', 'bengaluru', 'MP', 'kothri_kalan', 'ALL')."""
    return normalize_region_code(region)


def slugify_contractor(name: Optional[str]) -> str:
    """Produces a stable URL slug matching frontend navigation.js slugify()."""
    if not name:
        return "unknown"
    text = str(name).lower().strip()
    text = text.replace("&", "and")
    text = re.sub(r"[^a-z0-9]+", "-", text)
    text = text.strip("-")
    return text or "unknown"


def enrich_road_dict(
    road: Road,
    today: Optional[date] = None,
    include_full_complaints: bool = False,
) -> Dict[str, Any]:
    """Serializes a Road ORM instance with derived registry fields non-destructively."""
    data = road.to_dict()
    complaints_list = road.complaints or []
    active_count = sum(1 for c in complaints_list if is_active_status(c.status))

    data["contractor_slug"] = slugify_contractor(road.contractor_name)
    data["active_complaints_count"] = active_count
    data["open_complaints_count"] = active_count
    data["dlp_status"] = compute_dlp_status(
        road.dlp_expiry_date,
        active_count,
        today=today,
    )

    if include_full_complaints:
        data["complaints"] = [c.to_dict() for c in complaints_list]
    else:
        data["complaints"] = [
            {
                "id": c.id,
                "tracking_id": c.tracking_id,
                "damage_type": c.damage_type,
                "severity": c.severity,
                "status": c.status,
                "created_at": c.created_at.isoformat() if c.created_at else None,
                "resolved_at": c.resolved_at.isoformat() if c.resolved_at else None,
            }
            for c in complaints_list
        ]
    return data


def compute_accountability_score(
    avg_rhi: float,
    overdue_complaints: int,
    dlp_breach_count: int,
    critical_complaints: int,
) -> float:
    """
    Computes a 0–100 composite contractor accountability score combining:
    - Portfolio average Road Health Index (baseline)
    - Overdue SLA complaint penalty (6 pts each, capped at 30)
    - Active DLP breach penalty (12 pts each, capped at 36)
    - Unresolved Critical defect penalty (3 pts each, capped at 15)
    """
    overdue_penalty = min(30.0, max(0, overdue_complaints) * 6.0)
    breach_penalty = min(36.0, max(0, dlp_breach_count) * 12.0)
    critical_penalty = min(15.0, max(0, critical_complaints) * 3.0)
    score = avg_rhi - overdue_penalty - breach_penalty - critical_penalty
    return round(max(0.0, min(100.0, score)), 1)


def score_to_grade(score: float) -> str:
    """Maps a 0–100 accountability score to letter grade A/B/C/D."""
    if score >= 80.0:
        return "A"
    if score >= 65.0:
        return "B"
    if score >= 50.0:
        return "C"
    return "D"


def _build_contractor_entry(
    slug: str,
    roads: List[Road],
    now_utc: datetime,
    today: date,
) -> Dict[str, Any]:
    """Aggregates summary metrics for a single contractor's road portfolio."""
    name = roads[0].contractor_name or "Unassigned Contractor"
    stretch_count = len(roads)
    total_km = round(sum(float(r.length_km or 0.0) for r in roads), 2)

    rhi_values = [float(r.road_health_score or 0.0) for r in roads]
    avg_rhi = round(sum(rhi_values) / stretch_count, 1) if stretch_count else 0.0

    worst = min(roads, key=lambda r: float(r.road_health_score or 0.0))
    min_rhi = round(float(worst.road_health_score or 0.0), 1)
    worst_road = {
        "id": worst.id,
        "name": worst.name,
        "rhi": min_rhi,
    }

    total_sanctioned_lakhs = sum(float(r.budget_sanctioned or 0.0) for r in roads)
    total_released_lakhs = sum(float(r.budget_released or 0.0) for r in roads)
    total_spent_lakhs = sum(float(r.budget_spent or 0.0) for r in roads)

    utilization_pct = (
        round((total_spent_lakhs / total_sanctioned_lakhs) * 100.0, 1)
        if total_sanctioned_lakhs > 0
        else 0.0
    )

    open_complaints = 0
    critical_complaints = 0
    overdue_complaints = 0
    dlp_active_count = 0
    dlp_breach_count = 0
    divisions_set = set()
    regions_set = set()

    for r in roads:
        if r.bbmp_division and str(r.bbmp_division).strip():
            divisions_set.add(str(r.bbmp_division).strip())
        if r.region:
            regions_set.add(r.region)

        unresolved = [c for c in (r.complaints or []) if is_active_status(c.status)]
        active_cnt = len(unresolved)
        open_complaints += active_cnt

        for c in unresolved:
            if c.severity == "Critical":
                critical_complaints += 1
            deadline_utc = _as_utc_datetime(c.sla_deadline)
            if deadline_utc and deadline_utc < now_utc:
                overdue_complaints += 1

        dlp_status = compute_dlp_status(r.dlp_expiry_date, active_cnt, today=today)
        if dlp_status in ("Active", "Breach"):
            dlp_active_count += 1
        if dlp_status == "Breach":
            dlp_breach_count += 1

    accountability_score = compute_accountability_score(
        avg_rhi=avg_rhi,
        overdue_complaints=overdue_complaints,
        dlp_breach_count=dlp_breach_count,
        critical_complaints=critical_complaints,
    )

    return {
        "name": name,
        "slug": slug,
        "stretch_count": stretch_count,
        "total_km": total_km,
        "avg_rhi": avg_rhi,
        "min_rhi": min_rhi,
        "worst_road": worst_road,
        "total_sanctioned_cr": round(total_sanctioned_lakhs / 100.0, 2),
        "total_released_cr": round(total_released_lakhs / 100.0, 2),
        "total_spent_cr": round(total_spent_lakhs / 100.0, 2),
        "total_sanctioned_lakhs": round(total_sanctioned_lakhs, 2),
        "total_spent_lakhs": round(total_spent_lakhs, 2),
        "utilization_pct": utilization_pct,
        "open_complaints": open_complaints,
        "critical_complaints": critical_complaints,
        "overdue_complaints": overdue_complaints,
        "dlp_active_count": dlp_active_count,
        "dlp_breach_count": dlp_breach_count,
        "accountability_score": accountability_score,
        "grade": score_to_grade(accountability_score),
        "divisions": sorted(divisions_set),
        "regions": sorted(regions_set),
    }


def _fetch_grouped_roads(
    db: Session,
    region: Optional[str] = None,
) -> Dict[str, List[Road]]:
    """Loads roads (with eager-loaded complaints) grouped by contractor slug."""
    norm_region = normalize_region_filter(region)
    query = db.query(Road).options(joinedload(Road.complaints))
    if norm_region:
        query = query.filter(Road.region == norm_region)

    grouped: Dict[str, List[Road]] = defaultdict(list)
    for road in query.all():
        slug = slugify_contractor(road.contractor_name)
        grouped[slug].append(road)
    return grouped


def get_contractors_rollup(
    db: Session,
    region: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """
    Aggregates all mapped stretches and complaints per contractor, sorted with
    lowest-performing / highest-risk contractors first.
    """
    now_utc = datetime.now(timezone.utc)
    today = now_utc.date()
    grouped = _fetch_grouped_roads(db, region=region)

    contractors = [
        _build_contractor_entry(slug, roads, now_utc=now_utc, today=today)
        for slug, roads in grouped.items()
    ]
    contractors.sort(
        key=lambda c: (
            c["accountability_score"],
            -c["dlp_breach_count"],
            -c["overdue_complaints"],
            c["avg_rhi"],
            c["name"].lower(),
        )
    )
    return contractors


def get_contractor_detail(
    db: Session,
    contractor_slug: str,
    region: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """
    Returns a contractor's summary metrics plus their full list of assigned roads
    and open (unresolved) complaints. Returns None if the slug does not exist.
    """
    now_utc = datetime.now(timezone.utc)
    today = now_utc.date()
    target_slug = (contractor_slug or "").strip().lower()
    grouped = _fetch_grouped_roads(db, region=region)

    roads = grouped.get(target_slug)
    if not roads:
        return None

    summary = _build_contractor_entry(target_slug, roads, now_utc=now_utc, today=today)
    sorted_roads = sorted(
        roads,
        key=lambda r: (float(r.road_health_score or 0.0), r.name.lower()),
    )
    summary["roads"] = [
        enrich_road_dict(r, today=today, include_full_complaints=False)
        for r in sorted_roads
    ]

    unresolved: List[Complaint] = []
    for r in sorted_roads:
        for c in (r.complaints or []):
            if is_active_status(c.status):
                unresolved.append(c)

    def _complaint_sort_key(c: Complaint):
        deadline = _as_utc_datetime(c.sla_deadline)
        is_overdue = 0 if (deadline and deadline < now_utc) else 1
        sev_rank = {"Critical": 0, "High": 1, "Medium": 2, "Low": 3}.get(c.severity, 4)
        deadline_ts = deadline.timestamp() if deadline else float("inf")
        return (is_overdue, sev_rank, deadline_ts)

    unresolved.sort(key=_complaint_sort_key)
    summary["complaints"] = [c.to_dict() for c in unresolved]
    return summary
