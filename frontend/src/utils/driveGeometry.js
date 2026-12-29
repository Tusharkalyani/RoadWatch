const EARTH_RADIUS_M = 6371000.0;
const METERS_PER_DEG_LAT = 111320.0;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

export function haversineMeters(lat1, lng1, lat2, lng2) {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dPhi = toRad(lat2 - lat1);
  const dLambda = toRad(lng2 - lng1);
  const a =
    Math.sin(dPhi / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

/**
 * Returns clockwise compass bearing in degrees [0, 360) from point 1 to point 2.
 */
export function bearingDegrees(lat1, lng1, lat2, lng2) {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lng2 - lng1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

/**
 * Converts a GeoJSON LineString geometry ([lng, lat][]) into cumulative metric
 * lookup arrays for smooth interpolation and GPS projection.
 */
export function buildPolylineMetrics(geometry) {
  const raw = geometry?.coordinates;
  if (!Array.isArray(raw) || raw.length < 2) {
    return { points: [], cumulativeM: [], totalM: 0 };
  }

  const points = raw
    .filter((pt) => Array.isArray(pt) && pt.length >= 2)
    .map((pt) => [Number(pt[1]), Number(pt[0])]); // [lat, lng]

  if (points.length < 2) {
    return { points: [], cumulativeM: [], totalM: 0 };
  }

  const cumulativeM = [0];
  for (let i = 1; i < points.length; i += 1) {
    const segM = haversineMeters(
      points[i - 1][0],
      points[i - 1][1],
      points[i][0],
      points[i][1]
    );
    cumulativeM.push(cumulativeM[i - 1] + segM);
  }

  return {
    points,
    cumulativeM,
    totalM: cumulativeM[cumulativeM.length - 1],
  };
}

/**
 * Samples interpolated { lat, lng, heading, distanceM } at a given distanceM
 * along precomputed polyline metrics.
 */
export function samplePolylineAtDistance(metrics, distanceM) {
  const { points, cumulativeM, totalM } = metrics || {};
  if (!points || points.length === 0) return null;
  if (points.length === 1 || totalM <= 0) {
    return { lat: points[0][0], lng: points[0][1], heading: 0, distanceM: 0 };
  }

  const clamped = Math.max(0, Math.min(totalM, distanceM));

  // Binary search segment containing clamped
  let low = 0;
  let high = cumulativeM.length - 2;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (cumulativeM[mid] <= clamped) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }

  const i = low;
  const startM = cumulativeM[i];
  const endM = cumulativeM[i + 1];
  const segLen = endM - startM;
  const t = segLen > 0 ? (clamped - startM) / segLen : 0;

  const p1 = points[i];
  const p2 = points[i + 1];
  const lat = p1[0] + (p2[0] - p1[0]) * t;
  const lng = p1[1] + (p2[1] - p1[1]) * t;
  const heading =
    segLen > 0.25 ? bearingDegrees(p1[0], p1[1], p2[0], p2[1]) : 0;

  return { lat, lng, heading, distanceM: clamped };
}

/**
 * Projects an arbitrary GPS (lat, lng) coordinate onto a polyline and returns
 * { distanceFromStartM, offRouteM }.
 */
export function projectPointOntoPolyline(lat, lng, metrics) {
  const { points, cumulativeM } = metrics || {};
  if (!points || points.length < 2) {
    return { distanceFromStartM: 0, offRouteM: Infinity };
  }

  let bestOffM = Infinity;
  let bestAlongM = 0;

  for (let i = 0; i < points.length - 1; i += 1) {
    const [lat1, lng1] = points[i];
    const [lat2, lng2] = points[i + 1];
    const refRad = toRad((lat1 + lat2 + lat) / 3);
    const mPerDegLng = METERS_PER_DEG_LAT * Math.cos(refRad);

    const ax = (lng1 - lng) * mPerDegLng;
    const ay = (lat1 - lat) * METERS_PER_DEG_LAT;
    const bx = (lng2 - lng) * mPerDegLng;
    const by = (lat2 - lat) * METERS_PER_DEG_LAT;

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;

    let t = 0;
    if (lenSq > 1e-6) {
      t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
    }

    const projLat = lat1 + (lat2 - lat1) * t;
    const projLng = lng1 + (lng2 - lng1) * t;
    const distM = haversineMeters(lat, lng, projLat, projLng);
    if (distM < bestOffM) {
      bestOffM = distM;
      bestAlongM = cumulativeM[i] + t * (cumulativeM[i + 1] - cumulativeM[i]);
    }
  }

  return { distanceFromStartM: bestAlongM, offRouteM: bestOffM };
}
