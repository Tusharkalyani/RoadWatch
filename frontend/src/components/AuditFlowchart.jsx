import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Camera,
  Cpu,
  ShieldCheck,
  Clock,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { useRoadWatch } from '../context/RoadWatchContext';
import { getSlaInfo, isActiveStatus } from '../utils/navigation';
import { stepSwapVariants, tabIndicatorTransition } from '../utils/motion';

/**
 * Interactive 5-stage Civic Accountability Pipeline Flowchart.
 * Uses pure responsive HTML/SVG connectors adhering to the Royal Civic Governance Theme Lock.
 */
export default function AuditFlowchart() {
  const { roads, complaints, stats, currentRegion } = useRoadWatch();
  const [activeId, setActiveId] = useState('capture');

  const stages = useMemo(() => {
    const ps = stats?.pipeline_stages;
    const totalComplaints = ps?.captured ?? stats?.total_complaints ?? complaints.length;
    const aiVerifiedCount =
      ps?.ai_verified ?? complaints.filter((c) => (Number(c.confidence) || 0) > 0).length;
    const activeComplaints =
      ps?.sla_escalated ??
      stats?.active_sla_complaints ??
      complaints.filter((c) => isActiveStatus(c.status)).length;
    const resolvedComplaints =
      ps?.repaired_verified ??
      stats?.resolved_complaints_count ??
      stats?.resolved_complaints ??
      complaints.filter((c) => !isActiveStatus(c.status)).length;
    const overdueCount =
      stats?.overdue_sla_count ??
      complaints
        .filter((c) => isActiveStatus(c.status))
        .filter((c) => getSlaInfo(c.sla_deadline).overdue).length;

    const avgConfidence = complaints.length
      ? Math.round(
          (complaints.reduce((sum, c) => sum + (Number(c.confidence) || 0), 0) /
            complaints.length) *
            100
        )
      : 0;

    const dlpTrackedCount =
      stats?.dlp_tracked_count ?? roads.filter((r) => Boolean(r.dlp_expiry_date)).length;
    const dlpBreachCount =
      ps?.dlp_flagged ??
      stats?.dlp_breach_count ??
      roads.filter((r) => r.dlp_status === 'Breach').length;
    const mappedCount = stats?.total_stretches ?? stats?.total_roads ?? roads.length;

    const healthyCount = roads.filter(
      (r) => (Number(r.road_health_score) || 0) >= 70
    ).length;

    const regionLabel =
      currentRegion === 'BLR' ? 'Bengaluru (BBMP)' : 'Kothri Kalan (MP)';

    return [
      {
        id: 'capture',
        step: '01',
        title: 'Capture & EXIF',
        badge: `${totalComplaints} filings`,
        badgeTone: 'bg-[#FAF9F6] text-[#0F2342] border-[#CBD5E1]',
        icon: Camera,
        to: '/inspect',
        cta: 'Upload Road Photo',
        summary: `Geotagged imagery and GPS corridor coordinates are anchored into the ${regionLabel} registry before automated triage begins.`,
        metricLabel: 'Evidence Logged',
        metricValue: `${totalComplaints} record${totalComplaints === 1 ? '' : 's'}`,
      },
      {
        id: 'yolo',
        step: '02',
        title: 'YOLOv8 AI Scan',
        badge: `${aiVerifiedCount} verified`,
        badgeTone: 'bg-[#FDF8EE] text-[#B48A3E] border-[#B48A3E]/30',
        icon: Cpu,
        to: '/inspect',
        cta: 'Open AI Inspector',
        summary:
          'Trained YOLOv8 weights classify potholes, cracks, and surface blur, compute bounding-box severity, and generate an annotated audit frame.',
        metricLabel: 'AI Verified',
        metricValue: `${aiVerifiedCount} · ${complaints.length ? `${avgConfidence}% avg conf` : 'Active'}`,
      },
      {
        id: 'dlp',
        step: '03',
        title: 'DLP & Contract Check',
        badge:
          dlpBreachCount > 0
            ? `${dlpBreachCount} breach${dlpBreachCount === 1 ? '' : 'es'}`
            : dlpTrackedCount
            ? `${dlpTrackedCount} tracked`
            : `${mappedCount} mapped`,
        badgeTone:
          dlpBreachCount > 0
            ? 'bg-rose-50 text-rose-700 border-rose-200'
            : 'bg-[#FAF9F6] text-[#0F2342] border-[#CBD5E1]',
        icon: ShieldCheck,
        to: '/ledger?tab=roads',
        cta: 'Inspect DLP Registry',
        summary:
          'Each defect is snapped to its OSM road stretch to verify the responsible agency (NHAI / PWD / BBMP), contractor liability, and Defect Liability Period.',
        metricLabel: 'Mapped Stretches',
        metricValue: `${mappedCount.toLocaleString('en-IN')} (${dlpBreachCount} DLP breach)`,
      },
      {
        id: 'sla',
        step: '04',
        title: 'SLA Escalation',
        badge: overdueCount > 0 ? `${overdueCount} overdue` : `${activeComplaints} active`,
        badgeTone:
          overdueCount > 0
            ? 'bg-rose-50 text-rose-700 border-rose-200'
            : 'bg-amber-50 text-amber-800 border-amber-200',
        icon: Clock,
        to: '/ledger',
        cta: 'Open SLA Ledger',
        summary:
          'Statutory resolution clocks start immediately (48h Critical, 7d High, 15d Medium, 30d Low) with binding escalation paths in the public ledger.',
        metricLabel: 'Active / Overdue',
        metricValue: `${activeComplaints} active · ${overdueCount} overdue`,
      },
      {
        id: 'verify',
        step: '05',
        title: 'Repair Verification',
        badge: `${resolvedComplaints} resolved`,
        badgeTone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        icon: CheckCircle2,
        to: '/overview',
        cta: 'View Executive Overview',
        summary:
          'Resolved tickets update road health indices and fiscal utilization benchmarks so citizens and auditors can track lasting surface recovery.',
        metricLabel: 'Healthy Stretches',
        metricValue: `${healthyCount} (≥ 70 RHI) · ${resolvedComplaints} closed`,
      },
    ];
  }, [roads, complaints, stats, currentRegion]);

  const activeStage = stages.find((s) => s.id === activeId) || stages[0];
  const ActiveIcon = activeStage.icon;

  return (
    <section
      aria-label="Accountability Pipeline Flowchart"
      className="bg-white rounded-xl border border-[#E2E8F0] shadow-xs p-5 sm:p-7 space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-4 border-b border-[#E2E8F0]">
        <div>
          <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#B48A3E] block">
            End-to-End Civic Workflow
          </span>
          <h2 className="text-xl font-serif font-bold text-[#0F2342] mt-0.5">
            Accountability Pipeline Flowchart
          </h2>
          <p className="text-xs text-[#64748B] mt-1">
            Hover or focus any stage to inspect audit rules; click any node to open its live module.
          </p>
        </div>
        <span className="text-[11px] font-mono text-[#64748B] bg-[#FAF9F6] border border-[#E2E8F0] px-2.5 py-1 rounded-full shrink-0 self-start sm:self-auto">
          5 statutory stages
        </span>
      </div>

      {/* Responsive Node-and-Connector Diagram */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 lg:gap-0 items-stretch">
        {stages.map((stage, idx) => {
          const Icon = stage.icon;
          const isActive = stage.id === activeStage.id;
          const isLast = idx === stages.length - 1;

          return (
            <div
              key={stage.id}
              className="flex items-stretch min-w-0"
            >
              <Link
                to={stage.to}
                onMouseEnter={() => setActiveId(stage.id)}
                onFocus={() => setActiveId(stage.id)}
                onClick={() => setActiveId(stage.id)}
                className={`relative flex-1 min-w-0 rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors duration-150 ${
                  isActive
                    ? 'bg-[#FDF8EE]/60 border-transparent shadow-xs'
                    : 'bg-[#FAF9F6]/70 border-[#E2E8F0] hover:border-[#0F2342]/40 hover:bg-white'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="flowchart-active-ring"
                    transition={tabIndicatorTransition}
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-px rounded-xl border-2 border-[#B48A3E] ring-2 ring-[#B48A3E]/20"
                  />
                )}
                <div className="flex items-center justify-between gap-2">
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center border transition-colors shrink-0 ${
                      isActive
                        ? 'bg-[#0F2342] text-[#B48A3E] border-[#0F2342]'
                        : 'bg-white text-[#0F2342] border-[#E2E8F0]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="text-[10px] font-mono font-bold text-[#94A3B8] tabular-nums">
                    STAGE {stage.step}
                  </span>
                </div>

                <div className="space-y-1.5 min-w-0">
                  <div className="text-sm font-serif font-bold text-[#0F2342] leading-snug">
                    {stage.title}
                  </div>
                  <span
                    className={`inline-block text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border tabular-nums whitespace-nowrap ${stage.badgeTone}`}
                  >
                    {stage.badge}
                  </span>
                </div>
              </Link>

              {/* Crisp SVG Directional Connector on Desktop */}
              {!isLast && (
                <div
                  aria-hidden="true"
                  className="hidden lg:flex items-center justify-center w-6 shrink-0"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="w-6 h-6"
                    fill="none"
                  >
                    <line
                      x1="0"
                      y1="12"
                      x2="18"
                      y2="12"
                      stroke={isActive ? '#B48A3E' : '#CBD5E1'}
                      strokeWidth="2"
                      strokeDasharray={isActive ? 'none' : '3 2'}
                    />
                    <path
                      d="M14 7L20 12L14 17"
                      stroke={isActive ? '#B48A3E' : '#94A3B8'}
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Compact Stage Detail Bar */}
      <div className="rounded-xl bg-[#FAF9F6] border border-[#E2E8F0] p-4 sm:p-5 overflow-hidden">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeStage.id}
            variants={stepSwapVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="flex flex-col md:flex-row md:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-[#0F2342] text-[#B48A3E] flex items-center justify-center shrink-0 mt-0.5">
                <ActiveIcon className="w-4 h-4" />
              </div>
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#B48A3E]">
                    Stage {activeStage.step}
                  </span>
                  <span className="text-sm font-serif font-bold text-[#0F2342]">
                    {activeStage.title}
                  </span>
                  <span className="text-[10px] font-mono text-[#64748B] bg-white border border-[#E2E8F0] px-2 py-0.5 rounded tabular-nums">
                    {activeStage.metricLabel}: {activeStage.metricValue}
                  </span>
                </div>
                <p className="text-xs text-[#64748B] leading-relaxed max-w-3xl">
                  {activeStage.summary}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {/* Quick stage selector dots for touch users */}
              <div className="flex items-center gap-1 mr-1 lg:hidden" role="tablist" aria-label="Select pipeline stage">
                {stages.map((s) => (
                  <button
                    key={`tab-${s.id}`}
                    type="button"
                    role="tab"
                    aria-selected={s.id === activeStage.id}
                    onClick={() => setActiveId(s.id)}
                    className={`px-2 py-1 rounded text-[10px] font-mono font-bold border transition-colors ${
                      s.id === activeStage.id
                        ? 'bg-[#0F2342] text-[#B48A3E] border-[#0F2342]'
                        : 'bg-white text-[#64748B] border-[#CBD5E1]'
                    }`}
                  >
                    {s.step}
                  </button>
                ))}
              </div>

              <Link
                to={activeStage.to}
                className="group inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white hover:bg-[#0F2342] text-[#0F2342] hover:text-white border border-[#0F2342]/25 text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap"
              >
                <span>{activeStage.cta}</span>
                <ArrowRight className="w-3.5 h-3.5 rw-nudge" />
              </Link>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
