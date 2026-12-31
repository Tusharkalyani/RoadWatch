import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  MapContainer,
  TileLayer,
  Polyline,
  Marker,
  Popup,
  Tooltip,
  ZoomControl,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Clock, Layers, MapPin, Radar, Route, ShieldAlert } from 'lucide-react';
import L from 'leaflet';
import { FALLBACK_EVIDENCE_FRAME, resolveEvidenceUrl } from '../utils/imageFallback';
import DetectionBadges from './DetectionBadges';
import { SEVERITY_BADGES, casePath, getSlaInfo, isActiveStatus, roadPath } from '../utils/navigation';
import { tabIndicatorTransition } from '../utils/motion';

// Fix default Leaflet icon paths
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const BASEMAPS = [
  {
    id: 'light',
    label: 'Audit Light',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    attribution:
      'Tiles &copy; Esri &mdash; &copy; OpenStreetMap contributors',
    subdomains: undefined,
    maxNativeZoom: 16,
    maxZoom: 19,
  },
  {
    id: 'streets',
    label: 'Muted Streets',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    subdomains: 'abc',
    maxNativeZoom: 19,
    maxZoom: 19,
  },
  {
    id: 'satellite',
    label: 'Satellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution:
      'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, GIS User Community',
    subdomains: undefined,
    maxNativeZoom: 18,
    maxZoom: 19,
  },
];

const SEVERITY_PIN_COLOR = {
  Critical: '#B91C1C', // Crimson
  High: '#C27803',     // Amber
  Medium: '#B48A3E',   // Royal Gold
  Low: '#107548',      // Forest Emerald
};

function getRoadColor(score) {
  if (score >= 70) return '#107548'; // Forest Emerald (Healthy)
  if (score >= 40) return '#C27803'; // Amber (Moderate)
  return '#B91C1C';                  // Crimson (Critical)
}

function getRoadWeight(zoom) {
  const z = Math.round(zoom);
  if (z <= 11) return 3;
  if (z === 12) return 4;
  if (z === 13) return 5.5;
  if (z === 14) return 7.5;
  if (z === 15) return 10;
  if (z === 16) return 12.5;
  return 15; // zoom >= 17
}

function createMicroDefectIcon(severity, zoom, status) {
  const z = Math.round(zoom);
  const resolved = !isActiveStatus(status);
  const dotSize = resolved ? Math.max(10, z >= 17 ? 13 : 11) : (z >= 17 ? 18 : z === 16 ? 16 : 14);
  const hitSize = dotSize + 10;
  const color = resolved ? '#107548' : (SEVERITY_PIN_COLOR[severity] || '#B91C1C');
  const showPulse = severity === 'Critical' && !resolved;
  const opacity = resolved ? 0.65 : 1;

  const html = `
    <div style="position: relative; display: flex; align-items: center; justify-content: center; width: ${hitSize}px; height: ${hitSize}px; opacity: ${opacity};">
      ${
        showPulse
          ? `<span class="defect-pin-pulse" style="position: absolute; width: ${dotSize + 6}px; height: ${dotSize + 6}px; border-radius: 9999px; background: rgba(185, 28, 28, 0.42); pointer-events: none;"></span>`
          : ''
      }
      <span class="rw-pin-dot" style="position: relative; width: ${dotSize}px; height: ${dotSize}px; border-radius: 9999px; background: ${color}; border: 2px solid #FFFFFF; box-shadow: 0 2px 5px rgba(15, 35, 66, 0.28); display: block;"></span>
    </div>
  `;

  return L.divIcon({
    html,
    className: 'custom-defect-marker',
    iconSize: [hitSize, hitSize],
    iconAnchor: [hitSize / 2, hitSize / 2],
    popupAnchor: [0, -(dotSize / 2 + 2)],
  });
}

function isValidCoord(lat, lng) {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  );
}

/**
 * Interpolate a point at normalized arc-length fraction t (0..1) along a [lat, lng][] polyline.
 */
function samplePolylinePoint(coords, fraction) {
  if (!Array.isArray(coords) || coords.length === 0) return null;
  if (coords.length === 1) return coords[0];

  const clamped = Math.max(0, Math.min(1, fraction));
  const segLengths = [];
  let total = 0;

  for (let i = 1; i < coords.length; i += 1) {
    const dLat = coords[i][0] - coords[i - 1][0];
    const dLng = coords[i][1] - coords[i - 1][1];
    const len = Math.hypot(dLat, dLng);
    segLengths.push(len);
    total += len;
  }

  if (total === 0) return coords[0];

  const target = total * clamped;
  let acc = 0;
  for (let i = 0; i < segLengths.length; i += 1) {
    const seg = segLengths[i];
    if (acc + seg >= target || i === segLengths.length - 1) {
      const localT = seg > 0 ? (target - acc) / seg : 0;
      return [
        coords[i][0] + (coords[i + 1][0] - coords[i][0]) * localT,
        coords[i][1] + (coords[i + 1][1] - coords[i][1]) * localT,
      ];
    }
    acc += seg;
  }
  return coords[Math.floor(coords.length / 2)];
}

/**
 * Return exact complaint coordinates when distinct, or deterministically snap/spread
 * missing or overlapping defects along the parent road polyline so each pin is tappable.
 */
