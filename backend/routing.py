import math
import requests
from typing import Any, Dict, List, Optional, Tuple
from sqlalchemy.orm import Session, joinedload

from backend.models import Complaint, Road
from backend.state_engine import RESOLVED_STATUSES

OSRM_BASE_URL = "https://router.project-osrm.org/route/v1/driving"
HAZARD_MATCH_RADIUS_M = 35.0
LOW_RHI_THRESHOLD = 55.0
DETOUR_OFFSET_M = 380.0
EARTH_RADIUS_M = 6371000.0
METERS_PER_DEG_LAT = 111320.0

VEHICLE_PROFILES: Dict[str, Dict[str, Any]] = {
    "two_wheeler": {
        "severity_base": {
            "Critical": 28.0,
            "High": 16.0,
            "Medium": 8.0,
            "Low": 3.5,
        },
        "type_multiplier": {
            "cavein": 1.55,
            "pothole": 1.40,
            "water": 1.35,
            "crack": 0.90,
            "signage": 0.65,
            "other": 0.85,
        },
        "rhi_slope": 0.45,
        "rhi_stretch_cap": 20.0,
    },
    "car": {
        "severity_base": {
            "Critical": 22.0,
            "High": 12.0,
            "Medium": 6.0,
            "Low": 2.5,
        },
        "type_multiplier": {
            "cavein": 1.25,
            "pothole": 1.00,
            "water": 1.05,
            "crack": 0.80,
            "signage": 0.70,
            "other": 0.80,
        },
        "rhi_slope": 0.25,
        "rhi_stretch_cap": 12.0,
    },
}


class RoutingServiceError(Exception):
    """Raised when the external routing provider fails or returns invalid data."""

    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def normalize_region(
    region: Optional[str],
    start_lat: float,
    end_lat: float,
) -> Optional[str]:
    """Maps region aliases ('bengaluru', 'kothri_kalan', 'BLR', 'MP') to DB region codes."""
    if region:
        key = region.strip().lower()
        if key in ("blr", "bengaluru", "bangalore", "bbmp"):
            return "BLR"
        if key in ("mp", "kothri_kalan", "kothri", "sehore", "nh46", "nh-46"):
            return "MP"
        if key == "all":
            return None
    mid_lat = (start_lat + end_lat) / 2.0
    return "BLR" if mid_lat < 18.0 else "MP"


def normalize_defect_key(damage_type: Optional[str]) -> str:
    """Normalizes DB damage_type labels into compact scoring keys."""
    if not damage_type:
        return "other"
    lower = damage_type.lower()
    if "cave" in lower or "sinkhole" in lower:
        return "cavein"
    if "pothole" in lower:
        return "pothole"
    if "water" in lower or "flood" in lower:
        return "water"
    if "crack" in lower:
        return "crack"
    if "sign" in lower or "mark" in lower or "blur" in lower:
        return "signage"
    return "other"


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Computes great-circle distance between two lat/lng points in meters."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return 2.0 * EARTH_RADIUS_M * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def _point_to_segment_projection(
    lat: float,
    lng: float,
    lat1: float,
    lng1: float,
    lat2: float,
    lng2: float,
) -> Tuple[float, float]:
    """
    Returns (distance_m, t) where t in [0, 1] is the clamped projection fraction
    along segment (lat1,lng1)->(lat2,lng2). Uses local equirectangular projection
    for speed and refines the minimum distance with Haversine.
    """
    ref_lat_rad = math.radians((lat1 + lat2 + lat) / 3.0)
    meters_per_deg_lng = METERS_PER_DEG_LAT * math.cos(ref_lat_rad)

    ax = (lng1 - lng) * meters_per_deg_lng
    ay = (lat1 - lat) * METERS_PER_DEG_LAT
    bx = (lng2 - lng) * meters_per_deg_lng
    by = (lat2 - lat) * METERS_PER_DEG_LAT

    dx = bx - ax
    dy = by - ay
    seg_len_sq = dx * dx + dy * dy

    if seg_len_sq < 1e-6:
        return haversine_m(lat, lng, lat1, lng1), 0.0

    t = -(ax * dx + ay * dy) / seg_len_sq
    t = max(0.0, min(1.0, t))
    proj_lat = lat1 + (lat2 - lat1) * t
    proj_lng = lng1 + (lng2 - lng1) * t
    return haversine_m(lat, lng, proj_lat, proj_lng), t


