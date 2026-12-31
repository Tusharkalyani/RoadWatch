import React from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  LocateFixed,
  Navigation,
  Pause,
  Play,
  Radar,
  RotateCcw,
  Route,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { casePath } from '../utils/navigation';
import { hudSlideVariants, stepSwapVariants } from '../utils/motion';

const DRIVE_SEVERITY_PILLS = {
  Critical: 'bg-rose-600/25 text-rose-100 border-rose-400/60',
  High: 'bg-amber-500/25 text-amber-100 border-amber-400/60',
  Medium: 'bg-[#B48A3E]/25 text-[#FDE68A] border-[#B48A3E]/60',
  Low: 'bg-emerald-500/25 text-emerald-100 border-emerald-400/60',
};

function formatKm(meters) {
  const m = Number(meters);
  if (!Number.isFinite(m) || m < 0) return '0.00 km';
  return `${(m / 1000).toFixed(2)} km`;
}

function formatCountdown(meters) {
  const m = Number(meters);
  if (!Number.isFinite(m) || m <= 0) return '0 m';
  if (m >= 1000) return `${(m / 1000).toFixed(2)} km`;
  const rounded = m <= 10 ? Math.max(1, Math.round(m)) : Math.round(m / 10) * 10;
  return `${rounded} m`;
}

