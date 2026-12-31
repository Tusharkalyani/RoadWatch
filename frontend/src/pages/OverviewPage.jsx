import React, { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Clock,
  ArrowRight,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  Printer,
  Sparkles,
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  Building2,
  FileText,
  ArrowUpRight,
  Activity,
} from 'lucide-react';
import { useRoadWatch } from '../context/RoadWatchContext';
import EvidenceModal from '../components/EvidenceModal';
import Breadcrumbs from '../components/Breadcrumbs';
import InfoTip from '../components/InfoTip';
import {
  CIVIC_TOOLTIPS,
  casePath,
  contractorPath,
  formatDurationHours,
  formatLakhs,
  getBudgetUtilizationPct,
  getHealthBand,
  getHealthTone,
  getRoadBadgeStyle,
  getSlaInfo,
  isActiveStatus,
  roadPath,
  slugify,
} from '../utils/navigation';

const TARGET_HEALTH_STANDARD = 80;

const ROAD_CLASS_LABELS = {
  NH: 'National Highways',
  SH: 'State Highways',
  MDR: 'Major District / Arterial',
};

function getRoadClassLabel(roadType) {
  const key = (roadType || 'MDR').toUpperCase();
  return ROAD_CLASS_LABELS[key] || `${key} Corridors`;
}