def _build_cumulative_distances(coords_lng_lat: List[List[float]]) -> List[float]:
    """Builds cumulative polyline distance in meters from [lng, lat] GeoJSON coords."""
    if not coords_lng_lat:
        return []
    cum = [0.0]
    for i in range(1, len(coords_lng_lat)):
        prev_lng, prev_lat = coords_lng_lat[i - 1]
        cur_lng, cur_lat = coords_lng_lat[i]
        cum.append(cum[-1] + haversine_m(prev_lat, prev_lng, cur_lat, cur_lng))
    return cum


def _bbox_for_coords(
    coords_lng_lat: List[List[float]],
    pad_deg: float = 0.0006,
) -> Tuple[float, float, float, float]:
    lats = [c[1] for c in coords_lng_lat]
    lngs = [c[0] for c in coords_lng_lat]
    return min(lats) - pad_deg, max(lats) + pad_deg, min(lngs) - pad_deg, max(lngs) + pad_deg


def _closest_distance_on_polyline(
    lat: float,
    lng: float,
    coords_lng_lat: List[List[float]],
    cum_dist_m: List[float],
) -> Tuple[float, float, int]:
    """
    Returns (min_dist_m, distance_from_start_m, segment_index) for a point against
    a GeoJSON [lng, lat] polyline.
    """
    best_dist = float("inf")
    best_along_m = 0.0
    best_seg_idx = 0

    for i in range(len(coords_lng_lat) - 1):
        lng1, lat1 = coords_lng_lat[i]
        lng2, lat2 = coords_lng_lat[i + 1]

        # Fast segment-level bounding box skip (~55m pad)
        if lat < min(lat1, lat2) - 0.00055 or lat > max(lat1, lat2) + 0.00055:
            continue
        if lng < min(lng1, lng2) - 0.00055 or lng > max(lng1, lng2) + 0.00055:
            continue

        dist_m, t = _point_to_segment_projection(lat, lng, lat1, lng1, lat2, lng2)
        if dist_m < best_dist:
            best_dist = dist_m
            seg_len = cum_dist_m[i + 1] - cum_dist_m[i]
            best_along_m = cum_dist_m[i] + t * seg_len
            best_seg_idx = i

    return best_dist, best_along_m, best_seg_idx


def _fetch_osrm_routes(
    waypoints_lng_lat: List[Tuple[float, float]],
    alternatives: bool = True,
    timeout: int = 8,
) -> List[Dict[str, Any]]:
    """Queries the public OSRM driving API and returns normalized raw route dicts."""
    coord_str = ";".join(f"{lng:.6f},{lat:.6f}" for lng, lat in waypoints_lng_lat)
    url = (
        f"{OSRM_BASE_URL}/{coord_str}"
        f"?alternatives={'true' if alternatives else 'false'}"
        "&overview=full&geometries=geojson&steps=true"
    )
    try:
        resp = requests.get(
            url,
            timeout=timeout,
            headers={"User-Agent": "RoadWatch-CivicAudit/1.2"},
        )
    except requests.Timeout as exc:
        raise RoutingServiceError(
            "OSRM routing service timed out. Please try again in a few seconds.",
            status_code=504,
        ) from exc
    except requests.RequestException as exc:
        raise RoutingServiceError(
            "Unable to reach the OSRM routing service right now. Check network access or try again shortly.",
            status_code=503,
        ) from exc

    if resp.status_code != 200:
        raise RoutingServiceError(
            f"OSRM routing service returned HTTP {resp.status_code}.",
            status_code=502,
        )

    try:
        payload = resp.json()
    except ValueError as exc:
        raise RoutingServiceError(
            "OSRM routing service returned an invalid JSON payload.",
            status_code=502,
        ) from exc

    code = payload.get("code")
    if code != "Ok":
        msg = payload.get("message") or f"No drivable route found (OSRM code: {code})."
        raise RoutingServiceError(msg, status_code=400 if code == "NoRoute" else 502)

    routes = payload.get("routes") or []
    if not routes:
        raise RoutingServiceError("OSRM returned zero candidate routes.", status_code=404)

    return routes