function computePositionedComplaints(complaints, roadById) {
  if (!Array.isArray(complaints) || complaints.length === 0) return [];

  const withValidCoords = [];
  const missingByRoad = new Map();

  complaints.forEach((c) => {
    const lat = Number(c.latitude);
    const lng = Number(c.longitude);
    if (c.latitude !== null && c.latitude !== undefined && c.longitude !== null && c.longitude !== undefined && isValidCoord(lat, lng)) {
      withValidCoords.push({ complaint: c, lat, lng });
    } else if (c.road_id && roadById.has(c.road_id)) {
      const list = missingByRoad.get(c.road_id) || [];
      list.push(c);
      missingByRoad.set(c.road_id, list);
    }
  });

  // Sort deterministically so spreading never flickers across renders
  const getKey = (c) => String(c.tracking_id || c.id || '');

  const positioned = [];

  // Group complaints that share virtually identical coordinates (~1m precision)
  const coordGroups = new Map();
  withValidCoords.forEach((entry) => {
    const bucket = `${entry.lat.toFixed(5)},${entry.lng.toFixed(5)}`;
    const group = coordGroups.get(bucket) || [];
    group.push(entry);
    coordGroups.set(bucket, group);
  });

  coordGroups.forEach((group) => {
    if (group.length === 1) {
      const { complaint, lat, lng } = group[0];
      positioned.push({ complaint, lat, lng, isSnapped: false });
      return;
    }

    // Multiple complaints share the same coordinate — sort and spread cleanly along parent road if possible
    const sorted = [...group].sort((a, b) => getKey(a.complaint).localeCompare(getKey(b.complaint)));
    const firstRoad = sorted[0].complaint.road_id ? roadById.get(sorted[0].complaint.road_id) : null;
    const sameRoadCoords =
      firstRoad &&
      Array.isArray(firstRoad.coordinates) &&
      firstRoad.coordinates.length >= 2 &&
      sorted.every((item) => item.complaint.road_id === firstRoad.id)
        ? firstRoad.coordinates
        : null;

    if (sameRoadCoords) {
      // Find nearest vertex direction for subtle spacing right along the polyline
      const spreadCount = sorted.length;
      sorted.forEach((entry, idx) => {
        const fraction =
          spreadCount === 1
            ? 0.5
            : 0.2 + (0.6 * idx) / (spreadCount - 1);
        const snapped = samplePolylinePoint(sameRoadCoords, fraction);
        if (snapped && isValidCoord(snapped[0], snapped[1])) {
          positioned.push({
            complaint: entry.complaint,
            lat: snapped[0],
            lng: snapped[1],
            isSnapped: true,
          });
        } else {
          positioned.push({ complaint: entry.complaint, lat: entry.lat, lng: entry.lng, isSnapped: false });
        }
      });
    } else {
      // Deterministic tiny radial fan-out (~20m) so every marker remains tappable
      const radiusDeg = 0.00022;
      sorted.forEach((entry, idx) => {
        const angle = (2 * Math.PI * idx) / sorted.length;
        positioned.push({
          complaint: entry.complaint,
          lat: entry.lat + Math.sin(angle) * radiusDeg,
          lng: entry.lng + Math.cos(angle) * radiusDeg,
          isSnapped: true,
        });
      });
    }
  });

  // Deterministically place complaints missing coordinates along their parent road polyline
  missingByRoad.forEach((list, roadId) => {
    const road = roadById.get(roadId);
    if (!road || !Array.isArray(road.coordinates) || road.coordinates.length < 2) return;
    const sorted = [...list].sort((a, b) => getKey(a).localeCompare(getKey(b)));
    sorted.forEach((c, idx) => {
      const fraction =
        sorted.length === 1 ? 0.5 : 0.2 + (0.6 * idx) / (sorted.length - 1);
      const pt = samplePolylinePoint(road.coordinates, fraction);
      if (pt && isValidCoord(pt[0], pt[1])) {
        positioned.push({ complaint: c, lat: pt[0], lng: pt[1], isSnapped: true });
      }
    });
  });

  return positioned;
}

function MapEventBridge({ onMapClick, onViewChange }) {
  const map = useMap();

  useEffect(() => {
    onViewChange({ zoom: map.getZoom(), bounds: map.getBounds() });
  }, [map, onViewChange]);

  useMapEvents({
    click(e) {
      if (onMapClick) {
        onMapClick({ lat: e.latlng.lat, lng: e.latlng.lng });
      }
    },
    zoomend() {
      onViewChange({ zoom: map.getZoom(), bounds: map.getBounds() });
    },
    moveend() {
      onViewChange({ zoom: map.getZoom(), bounds: map.getBounds() });
    },
  });

  return null;
}