export default function OverviewPage() {
  const {
    currentRegion,
    setCurrentRegion,
    stats,
    complaints,
    roads,
    loading,
    setSelectedRoad,
    selectedComplaint,
    setSelectedComplaint,
    refreshData,
    activeRole,
    setAssistantOpen,
  } = useRoadWatch();

  const navigate = useNavigate();

  const regionName =
    currentRegion === 'BLR' ? 'Bengaluru (BBMP)' : 'Kothri Kalan (MP)';

  // Exact financial math from displayed totals (DB-backed with safe fallback)
  const sanctionedLakhs = Number(stats?.budget_summary?.sanctioned_lakhs) || 0;
  const releasedLakhs = Number(stats?.budget_summary?.released_lakhs) || 0;
  const spentLakhs = Number(stats?.budget_summary?.spent_lakhs) || 0;
  const unutilizedLakhs =
    stats?.budget_summary?.unutilized_lakhs ?? Math.max(0, sanctionedLakhs - spentLakhs);
  const utilizationPct = stats?.utilization_pct ?? getBudgetUtilizationPct(spentLakhs, sanctionedLakhs);
  const releasedPct = getBudgetUtilizationPct(releasedLakhs, sanctionedLakhs);

  // Live DB-backed operational KPI breakdowns
  const totalMapped = stats?.total_stretches ?? stats?.total_roads ?? roads.length;
  const nhCount =
    stats?.nh_stretches_count ?? roads.filter((r) => (r.road_type || '').toUpperCase() === 'NH').length;
  const shCount =
    stats?.sh_stretches_count ?? roads.filter((r) => (r.road_type || '').toUpperCase() === 'SH').length;
  const muniCount =
    stats?.municipal_stretches_count ?? Math.max(0, roads.length - nhCount - shCount);
  const totalKmAudited =
    stats?.total_km_audited ??
    Number(roads.reduce((acc, r) => acc + (Number(r.length_km) || 0), 0).toFixed(1));
  const healthyStretchesCount =
    stats?.healthy_stretches_count ??
    roads.filter((r) => (Number(r.road_health_score) || 0) >= 50).length;
  const criticalStretchesCount =
    stats?.critical_stretches_count ??
    roads.filter((r) => (Number(r.road_health_score) || 0) < 50).length;
  const coveragePct =
    totalMapped > 0 ? Math.round((healthyStretchesCount / totalMapped) * 100) : 0;
  const overdueSlaTotal =
    stats?.overdue_sla_count ??
    complaints.filter((c) => isActiveStatus(c.status) && getSlaInfo(c.sla_deadline).overdue).length;
  const resolvedTotal =
    stats?.resolved_complaints_count ??
    stats?.resolved_complaints ??
    complaints.filter((c) => !isActiveStatus(c.status)).length;
  const recent24hCount = Number(stats?.recent_24h_complaints_count) || 0;

  // Live city average health score
  const avgHealth = useMemo(() => {
    if (stats?.average_health_score !== undefined && stats?.average_health_score !== null) {
      return Number(stats.average_health_score);
    }
    if (roads.length === 0) return 0;
    const sum = roads.reduce((acc, r) => acc + (Number(r.road_health_score) || 0), 0);
    return Number((sum / roads.length).toFixed(1));
  }, [stats, roads]);

  const healthLabel =
    avgHealth >= 70 ? 'Optimal' : avgHealth >= 40 ? 'Moderate' : 'Critical Deficit';
  const healthDelta = Number((avgHealth - TARGET_HEALTH_STANDARD).toFixed(1));
  const meetsTarget = healthDelta >= 0;

  // Health Distribution (Healthy >= 75, Moderate 50-74, Critical < 50)
  const distribution = useMemo(() => {
    const total = roads.length || 1;
    let healthy = 0;
    let moderate = 0;
    let critical = 0;
    roads.forEach((r) => {
      const band = getHealthBand(r.road_health_score);
      if (band === 'healthy') healthy += 1;
      else if (band === 'moderate') moderate += 1;
      else critical += 1;
    });
    return {
      totalLoaded: roads.length,
      healthy,
      moderate,
      critical,
      healthyPct: roads.length ? Math.round((healthy / total) * 100) : 0,
      moderatePct: roads.length ? Math.round((moderate / total) * 100) : 0,
      criticalPct: roads.length ? Math.round((critical / total) * 100) : 0,
    };
  }, [roads]);

  // Jurisdiction & Road Class Breakdown
  const classBreakdown = useMemo(() => {
    const groups = new Map();
    roads.forEach((r) => {
      const key = (r.road_type || 'MDR').toUpperCase();
      const existing = groups.get(key) || {
        code: key,
        label: getRoadClassLabel(key),
        count: 0,
        scoreSum: 0,
        sanctioned: 0,
        criticalCount: 0,
      };
      existing.count += 1;
      existing.scoreSum += Number(r.road_health_score) || 0;
      existing.sanctioned += Number(r.budget_sanctioned) || 0;
      if ((Number(r.road_health_score) || 0) < 50) existing.criticalCount += 1;
      groups.set(key, existing);
    });

    const order = { NH: 0, SH: 1, MDR: 2 };
    return Array.from(groups.values())
      .map((g) => {
        const avg = g.count ? Number((g.scoreSum / g.count).toFixed(1)) : 0;
        const status =
          avg >= 75
            ? { label: 'Healthy', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', bar: 'bg-[#107548]' }
            : avg >= 50
            ? { label: 'Moderate', badge: 'bg-amber-50 text-amber-700 border-amber-200', bar: 'bg-[#C27803]' }
            : { label: 'Needs Audit', badge: 'bg-rose-50 text-rose-700 border-rose-200', bar: 'bg-[#B91C1C]' };
        return { ...g, avgScore: avg, status };
      })
      .sort((a, b) => (order[a.code] ?? 99) - (order[b.code] ?? 99) || b.count - a.count);
  }, [roads]);

  // Operational Snapshot 2x2 Tile Metrics
  const snapshot = useMemo(() => {
    const unresolved = complaints.filter((c) => isActiveStatus(c.status));
    const criticalSlas = unresolved.filter((c) => c.severity === 'Critical').length;
    const overdueHours = unresolved
      .map((c) => getSlaInfo(c.sla_deadline))
      .filter((info) => info.overdue && info.rawHours !== null)
      .map((info) => info.rawHours);

    const avgOverdueHours =
      overdueHours.length > 0
        ? overdueHours.reduce((sum, h) => sum + h, 0) / overdueHours.length
        : 0;

    const uniqueContractors = new Set(
      roads.map((r) => slugify(r.contractor_name)).filter((s) => s !== 'unknown')
    ).size;

    const highRiskStretches = roads.filter((r) => (Number(r.road_health_score) || 0) < 50).length;

    return {
      criticalSlas,
      avgOverdueLabel: overdueHours.length > 0 ? formatDurationHours(avgOverdueHours) : 'On SLA',
      overdueCount: overdueHours.length,
      uniqueContractors,
      highRiskStretches,
    };
  }, [complaints, roads]);

  // Priority Action Card tailored subtly to active Demo Role
  const priorityAction = useMemo(() => {
    const unresolved = complaints
      .filter((c) => isActiveStatus(c.status))
      .map((c) => ({ ...c, sla: getSlaInfo(c.sla_deadline) }))
      .sort((a, b) => (a.sla.diffHours ?? 99999) - (b.sla.diffHours ?? 99999));

    const mostOverdue = unresolved[0] || null;

    const lowestRoad = [...roads].sort(
      (a, b) => (Number(a.road_health_score) || 0) - (Number(b.road_health_score) || 0)
    )[0] || null;

    const highestBudgetLowHealth =
      [...roads]
        .filter((r) => (Number(r.road_health_score) || 0) < 60)
        .sort((a, b) => (Number(b.budget_sanctioned) || 0) - (Number(a.budget_sanctioned) || 0))[0] ||
      lowestRoad;

    if (activeRole === 'Public / Citizen') {
      return {
        eyebrow: 'PRIORITY ACTION',
        roleNote: 'Citizen View',
        headline: lowestRoad
          ? `Report or verify ${lowestRoad.name}`
          : 'Report a road surface hazard',
        context: lowestRoad
          ? `Currently rated ${lowestRoad.road_health_score}/100 under ${lowestRoad.contractor_name}. Upload photo evidence for automated YOLOv8 triage.`
          : 'Submit geotagged road imagery to trigger instant jurisdiction routing.',
        cta: 'Open AI Inspector →',
        to: '/inspect',
      };
    }

    if (activeRole === 'Field Engineer') {
      return {
        eyebrow: 'PRIORITY ACTION',
        roleNote: 'Engineer View',
        headline: mostOverdue
          ? `Escalate ${mostOverdue.tracking_id} (${mostOverdue.damage_type})`
          : 'Review active SLA filings',
        context: mostOverdue
          ? `${mostOverdue.sla.text} on ${mostOverdue.road_name || 'assigned corridor'} — routed to ${mostOverdue.routed_authority}.`
          : 'All current complaints are within statutory resolution deadlines.',
        cta: mostOverdue ? 'Inspect Priority Case →' : 'Open SLA Ledger →',
        to: mostOverdue ? casePath(mostOverdue.tracking_id) : '/ledger',
      };
    }

    if (activeRole === 'Contractor') {
      return {
        eyebrow: 'PRIORITY ACTION',
        roleNote: 'Contractor View',
        headline: lowestRoad
          ? `Review ${lowestRoad.name}`
          : 'Review assigned stretch health',
        context: lowestRoad
          ? `Lowest assigned RHI score (${lowestRoad.road_health_score}/100). Verify Defect Liability Period obligations and remediation status.`
          : 'Check active maintenance works across assigned road stretches.',
        cta: lowestRoad ? 'Inspect Stretch Dossier →' : 'Open GIS Map →',
        to: lowestRoad ? roadPath(lowestRoad.id) : '/map',
      };
    }

    // Default: Executive Auditor
    return {
      eyebrow: 'PRIORITY ACTION',
      roleNote: 'Auditor View',
      headline: highestBudgetLowHealth
        ? `Audit ${highestBudgetLowHealth.name}`
        : 'Review fiscal & health outliers',
      context: highestBudgetLowHealth
        ? `${formatLakhs(highestBudgetLowHealth.budget_sanctioned)} sanctioned with ${highestBudgetLowHealth.road_health_score}/100 RHI score. Verify spend-to-condition integrity.`
        : 'Cross-check sanctioned appropriations against current road condition ratings.',
      cta: highestBudgetLowHealth ? 'Inspect Priority Corridor →' : 'Open Audit Ledger →',
      to: highestBudgetLowHealth ? roadPath(highestBudgetLowHealth.id) : '/ledger',
    };
  }, [activeRole, complaints, roads]);

  // Top-performing compliant stretches
  const topCompliantRoads = useMemo(() => {
    return [...roads]
      .sort((a, b) => (Number(b.road_health_score) || 0) - (Number(a.road_health_score) || 0))
      .slice(0, 5);
  }, [roads]);

  // Recent Audit & SLA Activity Timeline
  const timelineItems = useMemo(() => {
    const complaintEvents = complaints.map((c) => {
      const sla = getSlaInfo(c.sla_deadline);
      const sortTime = c.created_at ? new Date(c.created_at).getTime() : 0;
      return {
        id: `c-${c.id || c.tracking_id}`,
        kind: !isActiveStatus(c.status) ? 'resolved' : sla.overdue ? 'overdue' : 'escalation',
        title: `${c.tracking_id} · ${c.damage_type}`,
        description:
          !isActiveStatus(c.status)
            ? `Marked Resolved — ${c.routed_authority}`
            : sla.overdue
            ? `${sla.text} (${sla.rawHours}h) — ${c.severity} SLA breach`
            : `${sla.text} — Routed to ${c.routed_authority}`,
        metaPrimary: c.road_name || `${c.road_type || 'MDR'} Corridor`,
        metaSecondary: c.created_at ? new Date(c.created_at).toLocaleDateString('en-IN') : 'Active',
        to: casePath(c.tracking_id),
        sortKey: sla.overdue ? Number.MAX_SAFE_INTEGER - (10000 - (sla.rawHours || 0)) : sortTime,
      };
    });

    const auditedRoads = [...roads]
      .sort((a, b) => (Number(a.road_health_score) || 0) - (Number(b.road_health_score) || 0))
      .slice(0, 3)
      .map((r) => ({
        id: `r-${r.id}`,
        kind: r.road_health_score < 50 ? 'audit-alert' : 'audit-ok',
        title: `Audit Review · ${r.name}`,
        description: `Health index recorded at ${r.road_health_score}/100 (${formatLakhs(r.budget_spent)} spent of ${formatLakhs(r.budget_sanctioned)})`,
        metaPrimary: r.contractor_name || 'Municipal Agency',
        metaSecondary: r.road_type || 'MDR',
        to: roadPath(r.id),
        sortKey: 0,
      }));

    return [...complaintEvents.slice(0, 5), ...auditedRoads].slice(0, 7);
  }, [complaints, roads]);

  const handleInspectRoadOnMap = (road) => {
    setSelectedRoad(road);
    navigate('/map');
  };

  // Top 4 critical or high priority unresolved complaints (existing panel preserved)
  const priorityComplaints = complaints
    .filter((c) => isActiveStatus(c.status))
    .slice(0, 4);
  const displayComplaints = priorityComplaints.length > 0 ? priorityComplaints : complaints.slice(0, 4);

  // Focus on the top 5 stretches (existing panel preserved)
  const summaryRoads = roads.slice(0, 5);

  const todayFormatted = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div className="print-brief-shell max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-7 space-y-7">
      {/* Print-Only Formal Audit Header */}
      <div className="print-only border-b-2 border-[#0F2342] pb-4 mb-6">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#B48A3E]">
              RoadWatch — One-Page Civic Audit Brief
            </div>
            <h1 className="text-2xl font-serif font-bold text-[#0F2342] mt-1">
              {regionName} Infrastructure Accountability Snapshot
            </h1>
          </div>
          <div className="text-right font-mono text-[11px] text-[#64748B]">
            <div>Audit FY 2025–2026</div>
            <div>Generated: {todayFormatted}</div>
          </div>
        </div>
      </div>

      <Breadcrumbs
        items={[
          { label: 'Portal', to: '/' },
          { label: 'Executive Overview' },
        ]}
      />

      {/* Editorial Header (Preserved + Audit Q&A Pill Button) */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 pb-5 border-b border-[#E2E8F0]">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="text-[10px] font-mono font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-[#0F2342] text-[#B48A3E]">
              Civic Oversight
            </span>
            <span className="text-xs text-[#64748B] font-mono">
              Audit FY 2025–2026
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#FDF8EE] text-[#B48A3E] border border-[#B48A3E]/30">
              {activeRole}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#0F2342] tracking-tight">
            Executive Road Infrastructure Overview
          </h1>
          <p className="text-xs text-[#64748B] mt-1 max-w-2xl">
            Live road condition ratings, statutory defect escalation tracking, and the City → Corridor → Contractor Budget Trail.
          </p>
        </div>

        {/* Right Header Controls: Region Switcher + Audit Q&A Pill */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0 print-hide">
          <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-white p-0.5 text-xs shadow-2xs">
            <button
              type="button"
              onClick={() => setCurrentRegion('MP')}
              className={`px-3 py-1.5 font-semibold rounded-md transition-all ${
                currentRegion === 'MP'
                  ? 'bg-[#0F2342] text-white shadow-xs'
                  : 'text-[#64748B] hover:text-[#0F2342]'
              }`}
            >
              Kothri Kalan (MP)
            </button>
            <button
              type="button"
              onClick={() => setCurrentRegion('BLR')}
              className={`px-3 py-1.5 font-semibold rounded-md transition-all ${
                currentRegion === 'BLR'
                  ? 'bg-[#0F2342] text-white shadow-xs'
                  : 'text-[#64748B] hover:text-[#0F2342]'
              }`}
            >
              Bengaluru (BBMP)
            </button>
          </div>

          <button
            type="button"
            onClick={() => setAssistantOpen(true)}
            title="Query live roads, SLAs & contractors"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white hover:bg-[#FDF8EE] text-[#0F2342] border border-[#0F2342]/25 hover:border-[#B48A3E] text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#B48A3E]" />
            <span>Audit Q&amp;A</span>
          </button>
        </div>
      </div>

      {/* 1. Preserved 4-Column Top KPI Strip */}
      <div className="print-card bg-white rounded-xl border border-[#E2E8F0] shadow-xs">
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="p-6 space-y-2.5 animate-pulse">
                <div className="h-3 w-28 bg-slate-200 rounded" />
                <div className="h-8 w-20 bg-slate-200/80 rounded" />
                <div className="h-3 w-36 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
            {/* Column 1: Total Mapped Stretches */}
            <div className="p-5 sm:p-6 space-y-1.5 min-w-0">
              <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] block">
                Total Mapped Stretches
              </span>
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="text-3xl font-serif font-bold text-[#0F2342] tabular-nums">
                  {totalMapped.toLocaleString('en-IN')}
                </span>
                {totalKmAudited > 0 && (
                  <span className="text-[11px] font-mono text-[#64748B] tabular-nums whitespace-nowrap">
                    {totalKmAudited.toLocaleString('en-IN')} km
                  </span>
                )}
              </div>
              <span className="text-xs text-[#64748B] font-mono block tabular-nums">
                {nhCount} NH · {shCount} SH · {muniCount} Municipal
              </span>
            </div>

            {/* Column 2: Average Road Health Score (/100) */}
            <div className="p-5 sm:p-6 space-y-1.5 min-w-0">
              <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] inline-flex items-center gap-1.5">
                <span>Average Road Health (RHI)</span>
                <InfoTip
                  label={CIVIC_TOOLTIPS.RHI.label}
                  explanation={CIVIC_TOOLTIPS.RHI.explanation}
                />
              </span>
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-serif font-bold text-[#0F2342] tabular-nums">
                  {avgHealth}
                </span>
                <span className="text-xs font-semibold text-[#64748B]">/ 100</span>
                <span
                  className={`ml-auto text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                    avgHealth >= 70
                      ? 'bg-emerald-50 text-[#107548] border-emerald-200'
                      : avgHealth >= 40
                      ? 'bg-amber-50 text-[#C27803] border-amber-200'
                      : 'bg-rose-50 text-[#B91C1C] border-rose-200'
                  }`}
                >
                  {healthLabel}
                </span>
              </div>
              <span className="text-xs text-[#64748B] font-mono block tabular-nums">
                <strong className="text-[#107548]">{healthyStretchesCount}</strong> healthy (≥50) ·{' '}
                <strong className="text-[#B91C1C]">{criticalStretchesCount}</strong> critical (&lt;50)
              </span>
            </div>

            {/* Column 3: Active SLA Complaints */}
            <div className="p-5 sm:p-6 space-y-1.5 min-w-0">
              <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] inline-flex items-center gap-1.5">
                <span>Active SLA Complaints</span>
                <InfoTip
                  label={CIVIC_TOOLTIPS.SLA.label}
                  explanation={CIVIC_TOOLTIPS.SLA.explanation}
                />
              </span>
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="text-3xl font-serif font-bold text-[#B91C1C] tabular-nums">
                  {stats?.active_sla_complaints ?? stats?.open_complaints ?? 0}
                </span>
                {recent24hCount > 0 && (
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 tabular-nums whitespace-nowrap">
                    +{recent24hCount} today
                  </span>
                )}
              </div>
              <span className="text-xs text-[#64748B] font-mono block tabular-nums">
                <strong className={overdueSlaTotal > 0 ? 'text-[#B91C1C]' : 'text-[#0F2342]'}>
                  {overdueSlaTotal}
                </strong>{' '}
                overdue · <strong className="text-[#107548]">{resolvedTotal}</strong> resolved
              </span>
            </div>

            {/* Column 4: Total Sanctioned vs. Spent Funds (accurate utilization %) */}
            <div className="p-5 sm:p-6 space-y-1.5 min-w-0">
              <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] block">
                Sanctioned vs. Spent
              </span>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 pt-0.5">
                <span className="text-[21px] xl:text-2xl leading-tight font-serif font-bold text-[#0F2342] tabular-nums whitespace-nowrap">
                  {formatLakhs(spentLakhs)}
                </span>
                <span className="text-xs font-mono text-[#64748B] tabular-nums whitespace-nowrap">
                  / {formatLakhs(sanctionedLakhs)}
                </span>
              </div>
              <span className="text-xs text-[#B48A3E] font-semibold font-mono block tabular-nums whitespace-nowrap">
                {utilizationPct}% utilized · {formatLakhs(unutilizedLakhs)} unspent
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Relocated Audit Coverage Bar */}
      <section
        aria-label="Audit Coverage"
        className="print-card bg-white rounded-xl border border-[#E2E8F0] shadow-xs px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
      >
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#B48A3E]">
              Audit Coverage
            </span>
            <InfoTip
              label={CIVIC_TOOLTIPS.RHI.label}
              explanation={CIVIC_TOOLTIPS.RHI.explanation}
              align="left"
            />
            <span className="text-[10px] font-mono text-[#64748B] bg-[#FAF9F6] border border-[#E2E8F0] px-2 py-0.5 rounded">
              FY 2025–2026
            </span>
          </div>
          <p className="text-xs text-[#64748B] leading-relaxed">
            <strong className="font-mono text-[#0F2342] tabular-nums">
              {healthyStretchesCount} / {totalMapped}
            </strong>{' '}
            stretches meet baseline Road Health Index standards (RHI ≥ 50/100);{' '}
            <strong className="font-mono text-[#B91C1C] tabular-nums">{criticalStretchesCount}</strong> fall below threshold.
          </p>
        </div>
        <div className="w-full md:w-72 shrink-0 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
            <span className="text-[#64748B]">Pass Rate (RHI ≥ 50)</span>
            <span className="font-bold text-[#0F2342]">{coveragePct}%</span>
          </div>
          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden border border-[#E2E8F0]">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                coveragePct >= 75
                  ? 'bg-[#107548]'
                  : coveragePct >= 50
                  ? 'bg-[#B48A3E]'
                  : 'bg-[#B91C1C]'
              }`}
              style={{ width: `${coveragePct}%` }}
            />
          </div>
        </div>
      </section>

      {/* 2. Balanced Bento Grid: 8 cols Main / 4 cols Right Rail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT / MAIN COLUMN (8 cols) */}
        <div className="lg:col-span-8 space-y-6 min-w-0">
          {/* NEW: Road Health & Fiscal Benchmark Card (2-part split bento) */}
          <section className="print-card bg-white rounded-xl border border-[#E2E8F0] shadow-xs p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#B48A3E] block">
                  Condition Benchmark
                </span>
                <h2 className="text-base font-serif font-bold text-[#0F2342]">
                  Road Health &amp; Fiscal Benchmark
                </h2>
              </div>
              <span className="text-[11px] font-mono text-[#64748B] bg-[#FAF9F6] border border-[#E2E8F0] px-2.5 py-1 rounded-full tabular-nums">
                {distribution.totalLoaded} corridors sampled
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              {/* Left sub-column: 3 stacked callouts */}
              <div className="md:col-span-5 space-y-3 md:pr-4 md:border-r md:border-[#E2E8F0]">
                <div className="flex items-center justify-between py-2 border-b border-[#E2E8F0]/70">
                  <span className="text-xs text-[#64748B] font-medium">Target Standard</span>
                  <span className="text-sm font-mono font-bold text-[#0F2342] tabular-nums">
                    {TARGET_HEALTH_STANDARD} / 100
                  </span>
                </div>

                <div className="flex items-center justify-between py-2 border-b border-[#E2E8F0]/70">
                  <span className="text-xs text-[#64748B] font-medium">Current City Avg</span>
                  <span className="text-sm font-mono font-bold text-[#0F2342] tabular-nums">
                    {avgHealth} / 100
                  </span>
                </div>

                <div className="flex items-center justify-between py-2">
                  <span className="text-xs text-[#64748B] font-medium">Gap to Target</span>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold border tabular-nums ${
                      meetsTarget
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-rose-50 text-rose-700 border-rose-200'
                    }`}
                  >
                    {meetsTarget ? (
                      <TrendingUp className="w-3 h-3" />
                    ) : (
                      <TrendingDown className="w-3 h-3" />
                    )}
                    {healthDelta >= 0 ? `+${healthDelta}` : healthDelta} pts
                  </span>
                </div>
              </div>

              {/* Right sub-column: Horizontal Health Distribution + Fiscal Bars */}
              <div className="md:col-span-7 space-y-4">
                <div className="space-y-3">
                  {/* Healthy >= 75 */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#0F2342]">Healthy (≥ 75)</span>
                      <span className="font-mono text-[#64748B] tabular-nums">
                        <strong className="text-[#107548]">{distribution.healthy}</strong> ({distribution.healthyPct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#107548] rounded-full transition-all duration-500"
                        style={{ width: `${distribution.healthyPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Moderate 50-74 */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#0F2342]">Moderate (50–74)</span>
                      <span className="font-mono text-[#64748B] tabular-nums">
                        <strong className="text-[#C27803]">{distribution.moderate}</strong> ({distribution.moderatePct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#C27803] rounded-full transition-all duration-500"
                        style={{ width: `${distribution.moderatePct}%` }}
                      />
                    </div>
                  </div>

                  {/* Critical < 50 */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#0F2342]">Critical (&lt; 50)</span>
                      <span className="font-mono text-[#64748B] tabular-nums">
                        <strong className="text-[#B91C1C]">{distribution.critical}</strong> ({distribution.criticalPct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#B91C1C] rounded-full transition-all duration-500"
                        style={{ width: `${distribution.criticalPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Compact Fiscal Progress Strip */}
                <div className="pt-3 border-t border-[#E2E8F0] grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <div className="text-[11px] text-[#64748B]">Released / Sanctioned</div>
                    <div className="font-mono font-bold text-[#0F2342] tabular-nums mt-0.5">
                      {releasedPct}% ({formatLakhs(releasedLakhs)})
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#64748B]">Spent / Sanctioned</div>
                    <div className="font-mono font-bold text-[#B48A3E] tabular-nums mt-0.5">
                      {utilizationPct}% ({formatLakhs(spentLakhs)})
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* NEW: Jurisdiction & Road Class Breakdown Card */}
          <section className="print-card bg-white rounded-xl border border-[#E2E8F0] shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
              <div>
                <h2 className="text-base font-serif font-bold text-[#0F2342]">
                  Every Corridor Category at a Glance
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Jurisdiction and road class health breakdown — click any category to filter the ledger
                </p>
              </div>
              <span className="text-[11px] font-mono font-semibold text-[#0F2342] bg-[#FAF9F6] border border-[#E2E8F0] px-2.5 py-1 rounded-full tabular-nums">
                {classBreakdown.length} categor{classBreakdown.length === 1 ? 'y' : 'ies'} audited
              </span>
            </div>

            {loading ? (
              <div className="space-y-3 animate-pulse">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-12 bg-slate-100 rounded-lg" />
                ))}
              </div>
            ) : classBreakdown.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#64748B] italic">
                No corridor categories loaded for this jurisdiction.
              </div>
            ) : (
              <div className="divide-y divide-[#E2E8F0]/80">
                {classBreakdown.map((cat) => (
                  <Link
                    key={cat.code}
                    to={`/ledger?class=${encodeURIComponent(cat.code)}`}
                    className="py-3.5 px-2 -mx-2 rounded-lg flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5 hover:bg-[#FAF9F6] transition-colors group"
                  >
                    <div className="flex items-center gap-2.5 sm:w-52 shrink-0">
                      <span
                        className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded shrink-0 ${getRoadBadgeStyle(
                          cat.code
                        )}`}
                      >
                        {cat.code}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#0F2342] group-hover:text-[#B48A3E] truncate transition-colors">
                          {cat.label}
                        </div>
                        <div className="text-[11px] text-[#64748B] font-mono tabular-nums">
                          {cat.count} stretch{cat.count === 1 ? '' : 'es'}
                        </div>
                      </div>
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                        <span className="text-[#64748B]">Avg RHI</span>
                        <span className="font-bold text-[#0F2342]">{cat.avgScore} / 100</span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${cat.status.bar}`}
                          style={{ width: `${Math.min(100, cat.avgScore)}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 sm:w-32">
                      <span
                        className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ${cat.status.badge}`}
                      >
                        {cat.status.label}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#CBD5E1] group-hover:text-[#B48A3E] transition-colors" />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* PRESERVED: Road Jurisdiction & Condition Summary */}
          <section className="print-card bg-white p-5 sm:p-6 rounded-xl border border-[#E2E8F0] shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <div>
                <h2 className="text-base font-serif font-bold text-[#0F2342]">
                  Road Jurisdiction &amp; Condition Summary
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Key monitored stretches with contractor records and health score distribution
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/map')}
                className="text-xs text-[#B48A3E] hover:text-[#0F2342] font-semibold flex items-center gap-1 transition-colors print-hide"
              >
                <span>Full GIS Map</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="divide-y divide-[#E2E8F0]/80">
              {loading ? (
                [1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="py-3.5 flex items-center justify-between gap-3 animate-pulse px-2">
                    <div className="space-y-2 flex-1">
                      <div className="h-4 w-44 bg-slate-200 rounded" />
                      <div className="h-3 w-28 bg-slate-100 rounded" />
                    </div>
                    <div className="h-2 w-28 bg-slate-200 rounded" />
                  </div>
                ))
              ) : summaryRoads.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#64748B] italic">
                  No monitored corridors registered in this jurisdiction.
                </div>
              ) : (
                summaryRoads.map((road) => {
                  const score = road.road_health_score;
                  const barColor =
                    score >= 70 ? 'bg-[#107548]' : score >= 40 ? 'bg-[#C27803]' : 'bg-[#B91C1C]';

                  return (
                    <div
                      key={road.id}
                      onClick={() => navigate(roadPath(road.id))}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 group cursor-pointer hover:bg-[#FAF9F6] px-2 -mx-2 rounded-lg transition-colors"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded shrink-0 ${getRoadBadgeStyle(
                              road.road_type
                            )}`}
                          >
                            {road.road_type}
                          </span>
                          <Link
                            to={roadPath(road.id)}
                            onClick={(e) => e.stopPropagation()}
                            className="text-sm font-semibold text-[#0F2342] group-hover:text-[#B48A3E] hover:underline truncate transition-colors"
                          >
                            {road.name}
                          </Link>
                        </div>
                        <div className="text-xs text-[#64748B] flex flex-wrap items-center gap-2">
                          <span>
                            Contractor:{' '}
                            <Link
                              to={contractorPath(road.contractor_name)}
                              onClick={(e) => e.stopPropagation()}
                              className="font-medium text-[#1E293B] hover:text-[#B48A3E] hover:underline transition-colors"
                            >
                              {road.contractor_name}
                            </Link>
                          </span>
                          {road.length_km ? <span>• {road.length_km} km</span> : null}
                        </div>
                      </div>

                      <div className="flex items-center gap-4 sm:w-48 shrink-0">
                        <div className="flex-1 space-y-1">
                          <div className="flex justify-between text-[11px] font-mono tabular-nums">
                            <span className="text-[#64748B]">Score</span>
                            <span className="font-bold text-[#0F2342]">{score}/100</span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${score}%` }}
                            />
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleInspectRoadOnMap(road);
                          }}
                          title="Locate on GIS Map"
                          className="text-xs text-[#64748B] hover:text-[#0F2342] hover:translate-x-0.5 transition-all print-hide"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* PRESERVED: Priority SLA Escalations */}
          <section className="print-card bg-white p-5 sm:p-6 rounded-xl border border-[#E2E8F0] shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <div>
                <h2 className="text-base font-serif font-bold text-[#0F2342]">
                  Priority SLA Escalations
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Top unresolved critical &amp; high damage filings with legal deadlines
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/ledger')}
                className="text-xs text-[#B48A3E] hover:text-[#0F2342] font-semibold flex items-center gap-1 transition-colors print-hide"
              >
                <span>Ledger</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="divide-y divide-[#E2E8F0]/80">
              {loading ? (
                [1, 2, 3, 4].map((i) => (
                  <div key={i} className="py-3.5 space-y-2 animate-pulse px-2">
                    <div className="h-4 w-36 bg-slate-200 rounded" />
                    <div className="h-3 w-48 bg-slate-100 rounded" />
                    <div className="h-3 w-24 bg-slate-100 rounded" />
                  </div>
                ))
              ) : displayComplaints.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#64748B] italic">
                  No active defect escalations. All corridors within SLA compliance.
                </div>
              ) : (
                displayComplaints.map((c) => {
                  const sla = getSlaInfo(c.sla_deadline);

                  return (
                    <div
                      key={c.id || c.tracking_id}
                      onClick={() => setSelectedComplaint(c)}
                      className="py-3.5 flex items-start justify-between gap-3 group cursor-pointer hover:bg-[#FAF9F6] px-2 -mx-2 rounded-lg transition-colors"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={casePath(c.tracking_id)}
                            onClick={(e) => e.stopPropagation()}
                            className="font-mono font-bold text-xs text-[#0F2342] hover:text-[#B48A3E] hover:underline transition-colors"
                          >
                            {c.tracking_id}
                          </Link>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                              c.severity === 'Critical'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-orange-50 text-orange-700 border-orange-200'
                            }`}
                          >
                            {c.severity}
                          </span>
                          <span className="text-xs font-semibold text-[#1E293B]">
                            {c.damage_type}
                          </span>
                        </div>

                        <div className="text-xs text-[#64748B] leading-tight">
                          Routed to:{' '}
                          <span className="text-[#1E293B] font-medium">
                            {c.routed_authority}
                          </span>
                          {c.road_id && c.road_name && (
                            <>
                              {' '}•{' '}
                              <Link
                                to={roadPath(c.road_id)}
                                onClick={(e) => e.stopPropagation()}
                                className="hover:text-[#B48A3E] hover:underline transition-colors"
                              >
                                {c.road_name}
                              </Link>
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#64748B] tabular-nums">
                          <Clock className="w-3 h-3 text-[#B48A3E]" />
                          <span className={sla.overdue ? 'text-rose-600 font-bold' : 'text-[#64748B]'}>
                            {sla.text}
                          </span>
                          {sla.overdue && sla.rawHours !== null && (
                            <span className="text-[#94A3B8]">({sla.rawHours}h)</span>
                          )}
                        </div>
                      </div>

                      <Link
                        to={casePath(c.tracking_id)}
                        onClick={(e) => e.stopPropagation()}
                        className="text-xs font-semibold text-[#B48A3E] hover:text-[#0F2342] hover:underline hover:translate-x-0.5 transition-all shrink-0 mt-1"
                      >
                        Inspect →
                      </Link>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* NEW: Recent Audit & SLA Activity Timeline Card */}
          <section className="print-card bg-white p-5 sm:p-6 rounded-xl border border-[#E2E8F0] shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <div>
                <h2 className="text-base font-serif font-bold text-[#0F2342]">
                  Recent Audit &amp; SLA Activity Timeline
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Chronological log of overdue milestones, defect escalations, and audited corridors
                </p>
              </div>
              <Activity className="w-4 h-4 text-[#B48A3E] shrink-0" />
            </div>

            {timelineItems.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#64748B] italic">
                No recent audit activity recorded in this jurisdiction.
              </div>
            ) : (
              <div className="divide-y divide-[#E2E8F0]/70">
                {timelineItems.map((item) => {
                  const iconStyle =
                    item.kind === 'overdue' || item.kind === 'audit-alert'
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : item.kind === 'resolved' || item.kind === 'audit-ok'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border-amber-200';

                  return (
                    <Link
                      key={item.id}
                      to={item.to}
                      className="py-3 px-2 -mx-2 rounded-lg flex items-start justify-between gap-3 hover:bg-[#FAF9F6] transition-colors group"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-7 h-7 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${iconStyle}`}
                        >
                          {item.kind === 'resolved' || item.kind === 'audit-ok' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : item.kind === 'overdue' || item.kind === 'audit-alert' ? (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          ) : (
                            <Clock className="w-3.5 h-3.5" />
                          )}
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-semibold text-[#0F2342] group-hover:text-[#B48A3E] truncate transition-colors">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-[#64748B] leading-snug">
                            {item.description}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0 max-w-[160px] hidden sm:block">
                        <div className="text-[11px] font-medium text-[#1E293B] truncate">
                          {item.metaPrimary}
                        </div>
                        <div className="text-[10px] font-mono text-[#94A3B8] tabular-nums">
                          {item.metaSecondary}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT RAIL COLUMN (4 cols) */}
        <div className="lg:col-span-4 space-y-6 min-w-0">
          {/* 1. NEW: 2x2 Operational Snapshot Tile Grid */}
          <section className="print-card grid grid-cols-2 gap-3">
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs space-y-1">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#64748B] block">
                Critical SLAs
              </span>
              <div className="text-2xl font-serif font-bold text-[#B91C1C] tabular-nums">
                {snapshot.criticalSlas}
              </div>
              <span className="text-[11px] text-[#64748B] block">
                Unresolved 48h cases
              </span>
            </div>

            <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs space-y-1">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#64748B] block">
                Avg Overdue
              </span>
              <div className="text-xl font-serif font-bold text-[#0F2342] tabular-nums leading-8">
                {snapshot.avgOverdueLabel}
              </div>
              <span className="text-[11px] text-[#64748B] block">
                {snapshot.overdueCount} overdue filing{snapshot.overdueCount === 1 ? '' : 's'}
              </span>
            </div>

            <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs space-y-1">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#64748B] block">
                Contractors
              </span>
              <div className="text-2xl font-serif font-bold text-[#0F2342] tabular-nums flex items-center gap-1.5">
                {snapshot.uniqueContractors}
                <Building2 className="w-4 h-4 text-[#B48A3E]" />
              </div>
              <span className="text-[11px] text-[#64748B] block">
                Unique firms audited
              </span>
            </div>

            <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs space-y-1">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#64748B] block">
                High-Risk
              </span>
              <div className="text-2xl font-serif font-bold text-[#C27803] tabular-nums">
                {snapshot.highRiskStretches}
              </div>
              <span className="text-[11px] text-[#64748B] block">
                Stretches below 50 RHI
              </span>
            </div>
          </section>

          {/* 2. NEW: Priority Action / Suggested Next Step Card */}
          <section className="print-card bg-white rounded-xl border border-[#E2E8F0] border-t-4 border-t-[#0F2342] p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#B48A3E]">
                {priorityAction.eyebrow}
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#FAF9F6] text-[#64748B] border border-[#E2E8F0]">
                {priorityAction.roleNote}
              </span>
            </div>

            <div className="space-y-1.5">
              <h3 className="text-lg font-serif font-bold text-[#0F2342] leading-snug">
                {priorityAction.headline}
              </h3>
              <p className="text-xs text-[#64748B] leading-relaxed">
                {priorityAction.context}
              </p>
            </div>

            <Link
              to={priorityAction.to}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#0F2342] hover:bg-[#162D4F] text-white text-xs font-bold uppercase tracking-wider transition-colors shadow-sm print-hide"
            >
              <span>{priorityAction.cta}</span>
            </Link>
          </section>

          {/* 3. NEW: Compliant / Top-Performing Stretches Card */}
          <section className="print-card bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <div>
                <h3 className="text-sm font-serif font-bold text-[#0F2342] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#107548]" />
                  <span>Top-Performing Stretches</span>
                </h3>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Highest health ratings requiring no urgent action
                </p>
              </div>
            </div>

            {topCompliantRoads.length === 0 ? (
              <p className="text-xs text-[#64748B] italic">No stretches loaded.</p>
            ) : (
              <div className="divide-y divide-[#E2E8F0]/70">
                {topCompliantRoads.map((road) => {
                  const tone = getHealthTone(road.road_health_score);
                  return (
                    <Link
                      key={road.id}
                      to={roadPath(road.id)}
                      className="py-2.5 flex items-center justify-between gap-2.5 group hover:bg-[#FAF9F6] px-2 -mx-2 rounded-lg transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#0F2342] group-hover:text-[#B48A3E] truncate transition-colors">
                          {road.name}
                        </div>
                        <div className="text-[11px] text-[#64748B] font-mono truncate">
                          {road.road_type}
                          {road.length_km ? ` • ${road.length_km} km` : ''}
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border shrink-0 tabular-nums ${tone.badge}`}
                      >
                        {road.road_health_score}
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>

          {/* 4. NEW: One-Page Civic Audit Brief Card */}
          <section className="print-card bg-[#FAF9F6] rounded-xl border border-[#CBD5E1] p-5 space-y-3.5">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-white border border-[#E2E8F0] flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4 text-[#B48A3E]" />
              </div>
              <div>
                <h3 className="text-sm font-serif font-bold text-[#0F2342]">
                  One-Page Civic Audit Brief
                </h3>
                <p className="text-[11px] text-[#64748B] leading-relaxed mt-0.5">
                  Export a clean printable snapshot of {regionName} road health, SLA breaches, and budget utilization ({todayFormatted}).
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] font-mono tabular-nums">
              <div className="bg-white border border-[#E2E8F0] rounded-lg px-2.5 py-2">
                <span className="text-[#64748B] block text-[10px] uppercase">Avg RHI</span>
                <span className="font-bold text-[#0F2342]">{avgHealth}/100</span>
              </div>
              <div className="bg-white border border-[#E2E8F0] rounded-lg px-2.5 py-2">
                <span className="text-[#64748B] block text-[10px] uppercase">Utilized</span>
                <span className="font-bold text-[#B48A3E]">{utilizationPct}%</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-3.5 rounded-lg bg-white hover:bg-[#0F2342] text-[#0F2342] hover:text-white border border-[#0F2342]/30 text-xs font-bold uppercase tracking-wider transition-colors print-hide"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Export Brief</span>
            </button>
          </section>
        </div>
      </div>

      {/* Modal */}
      {selectedComplaint && (
        <EvidenceModal
          complaint={selectedComplaint}
          onClose={() => setSelectedComplaint(null)}
          onStatusUpdated={refreshData}
        />
      )}
    </div>
  );
}