export default function DriveModeHUD({
  open = true,
  driveMode, // 'simulate' | 'gps'
  hasActiveRoute,
  isFreeDrive,
  routeLabel,
  isPlaying,
  isComplete,
  speedMultiplier,
  coveredM,
  totalM,
  activeWarning, // hazard within 120m ahead: { ticket_id, defect_type, severity, road_name, remainingM }
  nextHazard, // closest hazard ahead beyond 120m (route mode)
  nearbyCount,
  isMuted,
  voiceSupported,
  autoFollow,
  gpsStatus, // 'idle' | 'locating' | 'active' | 'denied' | 'unavailable' | 'error'
  gpsError,
  onTogglePlay,
  onRestart,
  onChangeSpeed,
  onSwitchDriveMode,
  onToggleMute,
  onToggleAutoFollow,
  onExit,
  onOpenRoutePlanner,
}) {
  const progressPct =
    !isFreeDrive && totalM > 0
      ? Math.max(0, Math.min(100, (coveredM / totalM) * 100))
      : 0;

  const isCriticalWarning =
    activeWarning &&
    (String(activeWarning.severity || '').toLowerCase() === 'critical' ||
      String(activeWarning.defect_type || '').toLowerCase().includes('cave'));

  const warningPillClass =
    DRIVE_SEVERITY_PILLS[activeWarning?.severity] || DRIVE_SEVERITY_PILLS.High;

  const statusBadgeText =
    driveMode === 'gps' ? 'Live GPS' : `Simulated ${speedMultiplier}x`;

  const bannerKey = activeWarning
    ? `warn-${activeWarning.ticket_id}`
    : isComplete && !isFreeDrive && driveMode === 'simulate'
    ? 'arrived'
    : nextHazard
    ? `next-${nextHazard.ticket_id}`
    : isFreeDrive
    ? `free-${gpsStatus}`
    : 'clear';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="drive-mode-hud"
          variants={hudSlideVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          role="region"
          aria-label="Live Drive-Mode HUD"
          className="absolute top-3 left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[min(780px,calc(100%-2rem))] z-30 pointer-events-none"
        >
      <div
        className={`pointer-events-auto rounded-xl bg-[#0F2342]/96 backdrop-blur-md text-white border shadow-[0_18px_40px_-10px_rgba(15,35,66,0.48)] overflow-hidden transition-colors ${
          isCriticalWarning
            ? 'border-rose-400/80 ring-2 ring-rose-500/35'
            : activeWarning
            ? 'border-amber-400/75 ring-1 ring-amber-400/30'
            : 'border-[#1E3A5F]'
        }`}
      >
        {/* Top Row: Live Warning / Corridor Status Banner */}
        <div
          className={`px-3.5 py-2.5 flex items-center justify-between gap-3 border-b ${
            isCriticalWarning
              ? 'bg-rose-950/70 border-rose-500/40'
              : activeWarning
              ? 'bg-amber-950/45 border-amber-400/35'
              : 'bg-[#162D4F]/85 border-[#1E3A5F]'
          }`}
        >
          <div className="min-w-0 flex items-center gap-2.5 flex-1">
            <AnimatePresence mode="wait">
              <motion.div
                key={bannerKey}
                variants={stepSwapVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="min-w-0 flex items-center gap-2.5 flex-1"
              >
                {activeWarning ? (
                  <>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wider shrink-0 ${warningPillClass}`}
                    >
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      {activeWarning.severity}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="font-serif font-bold text-sm sm:text-[15px] text-white leading-tight truncate">
                          {activeWarning.defect_type}
                        </span>
                        <span className="font-mono text-xs sm:text-sm font-bold text-[#FDE68A] tabular-nums whitespace-nowrap">
                          {formatCountdown(activeWarning.remainingM)} ahead
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-300 truncate">
                        {activeWarning.road_name || 'Active corridor'}
                      </div>
                    </div>
                  </>
                ) : isComplete && !isFreeDrive && driveMode === 'simulate' ? (
                  <>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-emerald-400/50 bg-emerald-500/20 text-emerald-100 text-[10px] font-bold uppercase tracking-wider shrink-0">
                      <CheckCircle2 className="w-3 h-3" />
                      Arrived
                    </span>
                    <div className="min-w-0">
                      <div className="font-serif font-bold text-sm text-white leading-tight truncate">
                        Destination reached · Route audit complete
                      </div>
                      <div className="text-[11px] text-slate-300 truncate">
                        {routeLabel || 'Planned corridor'} ({formatKm(totalM)})
                      </div>
                    </div>
                  </>
                ) : nextHazard ? (
                  <>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[#B48A3E]/50 bg-[#B48A3E]/15 text-[#FDE68A] text-[10px] font-bold uppercase tracking-wider shrink-0">
                      <Navigation className="w-3 h-3" />
                      Next
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-semibold text-white truncate">
                          {nextHazard.defect_type}
                        </span>
                        <span className="font-mono text-xs text-slate-200 tabular-nums whitespace-nowrap">
                          {formatCountdown(nextHazard.remainingM)} ahead
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-300 truncate">
                        {nextHazard.severity} · {nextHazard.road_name}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 text-emerald-100 text-[10px] font-bold uppercase tracking-wider shrink-0">
                      <Radar className="w-3 h-3" />
                      {isFreeDrive ? 'Free-Drive' : 'Clear'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs sm:text-sm font-semibold text-white truncate">
                        {isFreeDrive
                          ? gpsStatus === 'locating'
                            ? 'Acquiring live GPS fix…'
                            : nearbyCount > 0
                            ? `${nearbyCount} active defect${nearbyCount === 1 ? '' : 's'} within 250 m`
                            : 'Scanning 250 m radius · Clear road ahead'
                          : 'Clear corridor ahead — monitoring 120 m alert zone'}
                      </div>
                      <div className="text-[10px] text-slate-300 truncate">
                        {isFreeDrive
                          ? 'Polling /api/hazards/nearby as coordinates move'
                          : routeLabel || 'Active smooth route'}
                      </div>
                    </div>
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {activeWarning?.ticket_id && (
              <Link
                to={casePath(activeWarning.ticket_id)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 border border-white/20 text-[11px] font-mono font-semibold text-white transition-colors whitespace-nowrap"
              >
                <span>Case</span>
                <ArrowRight className="w-3 h-3 text-[#B48A3E]" />
              </Link>
            )}
            <button
              type="button"
              onClick={onExit}
              title="Exit Drive Mode"
              aria-label="Exit Drive Mode"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/10 hover:bg-rose-600/80 border border-white/15 text-[11px] font-semibold text-slate-100 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Exit Drive Mode</span>
            </button>
          </div>
        </div>

        {/* Calm Non-Blocking GPS Notice (if permission denied/unavailable) */}
        {driveMode === 'gps' && gpsError && (
          <div className="px-3.5 py-1.5 bg-[#FDF8EE] text-[#0F2342] border-b border-[#B48A3E]/35 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-medium leading-snug">{gpsError}</span>
            {hasActiveRoute ? (
              <button
                type="button"
                onClick={() => onSwitchDriveMode('simulate')}
                className="px-2 py-0.5 rounded bg-[#0F2342] text-white text-[10px] font-semibold hover:bg-[#162D4F] transition-colors cursor-pointer whitespace-nowrap"
              >
                Switch to Simulate Drive
              </button>
            ) : (
              onOpenRoutePlanner && (
                <button
                  type="button"
                  onClick={onOpenRoutePlanner}
                  className="px-2 py-0.5 rounded bg-[#0F2342] text-white text-[10px] font-semibold hover:bg-[#162D4F] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Plan Route to Simulate
                </button>
              )
            )}
          </div>
        )}

        {/* Thin Route Progress Bar */}
        {!isFreeDrive && totalM > 0 && (
          <div className="w-full h-1 bg-[#1E3A5F] overflow-hidden" aria-hidden="true">
            <div
              className="h-full bg-[#B48A3E] transition-[width] duration-150"
              style={{ width: `${progressPct.toFixed(1)}%` }}
            />
          </div>
        )}

        {/* Bottom Row: Mode Status, Progress Readout, Playback & Safety Controls */}
        <div className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          {/* Left: Mode Switcher + Distance Progress */}
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <div
              role="group"
              aria-label="Drive Mode source"
              className="inline-flex items-center p-0.5 rounded-md bg-[#162D4F] border border-[#1E3A5F]"
            >
              <button
                type="button"
                disabled={!hasActiveRoute}
                title={
                  hasActiveRoute
                    ? 'Simulate drive along planned route'
                    : 'Plan a route to enable route simulation'
                }
                onClick={() => onSwitchDriveMode('simulate')}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap ${
                  driveMode === 'simulate'
                    ? 'bg-[#B48A3E] text-[#0F2342]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Simulate
              </button>
              <button
                type="button"
                onClick={() => onSwitchDriveMode('gps')}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  driveMode === 'gps'
                    ? 'bg-[#B48A3E] text-[#0F2342]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Live GPS
              </button>
            </div>

            <span className="font-mono text-[10px] text-[#B48A3E] font-semibold uppercase tracking-wide whitespace-nowrap">
              {statusBadgeText}
            </span>

            {!isFreeDrive && totalM > 0 ? (
              <span className="font-mono text-[10px] text-slate-300 tabular-nums whitespace-nowrap">
                {formatKm(coveredM)} / {formatKm(totalM)} ({Math.round(progressPct)}%)
              </span>
            ) : (
              <span className="font-mono text-[10px] text-slate-300 tabular-nums whitespace-nowrap">
                250 m scan · {nearbyCount} nearby
              </span>
            )}
          </div>

          {/* Right: Playback, Speed, Audio Mute, Auto-Follow */}
          <div className="flex flex-wrap items-center gap-1.5">
            {driveMode === 'simulate' && hasActiveRoute && (
              <>
                <button
                  type="button"
                  onClick={isComplete ? onRestart : onTogglePlay}
                  aria-label={isComplete ? 'Restart Drive' : isPlaying ? 'Pause Drive' : 'Play Drive'}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white text-[#0F2342] hover:bg-[#FAF9F6] text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isComplete ? (
                    <>
                      <RotateCcw className="w-3 h-3" />
                      <span>Restart</span>
                    </>
                  ) : isPlaying ? (
                    <>
                      <Pause className="w-3 h-3" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3 h-3" />
                      <span>Play</span>
                    </>
                  )}
                </button>

                {!isComplete && (
                  <button
                    type="button"
                    onClick={onRestart}
                    title="Restart simulation"
                    aria-label="Restart simulation"
                    className="p-1 rounded-md bg-white/10 hover:bg-white/20 border border-white/15 text-slate-100 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                )}

                <div
                  role="group"
                  aria-label="Simulation speed"
                  className="inline-flex items-center rounded-md bg-[#162D4F] border border-[#1E3A5F] overflow-hidden"
                >
                  {[1, 2, 4].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => onChangeSpeed(spd)}
                      aria-pressed={speedMultiplier === spd}
                      className={`px-1.5 py-0.5 text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                        speedMultiplier === spd
                          ? 'bg-white text-[#0F2342]'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </>
            )}

            {isFreeDrive && onOpenRoutePlanner && (
              <button
                type="button"
                onClick={onOpenRoutePlanner}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 border border-white/15 text-[10px] font-semibold text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Route className="w-3 h-3 text-[#B48A3E]" />
                <span>Plan Route</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleMute}
              title={
                !voiceSupported
                  ? 'Web Speech API unavailable in this browser'
                  : isMuted
                  ? 'Unmute voice alerts'
                  : 'Mute voice alerts'
              }
              aria-label={isMuted ? 'Unmute voice alerts' : 'Mute voice alerts'}
              aria-pressed={isMuted}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                isMuted
                  ? 'bg-rose-500/20 border-rose-400/50 text-rose-100'
                  : 'bg-white/10 border-white/15 text-slate-100 hover:bg-white/20'
              }`}
            >
              {isMuted ? (
                <>
                  <VolumeX className="w-3 h-3" />
                  <span className="hidden sm:inline">Muted</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3 h-3 text-[#B48A3E]" />
                  <span className="hidden sm:inline">Voice On</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleAutoFollow}
              title="Toggle map auto-follow on vehicle"
              aria-pressed={autoFollow}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                autoFollow
                  ? 'bg-[#B48A3E]/25 border-[#B48A3E]/60 text-[#FDE68A]'
                  : 'bg-white/10 border-white/15 text-slate-300 hover:bg-white/20'
              }`}
            >
              <LocateFixed className="w-3 h-3" />
              <span className="hidden sm:inline">Follow</span>
            </button>
          </div>
        </div>
      </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
