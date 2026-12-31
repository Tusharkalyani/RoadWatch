import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Bike,
  Car,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Loader2,
  MapPin,
  Navigation,
  RotateCcw,
  Route,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { SEVERITY_BADGES, casePath } from '../utils/navigation';
import { panelSlideVariants, popoverVariants, tabIndicatorTransition } from '../utils/motion';

export const ROUTE_PRESETS = [
  {
    id: 'blr-nice-kanakapura',
    label: 'BLR · NICE Rd → Kanakapura',
    region: 'BLR',
    regionKey: 'bengaluru',
    badge: 'Critical Avoid',
    start: { lat: 12.8525, lng: 77.5955, label: 'NICE Rd (Bannerghatta Side)' },
    end: { lat: 12.861, lng: 77.528, label: 'Kanakapura Jct (NICE)' },
  },
  {
    id: 'blr-ragigudda-silkboard',
    label: 'BLR · Ragigudda → Silk Board',
    region: 'BLR',
    regionKey: 'bengaluru',
    badge: 'Urban Detour',
    start: { lat: 12.9171478, lng: 77.5878944, label: 'Ragigudda Flyover West' },
    end: { lat: 12.918769, lng: 77.6214199, label: 'Silk Board Flyover East' },
  },
  {
    id: 'mp-nh46-campus',
    label: 'MP · NH-46 → Kothri Town',
    region: 'MP',
    regionKey: 'kothri_kalan',
    badge: 'NH-46 Audit',
    start: { lat: 23.0805, lng: 76.848, label: 'NH-46 Kothri Toll Approach' },
    end: { lat: 23.0735, lng: 76.857, label: 'Kothri Kalan Town Link' },
  },
];

function formatDistanceFromStart(meters) {
  if (typeof meters !== 'number' || Number.isNaN(meters)) return '—';
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}

