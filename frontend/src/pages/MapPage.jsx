import React, { useState, useCallback, useRef, useMemo, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { useRoadWatch } from '../context/RoadWatchContext';
import MapView from '../components/MapView';
import RoutePlannerPanel from '../components/RoutePlannerPanel';
import DriveModeHUD from '../components/DriveModeHUD';
import RoadDetailDrawer from '../components/RoadDetailDrawer';
import EvidenceModal from '../components/EvidenceModal';
import Breadcrumbs from '../components/Breadcrumbs';
import useVoiceAlerts from '../hooks/useVoiceAlerts';
import { isActiveStatus } from '../utils/navigation';
import {
  bearingDegrees,
  buildPolylineMetrics,
  haversineMeters,
  projectPointOntoPolyline,
  samplePolylineAtDistance,
} from '../utils/driveGeometry';

const ALERT_DISTANCE_M = 120;
const BASE_SIM_SPEED_MPS = 18; // ~65 km/h at 1x, ~130 km/h at 2x (great for viva demos)
const NEARBY_RADIUS_M = 250;
const NEARBY_POLL_MIN_MOVE_M = 15;
const NEARBY_POLL_INTERVAL_MS = 4000;

function pickPrimaryWarning(hazards) {
  if (!hazards || hazards.length === 0) return null;
  const critical = hazards.filter(
    (h) =>
      String(h.severity || '').toLowerCase() === 'critical' ||
      String(h.defect_type || '').toLowerCase().includes('cave')
  );
  const pool = critical.length > 0 ? critical : hazards;
  return pool.reduce((best, cur) => (cur.remainingM < best.remainingM ? cur : best));
}

export default function MapPage() {
  const [searchParams] = useSearchParams();
  const modeParamAppliedRef = useRef(false);

  const {
    currentRegion,
    setCurrentRegion,
    roads,
    complaints,
    loading,
    selectedRoad,
    setSelectedRoad,
    selectedComplaint,
    setSelectedComplaint,
    refreshData,
  } = useRoadWatch();

  const {
    speakAlert,
    isMuted,
    toggleMute,
    isSupported: voiceSupported,
    resetAnnounced,
    unlockAudio,
    cancelSpeech,
  } = useVoiceAlerts();

  // Smooth Route mode state
  const [routeModeOpen, setRouteModeOpen] = useState(false);
  const [routePanelCollapsed, setRoutePanelCollapsed] = useState(false);
  const [startPoint, setStartPoint] = useState(null);
  const [endPoint, setEndPoint] = useState(null);
  const [pickingMode, setPickingMode] = useState(null); // 'start' | 'end' | null
  const [vehicleMode, setVehicleMode] = useState('two_wheeler'); // 'two_wheeler' | 'car'
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState(null);
  const [routeResult, setRouteResult] = useState(null);
  const [activeRouteKey, setActiveRouteKey] = useState('smoothest'); // 'smoothest' | 'fastest'
  const [focusHazardTarget, setFocusHazardTarget] = useState(null);
  const routeRegionOverrideRef = useRef(null);

  // Live Drive-Mode state
  const [driveActive, setDriveActive] = useState(false);
  const [driveSource, setDriveSource] = useState('simulate'); // 'simulate' | 'gps'
  const [driveFreeMode, setDriveFreeMode] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState(2);
  const [coveredM, setCoveredM] = useState(0);
  const [vehicleState, setVehicleState] = useState(null); // { lat, lng, heading }
  const [autoFollow, setAutoFollow] = useState(true);
  const [gpsStatus, setGpsStatus] = useState('idle'); // 'idle' | 'locating' | 'active' | 'denied' | 'unavailable' | 'error'
  const [gpsError, setGpsError] = useState(null);
  const [nearbyHazards, setNearbyHazards] = useState([]);
  const [activeWarning, setActiveWarning] = useState(null);
  const [nextHazard, setNextHazard] = useState(null);

  const rafRef = useRef(null);
  const lastFrameTsRef = useRef(null);
  const lastUiCommitTsRef = useRef(0);
  const coveredRef = useRef(0);
  const lastGpsPosRef = useRef(null);
  const lastPollRef = useRef({ ts: 0, lat: null, lng: null });

  const activeTicketIds = useMemo(() => {
    const set = new Set();
    (complaints || []).forEach((c) => {
      if (isActiveStatus(c.status) && c.tracking_id) {
        set.add(String(c.tracking_id));
      }
    });
    return set;
  }, [complaints]);

  // Immediately drop repaired/resolved tickets from active route & Free-Drive hazard lists
  const liveRouteResult = useMemo(() => {
    if (!routeResult) return null;
    const filterHazards = (r) => {
      if (!r) return r;
      const filtered = (r.hazards_along_route || []).filter((h) =>
        activeTicketIds.has(String(h.ticket_id))
      );
      return {
        ...r,
        hazards_along_route: filtered,
        hazard_summary: {
          ...(r.hazard_summary || {}),
          total: filtered.length,
          critical: filtered.filter((h) => h.severity === 'Critical').length,
          high: filtered.filter((h) => h.severity === 'High').length,
          medium: filtered.filter((h) => h.severity === 'Medium').length,
          low: filtered.filter((h) => h.severity === 'Low').length,
        },
      };
    };
    return {
      ...routeResult,
      fastest_route: filterHazards(routeResult.fastest_route),
      smoothest_route: filterHazards(routeResult.smoothest_route),
    };
  }, [routeResult, activeTicketIds]);

  const activeRoute = useMemo(() => {
    if (!liveRouteResult) return null;
    return activeRouteKey === 'fastest'
      ? liveRouteResult.fastest_route
      : liveRouteResult.smoothest_route;
  }, [liveRouteResult, activeRouteKey]);

  const routeMetrics = useMemo(
    () => buildPolylineMetrics(activeRoute?.geometry),
    [activeRoute]
  );

  const activeRouteLabel = useMemo(() => {
    if (startPoint?.label && endPoint?.label) {
      return `${startPoint.label} → ${endPoint.label}`;
    }
    return activeRouteKey === 'fastest' ? 'Fastest Route' : 'Smoothest Route';
  }, [startPoint, endPoint, activeRouteKey]);

  const stopRaf = useCallback(() => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    lastFrameTsRef.current = null;
  }, []);

  // Evaluate upcoming hazards along active route and trigger Web Speech within 120m
  const evaluateRouteHazards = useCallback(
    (distanceM) => {
      const list = activeRoute?.hazards_along_route || [];
      if (list.length === 0) {
        setActiveWarning(null);
        setNextHazard(null);
        return;
      }

      const ahead = list
        .map((h) => ({ ...h, remainingM: Number(h.distance_from_start_m) - distanceM }))
        .filter((h) => h.remainingM > 0)
        .sort((a, b) => a.remainingM - b.remainingM);

      const inZone = ahead.filter((h) => h.remainingM <= ALERT_DISTANCE_M);
      const chosenWarning = pickPrimaryWarning(inZone);

      if (chosenWarning) {
        setActiveWarning(chosenWarning);
        setNextHazard(null);
        speakAlert({
          ticketId: chosenWarning.ticket_id,
          severity: chosenWarning.severity,
          defectType: chosenWarning.defect_type,
          roadName: chosenWarning.road_name,
          distanceM: chosenWarning.remainingM,
        });
      } else {
        setActiveWarning(null);
        setNextHazard(ahead[0] || null);
      }
    },
    [activeRoute, speakAlert]
  );

  // Evaluate Free-Drive nearby hazards from GET /api/hazards/nearby
  const evaluateNearbyHazards = useCallback(
    (hazardsList) => {
      if (!hazardsList || hazardsList.length === 0) {
        setActiveWarning(null);
        setNextHazard(null);
        return;
      }

      const withRemaining = hazardsList
        .map((h) => ({ ...h, remainingM: Number(h.distance_m) }))
        .filter((h) => Number.isFinite(h.remainingM) && h.remainingM >= 0)
        .sort((a, b) => a.remainingM - b.remainingM);

      const inZone = withRemaining.filter((h) => h.remainingM <= ALERT_DISTANCE_M);
      const chosenWarning = pickPrimaryWarning(inZone);

      if (chosenWarning) {
        setActiveWarning(chosenWarning);
        setNextHazard(null);
        speakAlert({
          ticketId: chosenWarning.ticket_id,
          severity: chosenWarning.severity,
          defectType: chosenWarning.defect_type,
          roadName: chosenWarning.road_name,
          distanceM: chosenWarning.remainingM,
        });
      } else {
        setActiveWarning(null);
        setNextHazard(withRemaining[0] || null);
      }
    },
    [speakAlert]
  );

  const pollNearbyHazards = useCallback(
    async (lat, lng, force = false) => {
      const now = Date.now();
      const last = lastPollRef.current;
      const movedM =
        last.lat != null && last.lng != null
          ? haversineMeters(last.lat, last.lng, lat, lng)
          : Infinity;

      if (!force && movedM < NEARBY_POLL_MIN_MOVE_M && now - last.ts < NEARBY_POLL_INTERVAL_MS) {
        return;
      }

      lastPollRef.current = { ts: now, lat, lng };
      try {
        const res = await axios.get('/api/hazards/nearby', {
          params: { lat, lng, radius_m: NEARBY_RADIUS_M },
        });
        const list = Array.isArray(res.data) ? res.data : [];
        setNearbyHazards(list);
        evaluateNearbyHazards(list);
      } catch {
        // Keep last known nearby hazards calmly if network hiccups
      }
    },
    [evaluateNearbyHazards]
  );

  // Re-poll Free-Drive nearby hazards if complaints mutate while driving
  useEffect(() => {
    if (!driveActive || !driveFreeMode) return;
    setNearbyHazards((prev) => {
      const next = prev.filter((h) => activeTicketIds.has(String(h.ticket_id)));
      evaluateNearbyHazards(next);
      return next;
    });
    const last = lastPollRef.current;
    if (last.lat != null && last.lng != null) {
      pollNearbyHazards(last.lat, last.lng, true);
    }
  }, [activeTicketIds]);

  // Smooth requestAnimationFrame simulation loop
  useEffect(() => {
    if (!driveActive || driveSource !== 'simulate' || !isPlaying || driveFreeMode) {
      stopRaf();
      return undefined;
    }

    if (!routeMetrics.totalM || routeMetrics.points.length < 2) {
      stopRaf();
      return undefined;
    }

    const step = (ts) => {
      if (lastFrameTsRef.current == null) {
        lastFrameTsRef.current = ts;
      }
      const dtSec = Math.min(0.1, Math.max(0, (ts - lastFrameTsRef.current) / 1000));
      lastFrameTsRef.current = ts;

      const deltaM = BASE_SIM_SPEED_MPS * speedMultiplier * dtSec;
      const nextCovered = Math.min(routeMetrics.totalM, coveredRef.current + deltaM);
      coveredRef.current = nextCovered;

      const reachedEnd = nextCovered >= routeMetrics.totalM;
      const shouldCommitUi = reachedEnd || ts - lastUiCommitTsRef.current >= 45;

      if (shouldCommitUi) {
        lastUiCommitTsRef.current = ts;
        const sample = samplePolylineAtDistance(routeMetrics, nextCovered);
        if (sample) {
          setVehicleState({
            lat: sample.lat,
            lng: sample.lng,
            heading: sample.heading,
          });
        }
        setCoveredM(nextCovered);
        if (!reachedEnd) {
          evaluateRouteHazards(nextCovered);
        }
      }

      if (reachedEnd) {
        setIsPlaying(false);
        setIsComplete(true);
        setActiveWarning(null);
        setNextHazard(null);
        rafRef.current = null;
        lastFrameTsRef.current = null;
        return;
      }

      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
    return stopRaf;
  }, [
    driveActive,
    driveSource,
    isPlaying,
    driveFreeMode,
    speedMultiplier,
    routeMetrics,
    evaluateRouteHazards,
    stopRaf,
  ]);

  // Live GPS watchPosition loop (works in both Route Drive & Free-Drive modes)
  useEffect(() => {
    if (!driveActive || driveSource !== 'gps') {
      return undefined;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('unavailable');
      setGpsError(
        'Geolocation is not supported in this browser. Switch to Simulate Drive to preview voice alerts.'
      );
      return undefined;
    }

    setGpsStatus('locating');
    setGpsError(null);
    lastGpsPosRef.current = null;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const prev = lastGpsPosRef.current;

        let heading =
          typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
            ? pos.coords.heading
            : prev
            ? prev.heading
            : 0;

        if (prev && haversineMeters(prev.lat, prev.lng, lat, lng) >= 2.5) {
          heading = bearingDegrees(prev.lat, prev.lng, lat, lng);
        }

        lastGpsPosRef.current = { lat, lng, heading };
        setVehicleState({ lat, lng, heading });
        setGpsStatus('active');
        setGpsError(null);

        if (driveFreeMode || !routeMetrics.totalM) {
          pollNearbyHazards(lat, lng, false);
        } else {
          const proj = projectPointOntoPolyline(lat, lng, routeMetrics);
          coveredRef.current = proj.distanceFromStartM;
          setCoveredM(proj.distanceFromStartM);
          evaluateRouteHazards(proj.distanceFromStartM);
        }
      },
      (err) => {
        if (err.code === 1) {
          setGpsStatus('denied');
          setGpsError(
            'Location permission was denied. Enable GPS access or switch to Simulate Drive.'
          );
        } else if (err.code === 2) {
          setGpsStatus('unavailable');
          setGpsError(
            'GPS signal unavailable on this device. Switch to Simulate Drive for a smooth preview.'
          );
        } else {
          setGpsStatus('error');
          setGpsError(
            'Timed out waiting for a GPS fix. Move to open sky or switch to Simulate Drive.'
          );
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 2000,
        timeout: 10000,
      }
    );

    return () => {
      try {
        navigator.geolocation.clearWatch(watchId);
      } catch {
        // noop
      }
    };
  }, [
    driveActive,
    driveSource,
    driveFreeMode,
    routeMetrics,
    pollNearbyHazards,
    evaluateRouteHazards,
  ]);

  // Clean up speech & simulation timers on unmount
  useEffect(() => {
    return () => {
      stopRaf();
      cancelSpeech();
    };
  }, [stopRaf, cancelSpeech]);

  const handleExitDriveMode = useCallback(() => {
    stopRaf();
    cancelSpeech();
    resetAnnounced();
    setDriveActive(false);
    setDriveFreeMode(false);
    setIsPlaying(false);
    setIsComplete(false);
    setVehicleState(null);
    setActiveWarning(null);
    setNextHazard(null);
    setNearbyHazards([]);
    setGpsStatus('idle');
    setGpsError(null);
    coveredRef.current = 0;
    setCoveredM(0);
    lastPollRef.current = { ts: 0, lat: null, lng: null };
  }, [stopRaf, cancelSpeech, resetAnnounced]);

  const handleStartRouteDrive = useCallback(() => {
    if (!activeRoute || !routeMetrics.totalM) return;
    unlockAudio('Drive mode active.');
    setSelectedRoad(null);
    setPickingMode(null);
    cancelSpeech();
    resetAnnounced();

    const startSample = samplePolylineAtDistance(routeMetrics, 0);
    coveredRef.current = 0;
    setCoveredM(0);
    setIsComplete(false);
    setActiveWarning(null);
    setNextHazard(null);
    setNearbyHazards([]);
    setGpsError(null);
    setGpsStatus('idle');
    setVehicleState(
      startSample
        ? { lat: startSample.lat, lng: startSample.lng, heading: startSample.heading }
        : null
    );
    setDriveFreeMode(false);
    setDriveSource('simulate');
    setAutoFollow(true);
    setDriveActive(true);
    setIsPlaying(true);
    evaluateRouteHazards(0);
  }, [
    activeRoute,
    routeMetrics,
    unlockAudio,
    setSelectedRoad,
    cancelSpeech,
    resetAnnounced,
    evaluateRouteHazards,
  ]);

  const handleStartFreeDrive = useCallback(() => {
    unlockAudio('Free-drive GPS alerts active.');
    setSelectedRoad(null);
    setPickingMode(null);
    stopRaf();
    cancelSpeech();
    resetAnnounced();

    coveredRef.current = 0;
    setCoveredM(0);
    setIsPlaying(false);
    setIsComplete(false);
    setActiveWarning(null);
    setNextHazard(null);
    setNearbyHazards([]);
    setVehicleState(null);
    setGpsError(null);
    setGpsStatus('locating');
    lastPollRef.current = { ts: 0, lat: null, lng: null };

    setDriveFreeMode(true);
    setDriveSource('gps');
    setAutoFollow(true);
    setDriveActive(true);
  }, [unlockAudio, setSelectedRoad, stopRaf, cancelSpeech, resetAnnounced]);

  const handleRestartDrive = useCallback(() => {
    if (!routeMetrics.totalM) return;
    cancelSpeech();
    resetAnnounced();
    const startSample = samplePolylineAtDistance(routeMetrics, 0);
    coveredRef.current = 0;
    setCoveredM(0);
    setIsComplete(false);
    setActiveWarning(null);
    setNextHazard(null);
    setVehicleState(
      startSample
        ? { lat: startSample.lat, lng: startSample.lng, heading: startSample.heading }
        : null
    );
    setAutoFollow(true);
    setDriveSource('simulate');
    setIsPlaying(true);
    evaluateRouteHazards(0);
  }, [routeMetrics, cancelSpeech, resetAnnounced, evaluateRouteHazards]);

  const handleSwitchDriveSource = useCallback(
    (nextSource) => {
      if (nextSource === 'simulate' && !routeMetrics.totalM) return;
      cancelSpeech();
      resetAnnounced();
      setGpsError(null);
      setActiveWarning(null);
      setNextHazard(null);

      if (nextSource === 'simulate') {
        const sample = samplePolylineAtDistance(routeMetrics, coveredRef.current);
        if (sample) {
          setVehicleState({
            lat: sample.lat,
            lng: sample.lng,
            heading: sample.heading,
          });
        }
        setDriveFreeMode(false);
        setDriveSource('simulate');
        setIsPlaying(true);
        setIsComplete(coveredRef.current >= routeMetrics.totalM);
        evaluateRouteHazards(coveredRef.current);
      } else {
        stopRaf();
        setIsPlaying(false);
        setDriveSource('gps');
        setGpsStatus('locating');
        lastPollRef.current = { ts: 0, lat: null, lng: null };
      }
    },
    [routeMetrics, cancelSpeech, resetAnnounced, evaluateRouteHazards, stopRaf]
  );

  const handleOpenRoutePlannerFromDrive = useCallback(() => {
    handleExitDriveMode();
    setRouteModeOpen(true);
    setRoutePanelCollapsed(false);
  }, [handleExitDriveMode]);

  // Honor ?mode=route and ?mode=drive launch links from Portal Home
  useEffect(() => {
    if (modeParamAppliedRef.current) return;
    const mode = (searchParams.get('mode') || '').toLowerCase();
    if (mode === 'route') {
      modeParamAppliedRef.current = true;
      setSelectedRoad(null);
      setRouteModeOpen(true);
      setRoutePanelCollapsed(false);
    } else if (mode === 'drive') {
      modeParamAppliedRef.current = true;
      handleStartFreeDrive();
    }
  }, [searchParams, setSelectedRoad, handleStartFreeDrive]);

  const handleSelectActiveRouteKey = useCallback(
    (nextKey) => {
      setActiveRouteKey(nextKey);
      cancelSpeech();
      resetAnnounced();
      setActiveWarning(null);
      setNextHazard(null);
    },
    [cancelSpeech, resetAnnounced]
  );

  const fetchSmoothRoutes = useCallback(
    async ({ start, end, mode, regionKey }) => {
      if (!start || !end) return;
      setRouteLoading(true);
      setRouteError(null);
      try {
        const effectiveRegion =
          regionKey || (currentRegion === 'BLR' ? 'bengaluru' : 'kothri_kalan');
        const res = await axios.post('/api/routes/smooth', {
          start_lat: start.lat,
          start_lng: start.lng,
          end_lat: end.lat,
          end_lng: end.lng,
          vehicle_mode: mode,
          region: effectiveRegion,
        });
        setRouteResult(res.data);
        setActiveRouteKey('smoothest');
        cancelSpeech();
        resetAnnounced();
      } catch (err) {
        const msg =
          err?.response?.data?.detail ||
          'Could not calculate smooth routes right now. Please verify the backend is running and try again.';
        setRouteError(msg);
      } finally {
        setRouteLoading(false);
      }
    },
    [currentRegion, cancelSpeech, resetAnnounced]
  );

  const handleToggleRouteMode = useCallback(() => {
    setRouteModeOpen((prev) => {
      const next = !prev;
      if (next) {
        setSelectedRoad(null);
        setRoutePanelCollapsed(false);
      } else {
        setPickingMode(null);
      }
      return next;
    });
  }, [setSelectedRoad]);

  const handleSelectRoad = useCallback(
    (road) => {
      if (routeModeOpen && !routePanelCollapsed) {
        setRoutePanelCollapsed(true);
      }
      setSelectedRoad(road);
    },
    [routeModeOpen, routePanelCollapsed, setSelectedRoad]
  );

  const handlePickCoordinates = useCallback(
    (coords) => {
      if (!pickingMode) return;
      const point = {
        lat: coords.lat,
        lng: coords.lng,
        label: `Pinned (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`,
      };
      if (pickingMode === 'start') {
        setStartPoint(point);
        routeRegionOverrideRef.current = null;
      } else {
        setEndPoint(point);
        routeRegionOverrideRef.current = null;
      }
      setPickingMode(null);
    },
    [pickingMode]
  );

  const handleApplyPreset = useCallback(
    (preset) => {
      setSelectedRoad(null);
      setPickingMode(null);
      setStartPoint(preset.start);
      setEndPoint(preset.end);
      setRouteError(null);
      routeRegionOverrideRef.current = preset.regionKey;
      if (preset.region !== currentRegion) {
        setCurrentRegion(preset.region);
      }
      fetchSmoothRoutes({
        start: preset.start,
        end: preset.end,
        mode: vehicleMode,
        regionKey: preset.regionKey,
      });
    },
    [currentRegion, setCurrentRegion, setSelectedRoad, vehicleMode, fetchSmoothRoutes]
  );

  const handleChangeVehicleMode = useCallback(
    (nextMode) => {
      setVehicleMode(nextMode);
      if (startPoint && endPoint && routeResult) {
        fetchSmoothRoutes({
          start: startPoint,
          end: endPoint,
          mode: nextMode,
          regionKey: routeRegionOverrideRef.current,
        });
      }
    },
    [startPoint, endPoint, routeResult, fetchSmoothRoutes]
  );

  const handleComputeRoute = useCallback(() => {
    if (!startPoint || !endPoint) return;
    fetchSmoothRoutes({
      start: startPoint,
      end: endPoint,
      mode: vehicleMode,
      regionKey: routeRegionOverrideRef.current,
    });
  }, [startPoint, endPoint, vehicleMode, fetchSmoothRoutes]);

  const handleClearRoute = useCallback(() => {
    if (driveActive) {
      handleExitDriveMode();
    }
    setStartPoint(null);
    setEndPoint(null);
    setPickingMode(null);
    setRouteResult(null);
    setRouteError(null);
    setActiveRouteKey('smoothest');
    setFocusHazardTarget(null);
    routeRegionOverrideRef.current = null;
  }, [driveActive, handleExitDriveMode]);

  const handleFocusHazard = useCallback((hazard) => {
    setFocusHazardTarget({
      lat: hazard.lat,
      lng: hazard.lng,
      ts: Date.now(),
    });
  }, []);

  return (
    <div className="relative w-full h-[calc(100dvh-var(--rw-chrome-h,7rem))] flex flex-col bg-[#FAF9F6]">
      <div className="bg-[#FAF9F6] border-b border-[#E2E8F0] px-4 sm:px-6 lg:px-8 py-2 shrink-0">
        <div className="max-w-[1440px] mx-auto">
          <Breadcrumbs
            items={[
              { label: 'Portal', to: '/' },
              { label: 'GIS Map' },
            ]}
          />
        </div>
      </div>

      {/* 100% Unobstructed Clean Map Canvas with Free OpenStreetMap */}
      <div className="flex-1 relative overflow-hidden min-h-0">
        <MapView
          region={currentRegion}
          roads={roads}
          complaints={complaints}
          selectedRoad={selectedRoad}
          onSelectRoad={handleSelectRoad}
          onSelectComplaint={(c) => setSelectedComplaint(c)}
          onPickCoordinates={handlePickCoordinates}
          routeModeOpen={routeModeOpen}
          routePanelCollapsed={routePanelCollapsed}
          onToggleRouteMode={handleToggleRouteMode}
          routeResult={liveRouteResult}
          activeRouteKey={activeRouteKey}
          onSelectActiveRoute={handleSelectActiveRouteKey}
          startPoint={startPoint}
          endPoint={endPoint}
          pickingMode={pickingMode}
          focusHazardTarget={focusHazardTarget}
          skipRegionRecenter={Boolean(
            driveActive || routeResult || routeLoading || startPoint || endPoint || selectedRoad
          )}
          driveModeActive={driveActive}
          driveIsFreeDrive={driveFreeMode}
          vehicleState={vehicleState}
          autoFollow={autoFollow}
          activeWarningTicketId={activeWarning?.ticket_id || null}
          nearbyHazards={nearbyHazards}
          onStartFreeDrive={handleStartFreeDrive}
        />

        {/* Live Drive-Mode HUD Banner (docked cleanly inside map canvas below Header z-50) */}
        <DriveModeHUD
          open={driveActive}
          driveMode={driveSource}
            hasActiveRoute={Boolean(activeRoute && routeMetrics.totalM > 0)}
            isFreeDrive={driveFreeMode}
            routeLabel={activeRouteLabel}
            isPlaying={isPlaying}
            isComplete={isComplete}
            speedMultiplier={speedMultiplier}
            coveredM={coveredM}
            totalM={routeMetrics.totalM}
            activeWarning={activeWarning}
            nextHazard={nextHazard}
            nearbyCount={nearbyHazards.length}
            isMuted={isMuted}
            voiceSupported={voiceSupported}
            autoFollow={autoFollow}
            gpsStatus={gpsStatus}
            gpsError={gpsError}
            onTogglePlay={() => {
              unlockAudio();
              setIsPlaying((p) => !p);
            }}
            onRestart={handleRestartDrive}
            onChangeSpeed={setSpeedMultiplier}
            onSwitchDriveMode={handleSwitchDriveSource}
            onToggleMute={toggleMute}
            onToggleAutoFollow={() => setAutoFollow((f) => !f)}
            onExit={handleExitDriveMode}
            onOpenRoutePlanner={handleOpenRoutePlannerFromDrive}
          />

        {/* Collapsible Smooth Route Planner Docked Below Navbar (hidden while driving) */}
        <RoutePlannerPanel
          open={routeModeOpen && !driveActive}
          isCollapsed={routePanelCollapsed}
            onToggleCollapse={() => setRoutePanelCollapsed((p) => !p)}
            onClose={() => {
              setRouteModeOpen(false);
              setPickingMode(null);
            }}
            roads={roads}
            startPoint={startPoint}
            endPoint={endPoint}
            onChangeStart={(pt) => {
              setStartPoint(pt);
              routeRegionOverrideRef.current = null;
            }}
            onChangeEnd={(pt) => {
              setEndPoint(pt);
              routeRegionOverrideRef.current = null;
            }}
            pickingMode={pickingMode}
            onSetPickingMode={setPickingMode}
            vehicleMode={vehicleMode}
            onChangeVehicleMode={handleChangeVehicleMode}
            onApplyPreset={handleApplyPreset}
            onComputeRoute={handleComputeRoute}
            onClearRoute={handleClearRoute}
            loading={routeLoading}
            error={routeError}
            routeResult={liveRouteResult}
            activeRouteKey={activeRouteKey}
            onSelectActiveRoute={handleSelectActiveRouteKey}
            onFocusHazard={handleFocusHazard}
            onStartDriveMode={handleStartRouteDrive}
          />

        {/* Loading GIS Telemetry Indicator (positioned cleanly away from top-right toggle) */}
        {loading && (
          <div className="absolute bottom-20 right-4 z-20 pointer-events-none bg-white/95 backdrop-blur-md px-3.5 py-1.5 rounded-full border border-[#E2E8F0] shadow-sm flex items-center gap-2 text-xs font-mono text-[#0F2342] animate-fade-in">
            <div className="w-2.5 h-2.5 rounded-full border-2 border-[#0F2342] border-t-transparent animate-spin" />
            <span>Syncing GIS Corridors...</span>
          </div>
        )}
      </div>

      {/* Progressive Disclosure: Docked Flush Below Top Navbar (covers right side of breadcrumb bar when open) */}
      <RoadDetailDrawer
        road={selectedRoad}
        onClose={() => setSelectedRoad(null)}
        onSelectComplaint={(c) => setSelectedComplaint(c)}
      />

      {/* Progressive Disclosure: Evidence Modal */}
      <EvidenceModal
        complaint={selectedComplaint}
        onClose={() => setSelectedComplaint(null)}
        onStatusUpdated={refreshData}
      />
    </div>
  );
}