function createRoutePinIcon(letter, ringColor) {
  return L.divIcon({
    html: `
      <div style="width: 28px; height: 28px; border-radius: 9999px; background: #0F2342; border: 3px solid ${ringColor}; box-shadow: 0 3px 10px rgba(15,35,66,0.38); display: flex; align-items: center; justify-content: center; color: #FFFFFF; font-family: 'JetBrains Mono', monospace; font-size: 12px; font-weight: 700;">
        ${letter}
      </div>
    `,
    className: 'custom-route-endpoint-marker',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
}

function createRouteHazardIcon(severity, isApproaching = false) {
  const color = SEVERITY_PIN_COLOR[severity] || '#B91C1C';
  const showPulse = isApproaching || severity === 'Critical';
  const size = isApproaching ? 42 : 28;
  const dot = isApproaching ? 24 : 18;
  const ringBg =
    severity === 'Critical'
      ? 'rgba(185, 28, 28, 0.52)'
      : severity === 'High'
      ? 'rgba(194, 120, 3, 0.50)'
      : 'rgba(180, 138, 62, 0.50)';
  return L.divIcon({
    html: `
      <div style="position: relative; display: flex; align-items: center; justify-content: center; width: ${size}px; height: ${size}px;">
        ${
          showPulse
            ? `<span class="${isApproaching ? 'drive-hazard-pulse' : 'defect-pin-pulse'}" style="position: absolute; width: ${isApproaching ? 34 : 24}px; height: ${isApproaching ? 34 : 24}px; border-radius: 9999px; background: ${ringBg}; pointer-events: none;"></span>`
            : ''
        }
        <span class="rw-pin-dot" style="position: relative; width: ${dot}px; height: ${dot}px; border-radius: 9999px; background: ${color}; border: ${isApproaching ? '3px' : '2.5px'} solid #FFFFFF; box-shadow: 0 ${isApproaching ? '4px 12px' : '2px 7px'} rgba(15,35,66,0.42); display: flex; align-items: center; justify-content: center; color: #FFFFFF; font-family: 'JetBrains Mono', monospace; font-size: ${isApproaching ? '12px' : '10px'}; font-weight: 800;">!</span>
      </div>
    `,
    className: 'custom-defect-marker',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(dot / 2 + 2)],
  });
}

function createVehicleMarkerIcon(heading = 0) {
  const rot = Number.isFinite(heading) ? heading : 0;
  return L.divIcon({
    html: `
      <div style="position: relative; width: 42px; height: 42px; display: flex; align-items: center; justify-content: center;">
        <span style="position: absolute; width: 38px; height: 38px; border-radius: 9999px; background: rgba(15, 35, 66, 0.16); border: 1.5px solid rgba(180, 138, 62, 0.45); pointer-events: none;"></span>
        <div class="drive-vehicle-arrow" style="position: relative; width: 28px; height: 28px; border-radius: 9999px; background: #0F2342; border: 2.5px solid #FFFFFF; box-shadow: 0 4px 12px rgba(15,35,66,0.48); display: flex; align-items: center; justify-content: center; transform: rotate(${rot.toFixed(1)}deg);">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="#B48A3E" stroke="#FFFFFF" stroke-width="1.2" stroke-linejoin="round" style="display: block; transform: translateY(-1px);">
            <polygon points="12 2 20 21 12 16.5 4 21 12 2" />
          </svg>
        </div>
      </div>
    `,
    className: 'custom-vehicle-marker',
    iconSize: [42, 42],
    iconAnchor: [21, 21],
  });
}

function geoJsonToLatLngs(geometry) {
  const coords = geometry?.coordinates;
  if (!Array.isArray(coords)) return [];
  return coords
    .filter((pt) => Array.isArray(pt) && pt.length >= 2)
    .map((pt) => [Number(pt[1]), Number(pt[0])]);
}

function formatAlongDist(meters) {
  if (typeof meters !== 'number' || Number.isNaN(meters)) return '—';
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}

function MapRecenter({ region, skip }) {
  const map = useMap();
  useEffect(() => {
    if (skip) return;
    if (region === 'BLR') {
      map.flyTo([12.945, 77.585], 12, { duration: 0.65 });
    } else {
      map.flyTo([23.0775, 76.8513], 13, { duration: 0.65 });
    }
  }, [region, skip, map]);
  return null;
}

function FitRouteBounds({ routeResult, panelExpanded, startPoint, endPoint, disabled }) {
  const map = useMap();
  useEffect(() => {
    if (disabled || !routeResult) return;
    const pts = [
      ...geoJsonToLatLngs(routeResult.fastest_route?.geometry),
      ...geoJsonToLatLngs(routeResult.smoothest_route?.geometry),
    ];
    if (startPoint) pts.push([startPoint.lat, startPoint.lng]);
    if (endPoint) pts.push([endPoint.lat, endPoint.lng]);
    if (pts.length < 2) return;

    const bounds = L.latLngBounds(pts);
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 640;
    map.flyToBounds(bounds, {
      paddingTopLeft: [panelExpanded && isDesktop ? 395 : 44, 52],
      paddingBottomRight: [56, 78],
      maxZoom: 16,
      duration: 0.65,
    });
  }, [routeResult, panelExpanded, disabled, map]);
  return null;
}

function DriveVehicleFollower({ driveModeActive, vehicleState, autoFollow }) {
  const map = useMap();
  const enteredDriveRef = React.useRef(false);
  const lastPanRef = React.useRef(0);

  useEffect(() => {
    if (!driveModeActive) {
      enteredDriveRef.current = false;
      return;
    }
    if (!vehicleState || !isValidCoord(vehicleState.lat, vehicleState.lng)) return;

    // On entering drive mode, zoom smoothly in once so street geometry is crisp
    if (!enteredDriveRef.current) {
      enteredDriveRef.current = true;
      const targetZoom = Math.max(map.getZoom(), 15);
      map.setView([vehicleState.lat, vehicleState.lng], targetZoom, {
        animate: true,
        duration: 0.55,
      });
      lastPanRef.current = Date.now();
      return;
    }

    if (!autoFollow) return;
    const now = Date.now();
    if (now - lastPanRef.current < 180) return;
    lastPanRef.current = now;
    map.panTo([vehicleState.lat, vehicleState.lng], {
      animate: true,
      duration: 0.3,
      noMoveStart: true,
    });
  }, [driveModeActive, vehicleState, autoFollow, map]);

  return null;
}

function FocusHazardPan({ target }) {
  const map = useMap();
  useEffect(() => {
    if (!target || !isValidCoord(target.lat, target.lng)) return;
    map.flyTo([target.lat, target.lng], Math.max(map.getZoom(), 15), {
      duration: 0.65,
    });
  }, [target, map]);
  return null;
}

function FocusSelectedRoad({ selectedRoad, disabled }) {
  const map = useMap();
  const lastFocusedIdRef = React.useRef(null);

  useEffect(() => {
    if (disabled || !selectedRoad) {
      if (!selectedRoad) lastFocusedIdRef.current = null;
      return;
    }
    if (lastFocusedIdRef.current === selectedRoad.id) return;
    const coords = Array.isArray(selectedRoad.coordinates)
      ? selectedRoad.coordinates.filter((pt) => Array.isArray(pt) && pt.length >= 2 && isValidCoord(pt[0], pt[1]))
      : [];
    if (coords.length === 0) return;

    lastFocusedIdRef.current = selectedRoad.id;
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 640;
    const bounds = L.latLngBounds(coords);
    if (coords.length === 1 || bounds.getNorthEast().equals(bounds.getSouthWest())) {
      map.flyTo(coords[0], 15, { duration: 0.65 });
    } else {
      map.flyToBounds(bounds, {
        paddingTopLeft: [48, 56],
        paddingBottomRight: [isDesktop ? 510 : 48, 84],
        maxZoom: 16,
        duration: 0.65,
      });
    }
  }, [selectedRoad, disabled, map]);

  return null;
}

function ClosePopupOnSelection({ selectedRoadId }) {
  const map = useMap();
  useEffect(() => {
    if (selectedRoadId != null) {
      map.closePopup();
    }
  }, [selectedRoadId, map]);
  return null;
}

export default function MapView({
  region,
  roads,
  complaints,
  selectedRoad,
  onSelectRoad,
  onSelectComplaint,
  onPickCoordinates,
  routeModeOpen = false,
  routePanelCollapsed = false,
  onToggleRouteMode,
  routeResult = null,
  activeRouteKey = 'smoothest',
  onSelectActiveRoute,
  startPoint = null,
  endPoint = null,
  pickingMode = null,
  focusHazardTarget = null,
  skipRegionRecenter = false,
  driveModeActive = false,
  driveIsFreeDrive = false,
  vehicleState = null,
  autoFollow = true,
  activeWarningTicketId = null,
  nearbyHazards = [],
  onStartFreeDrive = null,
}) {
  const navigate = useNavigate();
  const [filter, setFilter] = useState('ALL'); // 'ALL' | 'CRITICAL' | 'NH' | 'SH' | 'MDR'
  const [basemap, setBasemap] = useState('light'); // 'light' | 'streets' | 'satellite'
  const [showResolved, setShowResolved] = useState(false);
  const [clickedCoord, setClickedCoord] = useState(null);
  const [hoveredRoadId, setHoveredRoadId] = useState(null);

  const initialCenter = region === 'BLR' ? [12.945, 77.585] : [23.0775, 76.8513];
  const initialZoom = region === 'BLR' ? 12 : 13;

  const [mapViewState, setMapViewState] = useState({ zoom: initialZoom, bounds: null });
  const currentZoom = mapViewState.zoom;

  useEffect(() => {
    setHoveredRoadId(null);
    setClickedCoord(null);
  }, [region]);

  const handleViewChange = useCallback((nextState) => {
    setMapViewState(nextState);
  }, []);

  const handleMapClick = useCallback(
    (coords) => {
      if (pickingMode) {
        if (onPickCoordinates) {
          onPickCoordinates(coords);
        }
        return;
      }
      setClickedCoord(coords);
      if (onPickCoordinates) {
        onPickCoordinates(coords);
      }
    },
    [onPickCoordinates, pickingMode]
  );

  const hasRouteOverlay = Boolean(routeResult && routeResult.fastest_route && routeResult.smoothest_route);
  const fastestLatLngs = useMemo(
    () => (hasRouteOverlay ? geoJsonToLatLngs(routeResult.fastest_route.geometry) : []),
    [hasRouteOverlay, routeResult]
  );
  const smoothestLatLngs = useMemo(
    () => (hasRouteOverlay ? geoJsonToLatLngs(routeResult.smoothest_route.geometry) : []),
    [hasRouteOverlay, routeResult]
  );
  const routeSame = Boolean(routeResult?.comparison?.same_route);
  const activeRouteObj = hasRouteOverlay
    ? activeRouteKey === 'fastest'
      ? routeResult.fastest_route
      : routeResult.smoothest_route
    : null;
  const routeHazards = useMemo(
    () => activeRouteObj?.hazards_along_route || [],
    [activeRouteObj]
  );

  const startPinIcon = useMemo(() => createRoutePinIcon('A', '#107548'), []);
  const endPinIcon = useMemo(() => createRoutePinIcon('B', '#B48A3E'), []);
  const routeHazardIcons = useMemo(
    () => ({
      Critical: createRouteHazardIcon('Critical', false),
      High: createRouteHazardIcon('High', false),
      Medium: createRouteHazardIcon('Medium', false),
      Low: createRouteHazardIcon('Low', false),
    }),
    []
  );
  const approachingHazardIcons = useMemo(
    () => ({
      Critical: createRouteHazardIcon('Critical', true),
      High: createRouteHazardIcon('High', true),
      Medium: createRouteHazardIcon('Medium', true),
      Low: createRouteHazardIcon('Low', true),
    }),
    []
  );
  const vehicleIcon = useMemo(
    () => createVehicleMarkerIcon(vehicleState?.heading || 0),
    [Math.round((vehicleState?.heading || 0) / 3) * 3]
  );

  const activeBasemap = useMemo(
    () => BASEMAPS.find((b) => b.id === basemap) || BASEMAPS[0],
    [basemap]
  );

  const isSatellite = basemap === 'satellite';
  const baseRoadWeight = getRoadWeight(currentZoom);

  const roadById = useMemo(() => {
    const map = new Map();
    (roads || []).forEach((r) => map.set(r.id, r));
    return map;
  }, [roads]);

  const roadComplaintCounts = useMemo(() => {
    const counts = new Map();
    (complaints || []).forEach((c) => {
      if (c.road_id != null && (showResolved || isActiveStatus(c.status))) {
        counts.set(c.road_id, (counts.get(c.road_id) || 0) + 1);
      }
    });
    return counts;
  }, [complaints, showResolved]);

  const clickedIcon = useMemo(
    () =>
      L.divIcon({
        html: `
          <div style="width: 22px; height: 22px; border-radius: 9999px; background: #0F2342; border: 2px solid #B48A3E; box-shadow: 0 2px 6px rgba(15,35,66,0.3); display: flex; align-items: center; justify-content: center; color: #B48A3E; font-size: 11px; font-weight: bold;">
            +
          </div>
        `,
        className: 'custom-click-marker',
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      }),
    []
  );

  // Filter roads cleanly according to the floating pill bar and order selected/hovered road on top
  const orderedRoads = useMemo(() => {
    const filtered = (roads || []).filter((r) => {
      if (!Array.isArray(r.coordinates) || r.coordinates.length < 2) return false;
      if (filter === 'CRITICAL') return r.road_health_score < 50;
      if (filter === 'NH') return r.road_type === 'NH';
      if (filter === 'SH') return r.road_type === 'SH';
      if (filter === 'MDR') return r.road_type === 'MDR';
      return true;
    });

    return filtered.sort((a, b) => {
      const aRank = a.id === selectedRoad?.id ? 2 : a.id === hoveredRoadId ? 1 : 0;
      const bRank = b.id === selectedRoad?.id ? 2 : b.id === hoveredRoadId ? 1 : 0;
      return aRank - bRank;
    });
  }, [roads, filter, selectedRoad, hoveredRoadId]);

  // Compute deterministic coordinates once per complaints/roads dataset update
  const positionedComplaints = useMemo(() => {
    const filteredComplaints = showResolved
      ? complaints || []
      : (complaints || []).filter((c) => isActiveStatus(c.status));
    return computePositionedComplaints(filteredComplaints, roadById);
  }, [complaints, roadById, showResolved]);

  // Zoom-gated visibility: all pins at zoom >= 15, or selected road's pins at zoom >= 14
  const roundedZoom = Math.round(currentZoom);
  const visiblePins = useMemo(() => {
    if (roundedZoom >= 15) return positionedComplaints;
    if (roundedZoom === 14 && selectedRoad?.id) {
      return positionedComplaints.filter((p) => p.complaint.road_id === selectedRoad.id);
    }
    return [];
  }, [positionedComplaints, roundedZoom, selectedRoad]);

  // Count how many rendered pins fall inside the current viewport for the bottom legend
  const visiblePinsInViewCount = useMemo(() => {
    if (visiblePins.length === 0) return 0;
    if (!mapViewState.bounds) return visiblePins.length;
    return visiblePins.filter((p) => mapViewState.bounds.contains([p.lat, p.lng])).length;
  }, [visiblePins, mapViewState.bounds]);

  // Memoize icons per severity at current zoom bracket to avoid unnecessary DOM thrashing
  const iconZoomBucket = Math.min(17, Math.max(15, roundedZoom));
  const pinIcons = useMemo(() => {
    const iconCache = {};
    ['Critical', 'High', 'Medium', 'Low'].forEach((sev) => {
      iconCache[`${sev}_open`] = createMicroDefectIcon(sev, iconZoomBucket, 'Open');
      iconCache[`${sev}_resolved`] = createMicroDefectIcon(sev, iconZoomBucket, 'Resolved');
    });
    return iconCache;
  }, [iconZoomBucket]);

  const hasSelection = Boolean(selectedRoad);

  const handleOpenRoadStretch = (e, complaint, parentRoad) => {
    e.preventDefault();
    e.stopPropagation();
    if (parentRoad && onSelectRoad) {
      onSelectRoad(parentRoad);
    } else if (complaint.road_id) {
      navigate(roadPath(complaint.road_id));
    }
  };

  return (
    <div
      className={`relative w-full h-full overflow-hidden map-mode-${basemap} ${
        pickingMode ? 'cursor-crosshair' : ''
      }`}
    >
      <MapContainer
        center={initialCenter}
        zoom={initialZoom}
        scrollWheelZoom={true}
        zoomControl={false}
        className={`w-full h-full ${pickingMode ? 'cursor-crosshair' : ''}`}
      >
        <ZoomControl position="bottomleft" />

        <TileLayer
          key={activeBasemap.id}
          attribution={activeBasemap.attribution}
          url={activeBasemap.url}
          subdomains={activeBasemap.subdomains || 'abc'}
          maxNativeZoom={activeBasemap.maxNativeZoom}
          maxZoom={activeBasemap.maxZoom}
        />

        <MapRecenter region={region} skip={skipRegionRecenter || hasRouteOverlay || driveModeActive} />
        <FitRouteBounds
          routeResult={routeResult}
          panelExpanded={routeModeOpen && !routePanelCollapsed}
          startPoint={startPoint}
          endPoint={endPoint}
          disabled={driveModeActive}
        />
        <DriveVehicleFollower
          driveModeActive={driveModeActive}
          vehicleState={vehicleState}
          autoFollow={autoFollow}
        />
        <FocusHazardPan target={focusHazardTarget} />
        <FocusSelectedRoad
          selectedRoad={selectedRoad}
          disabled={Boolean(driveModeActive || hasRouteOverlay)}
        />
        <ClosePopupOnSelection selectedRoadId={selectedRoad?.id} />
        <MapEventBridge onMapClick={handleMapClick} onViewChange={handleViewChange} />

        {/* Dual-Layer Casing & Zoom-Responsive Road Polylines */}
        {orderedRoads.map((road) => {
          const isSelected = selectedRoad?.id === road.id;
          const isHovered = hoveredRoadId === road.id;
          const healthColor = getRoadColor(road.road_health_score);
          const roadWeight = baseRoadWeight + (isSelected || isHovered ? 2 : 0);
          const opacity = hasRouteOverlay
            ? 0.28
            : hasSelection && !isSelected
            ? 0.38
            : isSelected
            ? 1
            : 0.94;
          const casingColor = isSatellite ? '#0f172a' : '#ffffff';
          const casingOpacity = hasRouteOverlay
            ? 0.22
            : hasSelection && !isSelected
            ? 0.35
            : 0.96;

          const dashArray =
            road.road_type === 'MDR'
              ? `${Math.max(5, Math.round(roadWeight * 0.9))}, ${Math.max(9, Math.round(roadWeight * 1.9))}`
              : undefined;

          return (
            <React.Fragment key={road.id}>
              {/* Selected road outer navy focus highlight */}
              {isSelected && (
                <Polyline
                  positions={road.coordinates}
                  pathOptions={{
                    color: '#0F2342',
                    weight: roadWeight + 9,
                    opacity: isSatellite ? 0.55 : 0.28,
                    lineCap: 'round',
                    lineJoin: 'round',
                    interactive: false,
                  }}
                />
              )}

              {/* Bottom Casing (Halo) */}
              <Polyline
                positions={road.coordinates}
                pathOptions={{
                  color: casingColor,
                  weight: roadWeight + 3.5,
                  opacity: casingOpacity,
                  lineCap: 'round',
                  lineJoin: 'round',
                  interactive: false,
                }}
              />

              {/* Top Semantic Health Polyline */}
              <Polyline
                positions={road.coordinates}
                pathOptions={{
                  color: healthColor,
                  weight: roadWeight,
                  opacity,
                  lineCap: 'round',
                  lineJoin: 'round',
                  dashArray,
                }}
                eventHandlers={{
                  click: (e) => {
                    L.DomEvent.stopPropagation(e);
                    if (pickingMode) {
                      handleMapClick({ lat: e.latlng.lat, lng: e.latlng.lng });
                      return;
                    }
                    onSelectRoad(road);
                  },
                  mouseover: () => setHoveredRoadId(road.id),
                  mouseout: () =>
                    setHoveredRoadId((prev) => (prev === road.id ? null : prev)),
                }}
              >
                <Tooltip sticky>
                  <div className="p-1 font-sans text-xs bg-white text-[#0F2342]">
                    <div className="font-serif font-bold text-[#0F2342] flex items-center gap-1.5">
                      <span>{road.name}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-[#64748B] border border-[#CBD5E1] font-sans font-semibold">
                        {road.road_type}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#64748B] mt-0.5">
                      Health Score:{' '}
                      <span
                        className="font-bold font-mono tabular-nums"
                        style={{ color: healthColor }}
                      >
                        {road.road_health_score}/100
                      </span>
                    </div>
                    <div className="text-[10px] text-[#B48A3E] font-medium mt-0.5">
                      Click to open Road Dossier
                    </div>
                  </div>
                </Tooltip>
              </Polyline>
            </React.Fragment>
          );
        })}

        {/* Zoom-Gated Tappable Exact Defect Micro-Pins */}
        {visiblePins.map(({ complaint: c, lat, lng }) => {
          const parentRoad = c.road_id ? roadById.get(c.road_id) : null;
          const totalOnRoad =
            (c.road_id != null && roadComplaintCounts.get(c.road_id)) ||
            parentRoad?.total_complaints_count ||
            parentRoad?.complaints?.length ||
            0;
          const sla = getSlaInfo(c.sla_deadline);
          const isResolved = !isActiveStatus(c.status);
          const iconKey = `${SEVERITY_PIN_COLOR[c.severity] ? c.severity : 'Critical'}_${
            isResolved ? 'resolved' : 'open'
          }`;
          const severityClass = SEVERITY_BADGES[c.severity] || SEVERITY_BADGES.High;

          return (
            <Marker
              key={c.id || c.tracking_id}
              position={[lat, lng]}
              icon={pinIcons[iconKey]}
              zIndexOffset={c.severity === 'Critical' ? 300 : c.severity === 'High' ? 200 : 100}
              eventHandlers={{
                click: (e) => {
                  L.DomEvent.stopPropagation(e);
                },
              }}
            >
              <Popup
                className="rw-defect-popup"
                maxWidth={300}
                minWidth={268}
                autoPanPadding={[32, 32]}
              >
                <div
                  className="bg-white text-[#1E293B] font-sans"
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Header: Monospace Audit ID + Severity Pill */}
                  <div className="px-3.5 pt-3 pb-2 border-b border-[#E2E8F0] bg-[#FAF9F6] pr-9 flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-[#0F2342] tracking-tight truncate tabular-nums">
                      {c.tracking_id}
                    </span>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold whitespace-nowrap shrink-0 ${severityClass}`}
                    >
                      {c.severity}
                    </span>
                  </div>

                  {/* Defect Title & Road Name */}
                  <div className="px-3.5 pt-2.5 pb-2">
                    <div className="font-serif font-bold text-[15px] text-[#0F2342] leading-snug">
                      {c.damage_type}
                    </div>
                    <div className="flex flex-wrap items-center gap-1 mt-1">
                      <DetectionBadges
                        source={c.detection_source}
                        needsHumanReview={c.needs_human_review}
                        compact
                      />
                    </div>
                    <div className="text-[11px] text-[#64748B] flex items-center gap-1 mt-1">
                      <MapPin className="w-3 h-3 text-[#B48A3E] shrink-0" />
                      <span className="break-words leading-tight">
                        {c.road_name || parentRoad?.name || 'Unmapped Local Sector'}
                      </span>
                    </div>
                  </div>

                  {/* Evidence Thumbnail + Agency + Overdue Duration */}
                  <div className="px-3.5 pb-3 flex items-start gap-2.5">
                    <div className="w-[74px] h-[58px] rounded-md overflow-hidden border border-[#E2E8F0] bg-[#0F2342] shrink-0">
                      <img
                        src={resolveEvidenceUrl(c.evidence_image_url)}
                        alt={`${c.damage_type} evidence`}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          e.target.onerror = null;
                          e.target.src = FALLBACK_EVIDENCE_FRAME;
                        }}
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div>
                        <div className="text-[9px] uppercase tracking-wider font-semibold text-[#94A3B8]">
                          Assigned Agency
                        </div>
                        <div className="text-[11px] font-semibold text-[#1E293B] leading-tight break-words">
                          {c.routed_authority || 'Municipal Engineering Dept.'}
                        </div>
                      </div>
                      <div
                        className={`inline-flex items-center gap-1 text-[10px] font-mono font-semibold tabular-nums ${
                          isResolved
                            ? 'text-[#107548]'
                            : sla.overdue
                            ? 'text-[#B91C1C]'
                            : 'text-[#C27803]'
                        }`}
                      >
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>{isResolved ? 'Resolved' : sla.text}</span>
                      </div>
                    </div>
                  </div>

                  {/* Action Footer */}
                  <div className="px-3.5 py-2.5 bg-[#FAF9F6] border-t border-[#E2E8F0] flex flex-col gap-1.5">
                    <a
                      href={casePath(c.tracking_id)}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        navigate(casePath(c.tracking_id));
                      }}
                      className="rw-popup-primary-btn w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-md bg-[#0F2342] hover:bg-[#162D4F] text-white text-[11px] font-semibold transition-colors shadow-2xs"
                    >
                      <span>Full Case Details</span>
                      <ArrowRight className="w-3 h-3 text-[#B48A3E]" />
                    </a>

                    {c.road_id != null && (
                      <button
                        type="button"
                        onClick={(e) => handleOpenRoadStretch(e, c, parentRoad)}
                        className="w-full inline-flex items-center justify-center gap-1 py-1 px-2 rounded-md text-[10px] font-semibold text-[#0F2342] hover:text-[#B48A3E] hover:bg-white border border-transparent hover:border-[#E2E8F0] transition-colors cursor-pointer"
                      >
                        <ShieldAlert className="w-3 h-3 text-[#B48A3E]" />
                        <span>
                          {totalOnRoad > 1
                            ? `All ${totalOnRoad} Damages on Road`
                            : 'All Damages on Road'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </Popup>
            </Marker>
          );
        })}

        {/* Smooth Route vs Fastest Route Overlays with Dual-Layer White Casing */}
        {hasRouteOverlay && (() => {
          const altKey = activeRouteKey === 'fastest' ? 'smoothest' : 'fastest';
          const altLatLngs = altKey === 'fastest' ? fastestLatLngs : smoothestLatLngs;
          const activeLatLngs = activeRouteKey === 'fastest' ? fastestLatLngs : smoothestLatLngs;
          const activeColor = activeRouteKey === 'smoothest' ? '#107548' : '#0F2342';
          const altRouteMeta =
            altKey === 'fastest' ? routeResult.fastest_route : routeResult.smoothest_route;
          const activeRouteMeta =
            activeRouteKey === 'fastest'
              ? routeResult.fastest_route
              : routeResult.smoothest_route;

          return (
            <>
              {/* Alternate (non-selected) dashed slate route underneath */}
              {!routeSame && altLatLngs.length >= 2 && (
                <React.Fragment key={`alt-${altKey}`}>
                  <Polyline
                    positions={altLatLngs}
                    pathOptions={{
                      color: '#FFFFFF',
                      weight: 8,
                      opacity: 0.9,
                      lineCap: 'round',
                      lineJoin: 'round',
                      interactive: false,
                    }}
                  />
                  <Polyline
                    positions={altLatLngs}
                    pathOptions={{
                      color: '#475569',
                      weight: 4.5,
                      opacity: 0.88,
                      dashArray: '8, 9',
                      lineCap: 'round',
                      lineJoin: 'round',
                    }}
                    eventHandlers={{
                      click: (e) => {
                        L.DomEvent.stopPropagation(e);
                        onSelectActiveRoute && onSelectActiveRoute(altKey);
                      },
                    }}
                  >
                    <Tooltip sticky>
                      <div className="text-xs font-sans text-[#0F2342]">
                        <div className="font-serif font-bold capitalize">
                          {altKey} Route (Click to switch)
                        </div>
                        <div className="font-mono text-[10px] text-[#64748B] tabular-nums">
                          {altRouteMeta.duration_min} min · {altRouteMeta.distance_km} km · Smooth{' '}
                          {altRouteMeta.smoothness_score}/100
                        </div>
                      </div>
                    </Tooltip>
                  </Polyline>
                </React.Fragment>
              )}

              {/* Active selected solid route on top */}
              {activeLatLngs.length >= 2 && (
                <React.Fragment key={`active-${activeRouteKey}`}>
                  <Polyline
                    positions={activeLatLngs}
                    pathOptions={{
                      color: '#FFFFFF',
                      weight: 10,
                      opacity: 0.96,
                      lineCap: 'round',
                      lineJoin: 'round',
                      interactive: false,
                    }}
                  />
                  <Polyline
                    positions={activeLatLngs}
                    pathOptions={{
                      color: activeColor,
                      weight: 6,
                      opacity: 1,
                      lineCap: 'round',
                      lineJoin: 'round',
                    }}
                  >
                    <Tooltip sticky>
                      <div className="text-xs font-sans text-[#0F2342]">
                        <div
                          className="font-serif font-bold"
                          style={{ color: activeColor }}
                        >
                          {routeSame
                            ? 'Optimal Route (Fastest & Smoothest)'
                            : activeRouteKey === 'smoothest'
                            ? 'Smoothest Route (Recommended)'
                            : 'Fastest Route'}
                        </div>
                        <div className="font-mono text-[10px] text-[#64748B] tabular-nums">
                          {activeRouteMeta.duration_min} min · {activeRouteMeta.distance_km} km ·
                          Smooth {activeRouteMeta.smoothness_score}/100 ·{' '}
                          {activeRouteMeta.hazard_summary.total} hazard
                          {activeRouteMeta.hazard_summary.total === 1 ? '' : 's'}
                        </div>
                      </div>
                    </Tooltip>
                  </Polyline>
                </React.Fragment>
              )}
            </>
          );
        })()}

        {/* Highlighted Hazards Along Currently Selected Route (Always Visible) */}
        {hasRouteOverlay &&
          routeHazards.map((h) => {
            const sevClass = SEVERITY_BADGES[h.severity] || SEVERITY_BADGES.High;
            const isApproaching =
              Boolean(activeWarningTicketId) && h.ticket_id === activeWarningTicketId;
            return (
              <Marker
                key={`rh-${h.ticket_id}-${h.distance_from_start_m}`}
                position={[h.lat, h.lng]}
                icon={
                  isApproaching
                    ? approachingHazardIcons[h.severity] || approachingHazardIcons.High
                    : routeHazardIcons[h.severity] || routeHazardIcons.High
                }
                zIndexOffset={isApproaching ? 850 : 650}
                eventHandlers={{
                  click: (e) => {
                    L.DomEvent.stopPropagation(e);
                  },
                }}
              >
                <Popup className="rw-defect-popup" maxWidth={290} minWidth={256}>
                  <div
                    className="bg-white text-[#1E293B] font-sans"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="px-3.5 pt-3 pb-2 border-b border-[#E2E8F0] bg-[#FAF9F6] pr-9 flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-[#0F2342] tabular-nums">
                        {h.ticket_id}
                      </span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${sevClass}`}
                      >
                        {h.severity}
                      </span>
                    </div>
                    <div className="px-3.5 pt-2.5 pb-2">
                      <div className="font-serif font-bold text-[15px] text-[#0F2342] leading-snug">
                        {h.defect_type}
                      </div>
                      <div className="text-[11px] text-[#64748B] flex items-center gap-1 mt-0.5">
                        <MapPin className="w-3 h-3 text-[#B48A3E] shrink-0" />
                        <span className="truncate">{h.road_name}</span>
                      </div>
                      <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-mono text-[#0F2342] tabular-nums">
                        At {formatAlongDist(h.distance_from_start_m)} from start
                      </div>
                    </div>
                    <div className="px-3.5 pb-3 flex items-center gap-2.5">
                      <div className="w-[70px] h-[52px] rounded-md overflow-hidden border border-[#E2E8F0] bg-[#0F2342] shrink-0">
                        <img
                          src={resolveEvidenceUrl(h.evidence_url)}
                          alt={`${h.defect_type} evidence`}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            e.target.onerror = null;
                            e.target.src = FALLBACK_EVIDENCE_FRAME;
                          }}
                        />
                      </div>
                      <a
                        href={casePath(h.ticket_id)}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          navigate(casePath(h.ticket_id));
                        }}
                        className="rw-popup-primary-btn flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-md bg-[#0F2342] hover:bg-[#162D4F] text-white text-[11px] font-semibold transition-colors"
                      >
                        <span>Inspect Case</span>
                        <ArrowRight className="w-3 h-3 text-[#B48A3E]" />
                      </a>
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}

        {/* Free-Drive GPS Nearby Hazards (from /api/hazards/nearby) */}
        {driveModeActive &&
          driveIsFreeDrive &&
          (nearbyHazards || []).map((h) => {
            const sevClass = SEVERITY_BADGES[h.severity] || SEVERITY_BADGES.High;
            const isApproaching =
              Boolean(activeWarningTicketId) && h.ticket_id === activeWarningTicketId;
            return (
              <Marker
                key={`nb-${h.ticket_id}`}
                position={[h.lat, h.lng]}
                icon={
                  isApproaching
                    ? approachingHazardIcons[h.severity] || approachingHazardIcons.High
                    : routeHazardIcons[h.severity] || routeHazardIcons.High
                }
                zIndexOffset={isApproaching ? 860 : 680}
              >
                <Popup className="rw-defect-popup" maxWidth={270} minWidth={240}>
                  <div
                    className="bg-white text-[#1E293B] font-sans"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="px-3 py-2 border-b border-[#E2E8F0] bg-[#FAF9F6] pr-9 flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-[#0F2342] tabular-nums">
                        {h.ticket_id}
                      </span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${sevClass}`}
                      >
                        {h.severity}
                      </span>
                    </div>
                    <div className="px-3 py-2.5 space-y-1">
                      <div className="font-serif font-bold text-sm text-[#0F2342]">
                        {h.defect_type}
                      </div>
                      <div className="text-[11px] text-[#64748B] truncate">
                        {h.road_name}
                      </div>
                      <div className="font-mono text-[10px] text-[#B91C1C] font-semibold tabular-nums">
                        {Math.round(h.distance_m)} m from GPS
                      </div>
                      <a
                        href={casePath(h.ticket_id)}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          navigate(casePath(h.ticket_id));
                        }}
                        className="rw-popup-primary-btn mt-1.5 w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-[#0F2342] hover:bg-[#162D4F] text-white text-[11px] font-semibold transition-colors"
                      >
                        <span>Inspect Case</span>
                        <ArrowRight className="w-3 h-3 text-[#B48A3E]" />
                      </a>
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}

        {/* Directional Live Drive-Mode Vehicle Marker */}
        {driveModeActive && vehicleState && isValidCoord(vehicleState.lat, vehicleState.lng) && (
          <Marker
            position={[vehicleState.lat, vehicleState.lng]}
            icon={vehicleIcon}
            zIndexOffset={950}
            interactive={false}
          />
        )}

        {/* Origin (A) & Destination (B) Pins */}
        {routeModeOpen && startPoint && (
          <Marker
            position={[startPoint.lat, startPoint.lng]}
            icon={startPinIcon}
            zIndexOffset={700}
          >
            <Tooltip direction="top" offset={[0, -14]}>
              <span className="font-sans text-[11px] font-semibold text-[#0F2342]">
                A: {startPoint.label || 'Origin'}
              </span>
            </Tooltip>
          </Marker>
        )}
        {routeModeOpen && endPoint && (
          <Marker
            position={[endPoint.lat, endPoint.lng]}
            icon={endPinIcon}
            zIndexOffset={700}
          >
            <Tooltip direction="top" offset={[0, -14]}>
              <span className="font-sans text-[11px] font-semibold text-[#0F2342]">
                B: {endPoint.label || 'Destination'}
              </span>
            </Tooltip>
          </Marker>
        )}

        {/* Clicked coordinate marker (only in standard inspection mode) */}
        {!routeModeOpen && clickedCoord && (
          <Marker position={[clickedCoord.lat, clickedCoord.lng]} icon={clickedIcon}>
            <Popup>
              <div className="p-1 text-xs">
                <strong className="text-[#0F2342] block font-mono">Selected Point</strong>
                <span className="text-[#64748B] block font-mono mt-0.5 tabular-nums">
                  {clickedCoord.lat.toFixed(5)}, {clickedCoord.lng.toFixed(5)}
                </span>
              </div>
            </Popup>
          </Marker>
        )}
      </MapContainer>

      {/* Top-Left Floating Stack: Road Filter Bar + Minimal Basemap Switcher (standard mode) */}
      {!routeModeOpen && !driveModeActive && (
        <div className="absolute top-4 left-3 sm:left-4 z-20 flex flex-col items-start gap-2 pointer-events-none max-w-[calc(100%-13.25rem)] sm:max-w-[calc(100%-15.5rem)]">
          {/* Road Category Filter Pill Bar */}
          <div
            role="group"
            aria-label="Road category filters"
            className="pointer-events-auto bg-white/95 backdrop-blur-md rounded-full border border-[#E2E8F0] p-1 shadow-sm flex flex-wrap items-center gap-0.5 text-xs"
          >
            {[
              { id: 'ALL', label: 'All Roads' },
              { id: 'CRITICAL', label: 'Critical / Poor' },
              { id: 'NH', label: 'NH' },
              { id: 'SH', label: 'SH' },
              { id: 'MDR', label: 'MDR' },
            ].map((item) => {
              const isActive = filter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter(item.id)}
                  aria-pressed={isActive}
                  className={`relative px-3 py-1 rounded-full font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'text-white'
                      : 'text-[#64748B] hover:text-[#0F2342] hover:bg-slate-100/70'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="map-filter-pill"
                      transition={tabIndicatorTransition}
                      className="absolute inset-0 rounded-full bg-[#0F2342] shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Minimal Floating Basemap Switcher + Show Resolved Toggle */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            <div
              role="group"
              aria-label="Map basemap style"
              className="bg-white/95 backdrop-blur-md rounded-full border border-[#E2E8F0] px-1 py-1 shadow-sm flex items-center gap-0.5 text-[11px]"
            >
              <span className="pl-2 pr-1 text-[#B48A3E] flex items-center" aria-hidden="true">
                <Layers className="w-3.5 h-3.5" />
              </span>
              {BASEMAPS.map((layer) => {
                const isActive = basemap === layer.id;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => setBasemap(layer.id)}
                    aria-pressed={isActive}
                    className={`relative px-2.5 py-0.5 rounded-full font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'text-white'
                        : 'text-[#64748B] hover:text-[#0F2342] hover:bg-slate-100/70'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="map-basemap-pill"
                        transition={tabIndicatorTransition}
                        className="absolute inset-0 rounded-full bg-[#0F2342] shadow-2xs"
                      />
                    )}
                    <span className="relative z-10">{layer.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowResolved((v) => !v)}
              aria-pressed={showResolved}
              className={`px-3 py-1 rounded-full border text-[11px] font-semibold shadow-sm backdrop-blur-md transition-all cursor-pointer whitespace-nowrap ${
                showResolved
                  ? 'bg-emerald-50 text-[#107548] border-emerald-300'
                  : 'bg-white/95 text-[#64748B] border-[#E2E8F0] hover:text-[#0F2342] hover:border-[#CBD5E1]'
              }`}
            >
              {showResolved ? 'Showing Resolved' : 'Show Resolved'}
            </button>
          </div>
        </div>
      )}

      {/* Top-Right Smooth Route & Free-Drive GPS Toolbar (hidden during Drive Mode so HUD stays uncluttered) */}
      {onToggleRouteMode && !driveModeActive && (
        <div className="absolute top-4 right-4 z-20 flex flex-col items-end gap-2 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-1.5">
            {onStartFreeDrive && (
              <button
                type="button"
                onClick={onStartFreeDrive}
                title="Start Free-Drive GPS proximity alerts"
                className={`${
                  routeModeOpen && !routePanelCollapsed ? 'hidden md:inline-flex' : 'inline-flex'
                } items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold shadow-sm backdrop-blur-md transition-all cursor-pointer whitespace-nowrap bg-white/95 text-[#0F2342] border-[#E2E8F0] hover:border-[#B48A3E]`}
              >
                <Radar className="w-3.5 h-3.5 text-[#B48A3E]" />
                <span className={routeModeOpen ? 'hidden lg:inline' : 'hidden sm:inline'}>
                  Free-Drive GPS
                </span>
                <span className={routeModeOpen ? 'lg:hidden' : 'sm:hidden'}>GPS</span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleRouteMode}
              aria-pressed={routeModeOpen}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-semibold shadow-sm backdrop-blur-md transition-all cursor-pointer whitespace-nowrap ${
                routeModeOpen
                  ? 'bg-[#0F2342] text-white border-[#0F2342] hover:bg-[#162D4F]'
                  : 'bg-white/95 text-[#0F2342] border-[#E2E8F0] hover:border-[#B48A3E]'
              }`}
            >
              <Route
                className={`w-3.5 h-3.5 ${
                  routeModeOpen ? 'text-[#B48A3E]' : 'text-[#107548]'
                }`}
              />
              <span>{routeModeOpen ? 'Smooth Route On' : 'Smooth Route'}</span>
            </button>
          </div>

          {routeModeOpen && (
            <div
              role="group"
              aria-label="Map basemap style"
              className="pointer-events-auto hidden sm:flex bg-white/95 backdrop-blur-md rounded-full border border-[#E2E8F0] px-1 py-1 shadow-sm items-center gap-0.5 text-[11px]"
            >
              <span className="pl-2 pr-1 text-[#B48A3E] flex items-center" aria-hidden="true">
                <Layers className="w-3.5 h-3.5" />
              </span>
              {BASEMAPS.map((layer) => {
                const isActive = basemap === layer.id;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => setBasemap(layer.id)}
                    aria-pressed={isActive}
                    className={`relative px-2 py-0.5 rounded-full font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'text-white'
                        : 'text-[#64748B] hover:text-[#0F2342] hover:bg-slate-100/70'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="map-basemap-route-pill"
                        transition={tabIndicatorTransition}
                        className="absolute inset-0 rounded-full bg-[#0F2342] shadow-2xs"
                      />
                    )}
                    <span className="relative z-10">{layer.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Bottom Floating Legend & Zoom Hint Pill */}
      <div
        className={`absolute bottom-7 z-20 pointer-events-none transition-all duration-300 ${
          hasSelection
            ? 'left-1/2 -translate-x-1/2 sm:left-[calc((100%-480px)/2)] max-w-[calc(100%-5rem)] sm:max-w-[calc(100%-544px)]'
            : 'right-4 max-w-[calc(100%-5rem)]'
        }`}
      >
        <div className="pointer-events-auto bg-white/95 backdrop-blur-md rounded-2xl sm:rounded-full border border-[#E2E8F0] shadow-sm px-3.5 py-1.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px]">
          {hasRouteOverlay ? (
            <>
              <span className="inline-flex items-center gap-1.5 font-medium text-[#1E293B] whitespace-nowrap">
                <span className="w-4 h-1 rounded-full bg-[#107548]" />
                Smoothest
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-[#1E293B] whitespace-nowrap">
                <span className="w-4 h-1 rounded-full bg-[#0F2342]" />
                Fastest
              </span>
              {!routeSame && (
                <span className="inline-flex items-center gap-1.5 font-medium text-[#64748B] whitespace-nowrap">
                  <span className="w-4 border-t-2 border-dashed border-[#475569]" />
                  Alternate
                </span>
              )}
              <span className="hidden sm:inline-block w-px h-3.5 bg-[#E2E8F0]" aria-hidden="true" />
              <span className="font-mono text-[10px] text-[#64748B] tabular-nums whitespace-nowrap">
                {routeHazards.length} active hazard{routeHazards.length === 1 ? '' : 's'} on selected path
              </span>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#1E293B] whitespace-nowrap">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#107548] border border-white shadow-2xs" />
                  Healthy
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-[#1E293B] whitespace-nowrap">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#C27803] border border-white shadow-2xs" />
                  Moderate
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-[#1E293B] whitespace-nowrap">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#B91C1C] border border-white shadow-2xs" />
                  Critical
                </span>
              </div>

              <span className="hidden sm:inline-block w-px h-3.5 bg-[#E2E8F0]" aria-hidden="true" />

              <span className="font-mono text-[10px] text-[#64748B] tabular-nums whitespace-nowrap">
                {roundedZoom >= 15
                  ? `Showing ${visiblePinsInViewCount} defect ${
                      visiblePinsInViewCount === 1 ? 'pin' : 'pins'
                    } in view`
                  : roundedZoom === 14 && hasSelection
                  ? `Showing ${visiblePinsInViewCount} corridor ${
                      visiblePinsInViewCount === 1 ? 'pin' : 'pins'
                    } · 15+ for all`
                  : 'Zoom in (15+) for exact defect pins'}
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