function SearchableRoadSelect({
  markerLetter,
  markerRingClass,
  placeholder,
  roads,
  value,
  isPicking,
  onTogglePick,
  onSelectPoint,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const filteredRoads = useMemo(() => {
    const valid = (roads || []).filter(
      (r) => Array.isArray(r.coordinates) && r.coordinates.length >= 2
    );
    const q = query.trim().toLowerCase();
    if (!q) return valid.slice(0, 30);
    return valid
      .filter((r) => {
        const hay = `${r.name || ''} ${r.road_ref || ''} ${r.road_type || ''} ${
          r.bbmp_division || ''
        }`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 30);
  }, [roads, query]);

  const handleChooseRoad = (road) => {
    const coords = road.coordinates;
    const pt = markerLetter === 'A' ? coords[0] : coords[coords.length - 1];
    onSelectPoint({
      lat: Number(pt[0]),
      lng: Number(pt[1]),
      label: road.name,
      roadId: road.id,
    });
    setQuery('');
    setOpen(false);
  };

  return (
    <div ref={wrapperRef} className="relative">
      <div className="flex items-center gap-1.5">
        <span
          className={`w-6 h-6 rounded-full bg-[#0F2342] text-white text-[11px] font-mono font-bold flex items-center justify-center shrink-0 border-2 ${markerRingClass}`}
        >
          {markerLetter}
        </span>

        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#FAF9F6] hover:bg-slate-100 border border-[#CBD5E1] text-left transition-colors cursor-pointer"
        >
          <span
            className={`text-xs truncate ${
              value ? 'text-[#0F2342] font-medium' : 'text-[#94A3B8]'
            }`}
            title={value?.label || ''}
          >
            {value ? value.label : placeholder}
          </span>
          <Search className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
        </button>

        <button
          type="button"
          onClick={onTogglePick}
          title={`Click map to set ${markerLetter === 'A' ? 'Origin' : 'Destination'}`}
          className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
            isPicking
              ? 'bg-[#B48A3E] text-white border-[#B48A3E] shadow-xs'
              : 'bg-white text-[#0F2342] border-[#CBD5E1] hover:border-[#B48A3E] hover:text-[#B48A3E]'
          }`}
        >
          <Crosshair className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{isPicking ? 'Picking…' : 'Pin'}</span>
        </button>
      </div>

      {value && (
        <div className="pl-8 pt-0.5 text-[10px] font-mono text-[#64748B] tabular-nums">
          {value.lat.toFixed(4)}, {value.lng.toFixed(4)}
        </div>
      )}

      <AnimatePresence>
        {open && (
          <motion.div
            key="road-select-dropdown"
            variants={popoverVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="absolute left-7 right-0 top-9 z-40 bg-white rounded-lg border border-[#E2E8F0] shadow-lg overflow-hidden origin-top"
          >
            <div className="p-2 border-b border-[#E2E8F0] bg-[#FAF9F6]">
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter mapped roads..."
                className="w-full px-2.5 py-1.5 text-xs rounded border border-[#CBD5E1] bg-white text-[#1E293B] focus:outline-none focus:border-[#B48A3E]"
              />
            </div>
            <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
              {filteredRoads.length === 0 ? (
                <div className="px-3 py-3 text-[11px] text-[#64748B] italic text-center">
                  No matching mapped roads. Try clicking the map with Pin.
                </div>
              ) : (
                filteredRoads.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => handleChooseRoad(r)}
                    className="w-full px-3 py-2 text-left hover:bg-[#FAF9F6] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#0F2342] truncate">
                        {r.name}
                      </div>
                      <div className="text-[10px] text-[#64748B] font-mono">
                        {r.road_type}
                        {r.bbmp_division ? ` · ${r.bbmp_division}` : ''}
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-mono font-bold tabular-nums shrink-0 ${
                        r.road_health_score >= 70
                          ? 'text-[#107548]'
                          : r.road_health_score >= 40
                          ? 'text-[#C27803]'
                          : 'text-[#B91C1C]'
                      }`}
                    >
                      {r.road_health_score}
                    </span>
                  </button>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function RoutePlannerPanel({
  open = true,
  isCollapsed,
  onToggleCollapse,
  onClose,
  roads,
  startPoint,
  endPoint,
  onChangeStart,
  onChangeEnd,
  pickingMode,
  onSetPickingMode,
  vehicleMode,
  onChangeVehicleMode,
  onApplyPreset,
  onComputeRoute,
  onClearRoute,
  loading,
  error,
  routeResult,
  activeRouteKey,
  onSelectActiveRoute,
  onFocusHazard,
  onStartDriveMode,
}) {
  const canCompute = Boolean(startPoint && endPoint);
  const fastest = routeResult?.fastest_route;
  const smoothest = routeResult?.smoothest_route;
  const comparison = routeResult?.comparison;

  const activeRoute =
    activeRouteKey === 'fastest' ? fastest : smoothest;

  const avoidedLabel = useMemo(() => {
    if (!comparison) return null;
    if (comparison.same_route) return 'Optimal — same as fastest';
    const parts = [];
    if (comparison.hazards_avoided > 0) {
      parts.push(
        `Avoids ${comparison.hazards_avoided} hazard${
          comparison.hazards_avoided === 1 ? '' : 's'
        }`
      );
    }
    if (comparison.critical_avoided > 0) {
      parts.push(`${comparison.critical_avoided} critical`);
    }
    if (parts.length > 0) return parts.join(' · ');
    if (comparison.low_rhi_avoided > 0) {
      return `Avoids ${comparison.low_rhi_avoided} rough stretch${
        comparison.low_rhi_avoided === 1 ? '' : 'es'
      }`;
    }
    if (comparison.smoothness_gain > 0) {
      return `+${comparison.smoothness_gain} smoothness`;
    }
    return 'Lower surface risk';
  }, [comparison]);

  return (
    <AnimatePresence mode="wait">
      {open && isCollapsed && (
        <motion.div
          key="route-planner-collapsed"
          variants={panelSlideVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          className="absolute top-4 left-4 z-20 max-w-[calc(100%-11rem)]"
        >
          <button
            type="button"
            onClick={onToggleCollapse}
            className="bg-white/95 backdrop-blur-md border border-[#E2E8F0] shadow-md rounded-full px-3.5 py-2 flex items-center gap-2 text-xs text-[#0F2342] hover:border-[#B48A3E] transition-colors cursor-pointer"
          >
            <Route className="w-3.5 h-3.5 text-[#B48A3E] shrink-0" />
            <span className="font-serif font-bold whitespace-nowrap">Smooth Route</span>
            {routeResult && (
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-50 text-[#107548] border border-emerald-200 tabular-nums whitespace-nowrap">
                {smoothest.smoothness_score}/100
              </span>
            )}
            <ChevronDown className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
          </button>
        </motion.div>
      )}

      {open && !isCollapsed && (
        <motion.section
          key="route-planner-expanded"
          variants={panelSlideVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          aria-label="Smooth Route Planner"
          className="absolute top-4 left-4 z-20 w-[calc(100%-2rem)] sm:w-[362px] max-h-[calc(100%-6.75rem)] bg-white/98 backdrop-blur-md border border-[#E2E8F0] rounded-xl shadow-[0_14px_34px_-10px_rgba(15,35,66,0.22)] flex flex-col overflow-hidden"
        >
      {/* Navy Civic Header */}
      <div className="px-3.5 py-2.5 bg-[#0F2342] text-white border-b border-[#1E3A5F] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-md bg-[#162D4F] border border-[#B48A3E]/40 flex items-center justify-center text-[#B48A3E] shrink-0">
            <Route className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-serif font-bold text-sm leading-tight truncate">
              Smooth Route
            </h2>
            <p className="text-[9px] uppercase tracking-widest text-[#94A3B8] font-mono">
              Lowest-Hazard Navigation
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Minimize panel"
            className="p-1 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close Smooth Route"
            className="p-1 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto drawer-scroll p-3.5 space-y-3 bg-[#FAF9F6]">
        {/* Map Pick Active Banner */}
        {pickingMode && (
          <div className="px-2.5 py-1.5 rounded-lg bg-[#FDF8EE] border border-[#B48A3E]/40 text-[#0F2342] text-[11px] flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-medium">
              <Crosshair className="w-3.5 h-3.5 text-[#B48A3E] shrink-0" />
              Click map to set{' '}
              <strong>{pickingMode === 'start' ? 'Origin (A)' : 'Destination (B)'}</strong>
            </span>
            <button
              type="button"
              onClick={() => onSetPickingMode(null)}
              className="text-[10px] font-mono text-[#64748B] hover:text-[#0F2342] underline cursor-pointer"
            >
              Cancel
            </button>
          </div>
        )}

        {/* Origin & Destination Pickers */}
        <div className="bg-white rounded-lg border border-[#E2E8F0] p-2.5 space-y-2 shadow-2xs">
          <SearchableRoadSelect
            markerLetter="A"
            markerRingClass="border-[#107548]"
            placeholder="Search origin road..."
            roads={roads}
            value={startPoint}
            isPicking={pickingMode === 'start'}
            onTogglePick={() =>
              onSetPickingMode(pickingMode === 'start' ? null : 'start')
            }
            onSelectPoint={onChangeStart}
          />
          <div className="border-t border-slate-100" />
          <SearchableRoadSelect
            markerLetter="B"
            markerRingClass="border-[#B48A3E]"
            placeholder="Search destination road..."
            roads={roads}
            value={endPoint}
            isPicking={pickingMode === 'end'}
            onTogglePick={() =>
              onSetPickingMode(pickingMode === 'end' ? null : 'end')
            }
            onSelectPoint={onChangeEnd}
          />
        </div>

        {/* Vehicle Mode Toggle & Primary Compute Action */}
        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Vehicle mode"
            className="flex items-center p-0.5 rounded-lg bg-white border border-[#CBD5E1] shrink-0"
          >
            {[
              { id: 'two_wheeler', label: 'Two-Wheeler', Icon: Bike },
              { id: 'car', label: 'Car', Icon: Car },
            ].map(({ id, label, Icon }) => {
              const active = vehicleMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeVehicleMode(id)}
                  aria-pressed={active}
                  className={`relative px-2 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'text-white'
                      : 'text-[#64748B] hover:text-[#0F2342]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="route-vehicle-pill"
                      transition={tabIndicatorTransition}
                      className="absolute inset-0 rounded-md bg-[#0F2342] shadow-2xs"
                    />
                  )}
                  <Icon className="relative z-10 w-3.5 h-3.5" />
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onComputeRoute}
            disabled={!canCompute || loading}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-semibold transition-colors shadow-xs cursor-pointer whitespace-nowrap disabled:bg-slate-200 disabled:text-[#64748B] disabled:cursor-not-allowed ${
              routeResult
                ? 'bg-white hover:bg-slate-50 text-[#0F2342] border border-[#CBD5E1]'
                : 'bg-[#0F2342] hover:bg-[#162D4F] text-white'
            }`}
          >
            {loading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#B48A3E]" />
                <span>Scoring…</span>
              </>
            ) : (
              <>
                <Navigation
                  className={`w-3.5 h-3.5 ${canCompute ? 'text-[#B48A3E]' : 'text-[#64748B]'}`}
                />
                <span>{routeResult ? 'Recompute' : 'Compare'}</span>
              </>
            )}
          </button>
        </div>

        {/* 1-Click Demo Presets */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-[#B48A3E]" />
              1-Click Demo Corridors
            </span>
            {(startPoint || endPoint || routeResult) && (
              <button
                type="button"
                onClick={onClearRoute}
                className="text-[10px] font-semibold text-[#64748B] hover:text-[#B91C1C] inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Clear Route</span>
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {ROUTE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyPreset(preset)}
                disabled={loading}
                className="px-2 py-1 rounded-md bg-white hover:bg-[#FDF8EE] border border-[#E2E8F0] hover:border-[#B48A3E]/60 text-[10px] font-medium text-[#0F2342] transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
              >
                <span>{preset.label}</span>
                <span className="text-[9px] font-mono px-1 rounded bg-slate-100 text-[#64748B]">
                  {preset.badge}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Error Banner */}
        {error && (
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Comparison Cards */}
        {routeResult && fastest && smoothest && (
          <div className="space-y-2.5 pt-1 border-t border-[#E2E8F0]">
            <div className="grid grid-cols-2 gap-2">
              {/* Fastest Route Card */}
              <button
                type="button"
                onClick={() => onSelectActiveRoute('fastest')}
                className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer flex flex-col gap-1.5 ${
                  activeRouteKey === 'fastest'
                    ? 'bg-white border-[#0F2342] ring-1 ring-[#0F2342]/20 shadow-sm'
                    : 'bg-white/75 border-[#E2E8F0] hover:border-[#CBD5E1]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F2342]">
                    Fastest
                  </span>
                  <span className="w-2 h-2 rounded-full bg-[#0F2342]" />
                </div>

                <div>
                  <div className="font-mono text-base font-bold text-[#0F2342] tabular-nums leading-tight">
                    {fastest.duration_min} <span className="text-[10px] font-medium">min</span>
                  </div>
                  <div className="font-mono text-[10px] text-[#64748B] tabular-nums">
                    {fastest.distance_km} km
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[10px] font-mono tabular-nums">
                  <span className="text-[#64748B]">Smooth</span>
                  <span
                    className={`font-bold ${
                      fastest.smoothness_score >= 75
                        ? 'text-[#107548]'
                        : fastest.smoothness_score >= 50
                        ? 'text-[#C27803]'
                        : 'text-[#B91C1C]'
                    }`}
                  >
                    {fastest.smoothness_score}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1">
                  <span
                    className={`text-[9px] font-mono px-1.5 py-0.5 rounded border tabular-nums ${
                      fastest.hazard_summary.total > 0
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {fastest.hazard_summary.total} hazard
                    {fastest.hazard_summary.total === 1 ? '' : 's'}
                  </span>
                  {fastest.hazard_summary.critical > 0 && (
                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 tabular-nums">
                      {fastest.hazard_summary.critical} crit
                    </span>
                  )}
                </div>
              </button>

              {/* Smoothest Route Card (Recommended) */}
              <button
                type="button"
                onClick={() => onSelectActiveRoute('smoothest')}
                className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer flex flex-col gap-1.5 ${
                  activeRouteKey === 'smoothest'
                    ? 'bg-emerald-50/40 border-[#107548] ring-1 ring-[#107548]/25 shadow-sm'
                    : 'bg-white/75 border-[#E2E8F0] hover:border-[#107548]/50'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#107548] flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    Smoothest
                  </span>
                  <span className="w-2 h-2 rounded-full bg-[#107548]" />
                </div>

                <div>
                  <div className="font-mono text-base font-bold text-[#0F2342] tabular-nums leading-tight">
                    {smoothest.duration_min}{' '}
                    <span className="text-[10px] font-medium">min</span>
                    {comparison?.extra_minutes > 0 && (
                      <span className="ml-1 text-[10px] font-semibold text-[#C27803]">
                        +{comparison.extra_minutes}m
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[10px] text-[#64748B] tabular-nums">
                    {smoothest.distance_km} km
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[10px] font-mono tabular-nums">
                  <span className="text-[#64748B]">Smooth</span>
                  <span className="font-bold text-[#107548]">
                    {smoothest.smoothness_score}
                  </span>
                </div>

                <div className="text-[9px] font-semibold text-[#107548] bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5 leading-tight">
                  {avoidedLabel}
                </div>
              </button>
            </div>

            {comparison?.same_route && (
              <div className="px-2.5 py-1.5 rounded-lg bg-emerald-50/70 border border-emerald-200 text-[10px] text-[#107548] flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Fastest and smoothest paths coincide for this corridor (
                  {routeResult.all_candidates?.length || 1} candidate
                  {(routeResult.all_candidates?.length || 1) === 1 ? '' : 's'} checked).
                </span>
              </div>
            )}

            {/* Primary Drive Mode Launcher for Active Route */}
            {onStartDriveMode && activeRoute && (
              <button
                type="button"
                onClick={onStartDriveMode}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg bg-[#0F2342] hover:bg-[#162D4F] text-white text-xs font-semibold transition-colors shadow-sm cursor-pointer border border-[#1E3A5F]"
              >
                <Navigation className="w-3.5 h-3.5 text-[#B48A3E]" />
                <span>Start Drive Mode</span>
                <span className="ml-1 font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#B48A3E]/20 text-[#FDE68A] border border-[#B48A3E]/35">
                  {activeRouteKey === 'smoothest' ? 'Smoothest' : 'Fastest'}
                </span>
              </button>
            )}

            {/* Hazards Along Selected Route */}
            {activeRoute && (
              <div className="bg-white rounded-lg border border-[#E2E8F0] p-2.5 space-y-2 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F2342]">
                    Defects on{' '}
                    {activeRouteKey === 'smoothest' ? 'Smoothest' : 'Fastest'} Path (
                    {activeRoute.hazards_along_route.length})
                  </span>
                  {activeRoute.low_rhi_stretches_count > 0 && (
                    <span className="text-[9px] font-mono text-[#64748B] tabular-nums">
                      +{activeRoute.low_rhi_stretches_count} rough RHI
                    </span>
                  )}
                </div>

                {activeRoute.hazards_along_route.length === 0 ? (
                  <div className="py-2 text-[11px] text-[#107548] flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Zero unresolved defect tickets within 35m of this route.</span>
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
                    {activeRoute.hazards_along_route.map((h) => {
                      const badgeCls =
                        SEVERITY_BADGES[h.severity] || SEVERITY_BADGES.Medium;
                      return (
                        <div
                          key={`${h.ticket_id}-${h.distance_from_start_m}`}
                          onClick={() => onFocusHazard && onFocusHazard(h)}
                          className="p-2 rounded-md bg-[#FAF9F6] hover:bg-slate-100/80 border border-[#E2E8F0] transition-colors cursor-pointer flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono text-[10px] font-bold text-[#0F2342] tabular-nums">
                                {formatDistanceFromStart(h.distance_from_start_m)}
                              </span>
                              <span className="text-[11px] font-semibold text-[#1E293B] truncate">
                                {h.defect_type}
                              </span>
                            </div>
                            <div className="text-[10px] text-[#64748B] flex items-center gap-1 truncate">
                              <MapPin className="w-2.5 h-2.5 text-[#B48A3E] shrink-0" />
                              <span className="truncate">{h.road_name}</span>
                            </div>
                            <Link
                              to={casePath(h.ticket_id)}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-0.5 text-[10px] font-mono text-[#0F2342] hover:text-[#B48A3E] hover:underline"
                            >
                              <span>{h.ticket_id}</span>
                              <ArrowRight className="w-2.5 h-2.5" />
                            </Link>
                          </div>
                          <span
                            className={`text-[9px] px-1.5 py-0.5 rounded-full border font-semibold whitespace-nowrap shrink-0 ${badgeCls}`}
                          >
                            {h.severity}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