def _route_signature(route_dict: Dict[str, Any]) -> Tuple[Any, ...]:
    """Creates a coarse spatial + distance fingerprint to deduplicate identical routes."""
    coords = route_dict["geometry"]["coordinates"]
    n = len(coords)
    if n == 0:
        return (0,)
    sample_indices = sorted({0, n // 4, n // 2, (3 * n) // 4, n - 1})
    samples = tuple(
        (round(coords[i][0], 3), round(coords[i][1], 3)) for i in sample_indices
    )
    return (round(route_dict["distance"] / 80.0), samples)


def _find_tail_trim_index(
    coords: List[List[float]],
    cum_m: List[float],
    target_lat: float,
    target_lng: float,
    near_threshold_m: float,
    min_loop_len_m: float,
    min_excursion_m: float,
) -> Optional[int]:
    """
    Returns the earliest approach index near target (lat, lng) if the route
    subsequently loops away and returns (one-way / flyover U-turn overshoot).
    """
    total_m = cum_m[-1]
    if total_m <= 450.0:
        return None

    first_run_start: Optional[int] = None
    first_run_end: Optional[int] = None
    for i, (lng, lat) in enumerate(coords):
        if cum_m[i] < 150.0:
            continue
        d_target = haversine_m(lat, lng, target_lat, target_lng)
        if d_target <= near_threshold_m:
            if first_run_start is None:
                first_run_start = i
            first_run_end = i
        elif first_run_start is not None:
            break

    if (
        first_run_start is None
        or first_run_end is None
        or first_run_end >= len(coords) - 2
    ):
        return None

    best_idx = min(
        range(first_run_start, first_run_end + 1),
        key=lambda idx: haversine_m(coords[idx][1], coords[idx][0], target_lat, target_lng),
    )
    remaining_m = total_m - cum_m[best_idx]
    max_away_m = max(
        haversine_m(coords[j][1], coords[j][0], target_lat, target_lng)
        for j in range(best_idx + 1, len(coords))
    )
    if remaining_m >= min_loop_len_m and max_away_m >= min_excursion_m:
        return best_idx
    return None


def _trim_endpoint_overshoot(
    raw_route: Dict[str, Any],
    start_lat: float,
    start_lng: float,
    end_lat: float,
    end_lng: float,
) -> Dict[str, Any]:
    """
    Removes one-way / divided-highway U-turn overshoot loops at either end of an
    OSRM route (e.g., passing right by destination B on NH-44 / Hebbal Flyover,
    driving kilometers past B to U-turn, and returning along the parallel lane).
    """
    orig_coords: List[List[float]] = raw_route.get("geometry", {}).get("coordinates") or []
    if len(orig_coords) < 4:
        return raw_route

    orig_dist_m = float(raw_route.get("distance") or 0.0)
    orig_dur_s = float(raw_route.get("duration") or 0.0)
    coords = [list(pt) for pt in orig_coords]
    trimmed = False

    # Two-tier check: tight road-width pass (120m) & wide flyover-interchange loop (500m)
    tiers = (
        (120.0, 350.0, 200.0),
        (500.0, 2500.0, 1000.0),
    )

    # --- 1. Tail overshoot (passing B, looping out, returning to B) ---
    cum_m = _build_cumulative_distances(coords)
    for near_m, min_loop_m, min_exc_m in tiers:
        best_end_idx = _find_tail_trim_index(
            coords, cum_m, end_lat, end_lng, near_m, min_loop_m, min_exc_m
        )
        if best_end_idx is not None:
            coords = coords[: best_end_idx + 1]
            snap_m = haversine_m(coords[-1][1], coords[-1][0], end_lat, end_lng)
            if snap_m > 3.0:
                coords.append([end_lng, end_lat])
            trimmed = True
            break

    # --- 2. Head overshoot (mirror check at origin A using reversed polyline) ---
    if len(coords) >= 4:
        rev_coords = list(reversed(coords))
        rev_cum_m = _build_cumulative_distances(rev_coords)
        for near_m, min_loop_m, min_exc_m in tiers:
            best_rev_idx = _find_tail_trim_index(
                rev_coords, rev_cum_m, start_lat, start_lng, near_m, min_loop_m, min_exc_m
            )
            if best_rev_idx is not None:
                trimmed_rev = rev_coords[: best_rev_idx + 1]
                snap_m = haversine_m(
                    trimmed_rev[-1][1], trimmed_rev[-1][0], start_lat, start_lng
                )
                if snap_m > 3.0:
                    trimmed_rev.append([start_lng, start_lat])
                coords = list(reversed(trimmed_rev))
                trimmed = True
                break

    if not trimmed:
        return raw_route

    new_cum = _build_cumulative_distances(coords)
    new_dist_m = new_cum[-1]
    scale = (new_dist_m / orig_dist_m) if orig_dist_m > 1.0 else 1.0
    scale = max(0.05, min(1.0, scale))

    cleaned = dict(raw_route)
    cleaned["geometry"] = dict(raw_route.get("geometry", {}))
    cleaned["geometry"]["coordinates"] = coords
    cleaned["distance"] = new_dist_m
    cleaned["duration"] = orig_dur_s * scale
    return cleaned


def _compute_perpendicular_detours(
    coords_lng_lat: List[List[float]],
    anchor_seg_idx: int,
    offset_m: float = DETOUR_OFFSET_M,
) -> List[Tuple[float, float]]:
    """
    Computes two perpendicular via-waypoints (+/- offset_m) orthogonal to the
    route tangent at anchor_seg_idx.
    """
    n = len(coords_lng_lat)
    if n < 2:
        return []

    i0 = max(0, min(anchor_seg_idx, n - 2))
    # Smooth tangent over a small window for stability on curved segments
    left = max(0, i0 - 2)
    right = min(n - 1, i0 + 3)

    lng1, lat1 = coords_lng_lat[left]
    lng2, lat2 = coords_lng_lat[right]
    mid_lng, mid_lat = (
        (coords_lng_lat[i0][0] + coords_lng_lat[i0 + 1][0]) / 2.0,
        (coords_lng_lat[i0][1] + coords_lng_lat[i0 + 1][1]) / 2.0,
    )

    lat_rad = math.radians(mid_lat)
    meters_per_deg_lng = max(1.0, METERS_PER_DEG_LAT * math.cos(lat_rad))

    vx = (lng2 - lng1) * meters_per_deg_lng
    vy = (lat2 - lat1) * METERS_PER_DEG_LAT
    mag = math.hypot(vx, vy)
    if mag < 1.0:
        return []

    # Unit perpendicular normal
    nx = -vy / mag
    ny = vx / mag

    d_lng = (nx * offset_m) / meters_per_deg_lng
    d_lat = (ny * offset_m) / METERS_PER_DEG_LAT

    return [
        (mid_lng + d_lng, mid_lat + d_lat),
        (mid_lng - d_lng, mid_lat - d_lat),
    ]


def _score_candidate_route(
    raw_route: Dict[str, Any],
    active_complaints: List[Complaint],
    low_rhi_roads: List[Road],
    vehicle_mode: str,
    idx: int,
) -> Tuple[Dict[str, Any], Optional[int]]:
    """
    Evaluates a candidate OSRM route against unresolved complaints and low-RHI
    roads. Returns (scored_route_dict, worst_hazard_seg_idx).
    """
    profile = VEHICLE_PROFILES.get(vehicle_mode, VEHICLE_PROFILES["two_wheeler"])
    coords_lng_lat: List[List[float]] = raw_route["geometry"]["coordinates"]
    cum_dist_m = _build_cumulative_distances(coords_lng_lat)
    route_bbox = _bbox_for_coords(coords_lng_lat, pad_deg=0.0006)
    min_lat, max_lat, min_lng, max_lng = route_bbox

    matched_hazards: List[Dict[str, Any]] = []
    by_type: Dict[str, int] = {}
    sev_counts = {"Critical": 0, "High": 0, "Medium": 0, "Low": 0}
    hazard_penalty = 0.0
    worst_weight = -1.0
    worst_seg_idx: Optional[int] = None

    for comp in active_complaints:
        c_lat = float(comp.latitude)
        c_lng = float(comp.longitude)
        if c_lat < min_lat or c_lat > max_lat or c_lng < min_lng or c_lng > max_lng:
            continue

        dist_m, along_m, seg_idx = _closest_distance_on_polyline(
            c_lat, c_lng, coords_lng_lat, cum_dist_m
        )
        if dist_m > HAZARD_MATCH_RADIUS_M:
            continue

        sev = comp.severity if comp.severity in sev_counts else "Medium"
        defect_key = normalize_defect_key(comp.damage_type)
        base_w = profile["severity_base"].get(sev, 8.0)
        type_mult = profile["type_multiplier"].get(defect_key, 0.85)
        weight = base_w * type_mult

        hazard_penalty += weight
        sev_counts[sev] = sev_counts.get(sev, 0) + 1
        by_type[defect_key] = by_type.get(defect_key, 0) + 1

        if weight > worst_weight:
            worst_weight = weight
            worst_seg_idx = seg_idx

        matched_hazards.append(
            {
                "ticket_id": comp.tracking_id,
                "defect_type": comp.damage_type,
                "severity": sev,
                "road_name": comp.road.name if comp.road else "Unmapped Local Sector",
                "road_id": comp.road_id,
                "lat": c_lat,
                "lng": c_lng,
                "distance_from_start_m": int(round(along_m)),
                "evidence_url": comp.evidence_image_url,
            }
        )

    matched_hazards.sort(key=lambda h: h["distance_from_start_m"])

    # Score intersecting low-RHI (< 55) road stretches for surface roughness penalty
    low_rhi_penalty = 0.0
    low_rhi_hits = 0
    low_rhi_worst_seg: Optional[int] = None
    lowest_rhi_seen = LOW_RHI_THRESHOLD

    for road in low_rhi_roads:
        r_coords = road.coordinates or []
        if len(r_coords) < 2:
            continue

        r_lats = [pt[0] for pt in r_coords]
        r_lngs = [pt[1] for pt in r_coords]
        # Reject non-overlapping bounding boxes quickly
        if max(r_lats) < min_lat or min(r_lats) > max_lat:
            continue
        if max(r_lngs) < min_lng or min(r_lngs) > max_lng:
            continue

        # Sample evenly spaced vertices (up to ~14) for fast roughness check
        step = max(1, len(r_coords) // 14)
        hit = False
        hit_seg = None
        for pt in r_coords[::step]:
            d_m, _, seg_idx = _closest_distance_on_polyline(
                pt[0], pt[1], coords_lng_lat, cum_dist_m
            )
            if d_m <= HAZARD_MATCH_RADIUS_M:
                hit = True
                hit_seg = seg_idx
                break

        if hit:
            rhi = float(road.road_health_score)
            stretch_pen = min(
                profile["rhi_stretch_cap"],
                max(0.0, (LOW_RHI_THRESHOLD - rhi) * profile["rhi_slope"]),
            )
            low_rhi_penalty += stretch_pen
            low_rhi_hits += 1
            if rhi < lowest_rhi_seen and hit_seg is not None:
                lowest_rhi_seen = rhi
                low_rhi_worst_seg = hit_seg

    hazard_penalty += low_rhi_penalty
    smoothness_score = round(
        max(5.0, min(100.0, 100.0 * math.exp(-hazard_penalty / 65.0))), 1
    )

    if worst_seg_idx is None:
        worst_seg_idx = low_rhi_worst_seg

    distance_km = round(float(raw_route["distance"]) / 1000.0, 2)
    duration_min = round(float(raw_route["duration"]) / 60.0, 1)

    scored = {
        "id": f"route_{idx + 1}",
        "label": "candidate",
        "is_fastest": False,
        "is_smoothest": False,
        "geometry": {
            "type": "LineString",
            "coordinates": coords_lng_lat,
        },
        "distance_km": distance_km,
        "duration_min": duration_min,
        "smoothness_score": smoothness_score,
        "hazard_penalty": round(hazard_penalty, 2),
        "low_rhi_stretches_count": low_rhi_hits,
        "low_rhi_penalty": round(low_rhi_penalty, 2),
        "hazard_summary": {
            "total": len(matched_hazards),
            "critical": sev_counts["Critical"],
            "high": sev_counts["High"],
            "medium": sev_counts["Medium"],
            "low": sev_counts["Low"],
            "by_type": by_type,
        },
        "hazards_along_route": matched_hazards,
    }
    return scored, worst_seg_idx


def compute_smooth_routes(
    db: Session,
    start_lat: float,
    start_lng: float,
    end_lat: float,
    end_lng: float,
    vehicle_mode: str = "two_wheeler",
    region: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Fetches candidate driving routes from OSRM, generates perpendicular detour
    candidates if needed, scores every path against live unresolved complaints
    and low-RHI road stretches, and returns fastest vs. smoothest comparison.
    """
    mode = vehicle_mode if vehicle_mode in VEHICLE_PROFILES else "two_wheeler"
    db_region = normalize_region(region, start_lat, end_lat)

    # 1. Fetch primary route(s) from OSRM
    primary_raw_routes = _fetch_osrm_routes(
        [(start_lng, start_lat), (end_lng, end_lat)],
        alternatives=True,
        timeout=8,
    )

    seen_sigs = set()
    unique_raw_routes: List[Dict[str, Any]] = []
    for raw in primary_raw_routes:
        cleaned = _trim_endpoint_overshoot(raw, start_lat, start_lng, end_lat, end_lng)
        sig = _route_signature(cleaned)
        if sig not in seen_sigs:
            seen_sigs.add(sig)
            unique_raw_routes.append(cleaned)

    # 2. Load live active unresolved complaints & low-RHI roads
    comp_query = (
        db.query(Complaint)
        .options(joinedload(Complaint.road))
        .filter(Complaint.status.notin_(RESOLVED_STATUSES))
    )
    road_query = db.query(Road).filter(Road.road_health_score < LOW_RHI_THRESHOLD)
    if db_region:
        comp_query = comp_query.filter(Complaint.region == db_region)
        road_query = road_query.filter(Road.region == db_region)

    active_complaints = comp_query.all()
    low_rhi_roads = road_query.all()

    # Pre-score primary route to decide whether smart detour generation is needed
    primary_scored, worst_seg_idx = _score_candidate_route(
        unique_raw_routes[0], active_complaints, low_rhi_roads, mode, 0
    )

    # 3. Smart Detour Generation when only 1 route returned or primary hits Critical hazards
    needs_detour = (
        len(unique_raw_routes) == 1
        or primary_scored["hazard_summary"]["critical"] > 0
    )
    if needs_detour:
        coords_lng_lat = unique_raw_routes[0]["geometry"]["coordinates"]
        anchor_idx = (
            worst_seg_idx
            if worst_seg_idx is not None
            else max(0, len(coords_lng_lat) // 2 - 1)
        )
        detour_waypoints = _compute_perpendicular_detours(
            coords_lng_lat, anchor_idx, offset_m=DETOUR_OFFSET_M
        )
        for via_lng, via_lat in detour_waypoints:
            try:
                alt_routes = _fetch_osrm_routes(
                    [(start_lng, start_lat), (via_lng, via_lat), (end_lng, end_lat)],
                    alternatives=False,
                    timeout=5,
                )
            except RoutingServiceError:
                continue

            for alt in alt_routes:
                cleaned_alt = _trim_endpoint_overshoot(
                    alt, start_lat, start_lng, end_lat, end_lng
                )
                # Reject absurdly long detours (> 2.2x primary distance)
                if cleaned_alt["distance"] > unique_raw_routes[0]["distance"] * 2.2:
                    continue
                sig = _route_signature(cleaned_alt)
                if sig not in seen_sigs:
                    seen_sigs.add(sig)
                    unique_raw_routes.append(cleaned_alt)

    # 4. Score every unique candidate route
    candidates: List[Dict[str, Any]] = []
    for idx, raw in enumerate(unique_raw_routes):
        scored, _ = _score_candidate_route(
            raw, active_complaints, low_rhi_roads, mode, idx
        )
        candidates.append(scored)

    # 5. Select fastest & smoothest routes
    fastest = min(candidates, key=lambda r: (r["duration_min"], r["distance_km"]))
    smoothest = min(
        candidates,
        key=lambda r: (
            r["hazard_penalty"],
            -r["smoothness_score"],
            r["duration_min"],
        ),
    )

    same_route = fastest["id"] == smoothest["id"]

    for c in candidates:
        c["is_fastest"] = c["id"] == fastest["id"]
        c["is_smoothest"] = c["id"] == smoothest["id"]
        if c["is_smoothest"]:
            c["label"] = "smoothest"
        elif c["is_fastest"]:
            c["label"] = "fastest"
        else:
            c["label"] = "alternate"

    comparison = {
        "extra_minutes": round(smoothest["duration_min"] - fastest["duration_min"], 1),
        "extra_distance_km": round(smoothest["distance_km"] - fastest["distance_km"], 2),
        "hazards_avoided": max(
            0, fastest["hazard_summary"]["total"] - smoothest["hazard_summary"]["total"]
        ),
        "critical_avoided": max(
            0,
            fastest["hazard_summary"]["critical"]
            - smoothest["hazard_summary"]["critical"],
        ),
        "low_rhi_avoided": max(
            0,
            fastest["low_rhi_stretches_count"] - smoothest["low_rhi_stretches_count"],
        ),
        "smoothness_gain": round(
            smoothest["smoothness_score"] - fastest["smoothness_score"], 1
        ),
        "same_route": same_route,
    }

    return {
        "vehicle_mode": mode,
        "region": db_region or "ALL",
        "fastest_route": fastest,
        "smoothest_route": smoothest,
        "all_candidates": candidates,
        "comparison": comparison,
    }


def get_nearby_hazards(
    db: Session,
    lat: float,
    lng: float,
    radius_m: float = 250.0,
    region: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """
    Queries active unresolved hazards from the database, computes exact
    Haversine distance in meters from (lat, lng), filters within radius_m,
    and returns matches sorted nearest-first.
    """
    effective_radius = max(1.0, min(1000.0, float(radius_m)))

    comp_query = (
        db.query(Complaint)
        .options(joinedload(Complaint.road))
        .filter(Complaint.status.notin_(RESOLVED_STATUSES))
    )

    if region and region.strip().lower() != "all":
        db_region = normalize_region(region, lat, lat)
        if db_region:
            comp_query = comp_query.filter(Complaint.region == db_region)

    active_complaints = comp_query.all()
    nearby: List[Dict[str, Any]] = []

    for comp in active_complaints:
        if comp.latitude is None or comp.longitude is None:
            continue
        c_lat = float(comp.latitude)
        c_lng = float(comp.longitude)
        if not (math.isfinite(c_lat) and math.isfinite(c_lng)):
            continue

        dist_m = haversine_m(lat, lng, c_lat, c_lng)
        if dist_m > effective_radius:
            continue

        nearby.append(
            {
                "ticket_id": comp.tracking_id,
                "defect_type": comp.damage_type,
                "severity": comp.severity or "Medium",
                "road_name": comp.road.name if comp.road else "Unmapped Local Sector",
                "road_id": comp.road_id,
                "lat": c_lat,
                "lng": c_lng,
                "distance_m": round(dist_m, 1),
                "evidence_url": comp.evidence_image_url,
            }
        )

    nearby.sort(key=lambda item: item["distance_m"])
    return nearby
