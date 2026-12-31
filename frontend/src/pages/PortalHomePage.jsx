import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Cpu,
  Navigation,
  Radar,
  Scale,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useRoadWatch } from '../context/RoadWatchContext';
import AuditFlowchart from '../components/AuditFlowchart';
import InfoTip from '../components/InfoTip';
import {
  CIVIC_TOOLTIPS,
  casePath,
  contractorPath,
  formatLakhs,
  getBudgetUtilizationPct,
  getHealthBand,
  getHealthTone,
  getRoadBadgeStyle,
  getSlaInfo,
  isActiveStatus,
  roadPath,
} from '../utils/navigation';

const ROAD_CLASS_META = {
  NH: 'National Highways',
  SH: 'State Highways',
  MDR: 'Municipal / Arterial',
};

const METHODOLOGY_CARDS = [
  {
    eyebrow: 'Statutory Warranty',
    title: 'Defect Liability Period (DLP) Checks',
    description:
      'Every mapped corridor cross-checks handover dates and active DLP expiry terms so potholes and rutting during warranty windows are rectified by the contractor at zero municipal cost.',
    icon: ShieldCheck,
  },
  {
    eyebrow: 'Automated Triage',
    title: 'AI Evidence & Deduplication',
    description:
      'Uploaded road photos pass through trained YOLOv8 weights with GPS/corridor snapping, confidence scoring, and annotated frame archival to deter duplicate or unverified submissions.',
    icon: Cpu,
  },
  {
    eyebrow: 'Time-Bound Accountability',
    title: 'Escalation Rules',
    description:
      'Severity dictates binding resolution windows — 48h Critical, 7d High, 15d Medium, and 30d Low — routing automatically to NHAI, State PWD, RES, or BBMP engineers with public SLA clocks.',
    icon: Scale,
  },
];

export default function PortalHomePage() {
  const {
    currentRegion,
    setCurrentRegion,
    stats,
    roads,
    complaints,
    loading,
    setAssistantOpen,
  } = useRoadWatch();

  const avgHealth = Number(stats?.average_health_score) || 0;
  const healthTone = getHealthTone(avgHealth);

  // Exact financial math from displayed totals (DB-backed with safe fallback)
  const sanctionedLakhs = Number(stats?.budget_summary?.sanctioned_lakhs) || 0;
  const releasedLakhs = Number(stats?.budget_summary?.released_lakhs) || 0;
  const spentLakhs = Number(stats?.budget_summary?.spent_lakhs) || 0;
  const unutilizedLakhs =
    stats?.budget_summary?.unutilized_lakhs ?? Math.max(0, sanctionedLakhs - spentLakhs);
  const utilizationPct = stats?.utilization_pct ?? getBudgetUtilizationPct(spentLakhs, sanctionedLakhs);
  const unutilizedPct = sanctionedLakhs > 0 ? Number((100 - utilizationPct).toFixed(1)) : 0;

  // Live DB-backed operational KPI breakdowns (zero fabricated trends)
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
  const healthyCount =
    stats?.healthy_stretches_count ??
    roads.filter((r) => (Number(r.road_health_score) || 0) >= 50).length;
  const criticalCount =
    stats?.critical_stretches_count ??
    roads.filter((r) => (Number(r.road_health_score) || 0) < 50).length;
  const coveragePct = totalMapped > 0 ? Math.round((healthyCount / totalMapped) * 100) : 0;
  const recent24hCount = Number(stats?.recent_24h_complaints_count) || 0;

  // SLA Flow Breakdown
  const slaFlow = useMemo(() => {
    const unresolved = complaints.filter((c) => isActiveStatus(c.status));
    const overdue = unresolved.filter((c) => getSlaInfo(c.sla_deadline).overdue).length;
    const withinSla = Math.max(0, unresolved.length - overdue);
    const resolved =
      stats?.resolved_complaints_count ??
      stats?.resolved_complaints ??
      complaints.filter((c) => !isActiveStatus(c.status)).length;
    const total = Math.max(1, overdue + withinSla + resolved);

    return {
      activeTotal: unresolved.length,
      overdue,
      withinSla,
      resolved,
      overduePct: Math.round((overdue / total) * 100),
      withinPct: Math.round((withinSla / total) * 100),
      resolvedPct: Math.round((resolved / total) * 100),
    };
  }, [complaints, stats]);

  // Jurisdiction & Condition Breakdown (horizontal stacked bars)
  const categoryBreakdown = useMemo(() => {
    const groups = new Map();
    roads.forEach((r) => {
      const code = (r.road_type || 'MDR').toUpperCase();
      const entry = groups.get(code) || {
        code,
        label: ROAD_CLASS_META[code] || `${code} Corridors`,
        count: 0,
        scoreSum: 0,
        healthy: 0,
        moderate: 0,
        critical: 0,
      };
      const score = Number(r.road_health_score) || 0;
      entry.count += 1;
      entry.scoreSum += score;
      const band = getHealthBand(score);
      if (band === 'healthy') entry.healthy += 1;
      else if (band === 'moderate') entry.moderate += 1;
      else entry.critical += 1;
      groups.set(code, entry);
    });

    const order = { NH: 0, SH: 1, MDR: 2 };
    return Array.from(groups.values())
      .map((g) => {
        const denom = Math.max(1, g.count);
        return {
          ...g,
          avgScore: g.count ? Number((g.scoreSum / g.count).toFixed(1)) : 0,
          healthyPct: (g.healthy / denom) * 100,
          moderatePct: (g.moderate / denom) * 100,
          criticalPct: (g.critical / denom) * 100,
        };
      })
      .sort((a, b) => (order[a.code] ?? 99) - (order[b.code] ?? 99) || b.count - a.count);
  }, [roads]);

  // Priority Escalations Preview
  const priorityEscalations = useMemo(() => {
    return complaints
      .filter((c) => isActiveStatus(c.status))
      .map((c) => ({ ...c, sla: getSlaInfo(c.sla_deadline) }))
      .sort((a, b) => {
        if (a.sla.overdue !== b.sla.overdue) return a.sla.overdue ? -1 : 1;
        return (a.sla.diffHours ?? 99999) - (b.sla.diffHours ?? 99999);
      })
      .slice(0, 5);
  }, [complaints]);

  // Repeat-Failure / Lowest-Scoring Stretches Preview
  const repeatFailureRoads = useMemo(() => {
    return [...roads]
      .sort((a, b) => {
        const openDiff =
          (Number(b.open_complaints_count) || 0) -
          (Number(a.open_complaints_count) || 0);
        const scoreDiff =
          (Number(a.road_health_score) || 0) -
          (Number(b.road_health_score) || 0);
        return scoreDiff !== 0 ? scoreDiff : openDiff;
      })
      .slice(0, 5);
  }, [roads]);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-9 sm:py-10 space-y-9">
      {/* Editorial Hero Section */}
      <section className="flex flex-col xl:flex-row xl:items-end justify-between gap-7 pb-8 border-b border-[#E2E8F0]">
        <div className="max-w-2xl space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-widest px-2.5 py-1 rounded bg-[#0F2342] text-[#B48A3E]">
              <ShieldCheck className="w-3.5 h-3.5" />
              Civic Oversight Portal
            </span>
            <span className="text-xs text-[#64748B] font-mono">
              {currentRegion === 'BLR'
                ? 'Jurisdiction: Bengaluru Urban (BBMP)'
                : 'Jurisdiction: Kothri Kalan / Sehore (MP)'}
            </span>
          </div>

          <div className="space-y-2.5">
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-serif font-bold text-[#0F2342] tracking-tight leading-tight">
              Public Road Accountability &amp; Audit Registry
            </h1>
            <p className="text-sm sm:text-base text-[#64748B] leading-relaxed max-w-xl">
              RoadWatch unites automated YOLOv8 surface-defect detection, jurisdictional routing,
              and a City → Corridor → Contractor Budget Trail in a single verifiable public record.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              to="/overview"
              className="group inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#0F2342] hover:bg-[#162D4F] text-white text-xs font-bold uppercase tracking-wider transition-colors shadow-sm"
            >
              <span>Open Executive Overview</span>
              <ArrowRight className="w-4 h-4 text-[#B48A3E] rw-nudge" />
            </Link>
            <Link
              to="/inspect"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-white hover:bg-[#FAF9F6] text-[#0F2342] border border-[#CBD5E1] hover:border-[#B48A3E] text-xs font-bold uppercase tracking-wider transition-colors shadow-2xs"
            >
              <Cpu className="w-4 h-4 text-[#B48A3E]" />
              <span>Inspect &amp; Report Damage</span>
            </Link>
          </div>
        </div>

        {/* Region Switcher + Audit Q&A Pill */}
        <div className="space-y-2 shrink-0 flex flex-col xl:items-end">
          <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#64748B] block">
            Active Audit Jurisdiction
          </span>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-white p-0.5 text-xs shadow-2xs">
              <button
                type="button"
                onClick={() => setCurrentRegion('MP')}
                className={`px-3.5 py-1.5 font-semibold rounded-md transition-all whitespace-nowrap ${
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
                className={`px-3.5 py-1.5 font-semibold rounded-md transition-all whitespace-nowrap ${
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white hover:bg-[#FDF8EE] text-[#0F2342] border border-[#0F2342]/25 hover:border-[#B48A3E] text-xs font-semibold shadow-2xs transition-colors whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#B48A3E]" />
              <span>Audit Q&amp;A</span>
            </button>
          </div>
        </div>
      </section>

      {/* Live Civic Snapshot Strip (KPI 4 fixed so Cr never orphans onto its own line) */}
      <section aria-label="Live Civic Snapshot" className="bg-white rounded-xl border border-[#E2E8F0] shadow-xs">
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
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
            <div className="p-5 sm:p-6 space-y-1.5 min-w-0">
              <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] block">
                Total Mapped Stretches
              </span>
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="text-3xl leading-tight font-serif font-bold text-[#0F2342] tabular-nums">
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

            <div className="p-5 sm:p-6 space-y-1.5 min-w-0">
              <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] inline-flex items-center gap-1.5">
                <span>Average Road Health (RHI)</span>
                <InfoTip
                  label={CIVIC_TOOLTIPS.RHI.label}
                  explanation={CIVIC_TOOLTIPS.RHI.explanation}
                />
              </span>
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl leading-tight font-serif font-bold text-[#0F2342] tabular-nums">
                  {avgHealth}
                </span>
                <span className="text-xs font-semibold text-[#64748B] whitespace-nowrap">/ 100</span>
                <span className={`ml-auto text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${healthTone.badge}`}>
                  {healthTone.shortLabel}
                </span>
              </div>
              <span className="text-xs text-[#64748B] font-mono block tabular-nums">
                <strong className="text-[#107548]">{healthyCount}</strong> healthy (≥50) ·{' '}
                <strong className="text-[#B91C1C]">{criticalCount}</strong> critical (&lt;50)
              </span>
            </div>

            <div className="p-5 sm:p-6 space-y-1.5 min-w-0">
              <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] inline-flex items-center gap-1.5">
                <span>Active SLA Complaints</span>
                <InfoTip
                  label={CIVIC_TOOLTIPS.SLA.label}
                  explanation={CIVIC_TOOLTIPS.SLA.explanation}
                />
              </span>
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="text-3xl leading-tight font-serif font-bold text-[#B91C1C] tabular-nums">
                  {stats?.active_sla_complaints ?? stats?.open_complaints ?? 0}
                </span>
                {recent24hCount > 0 && (
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 tabular-nums whitespace-nowrap">
                    +{recent24hCount} today
                  </span>
                )}
              </div>
              <span className="text-xs text-[#64748B] font-mono block tabular-nums">
                <strong className={slaFlow.overdue > 0 ? 'text-[#B91C1C]' : 'text-[#0F2342]'}>
                  {slaFlow.overdue}
                </strong>{' '}
                overdue · <strong className="text-[#107548]">{slaFlow.resolved}</strong> resolved
              </span>
            </div>

            <div className="p-5 sm:p-6 space-y-1.5 min-w-0">
              <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] block">
                Sanctioned vs. Spent
              </span>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 pt-0.5">
                <span className="text-[21px] 2xl:text-2xl leading-tight font-serif font-bold text-[#0F2342] tabular-nums whitespace-nowrap">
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
      </section>

      {/* Relocated Audit Coverage Card (formerly inside left sidebar) */}
      <section
        aria-label="Audit Coverage"
        className="bg-white rounded-xl border border-[#E2E8F0] shadow-xs px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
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
              {healthyCount} of {totalMapped}
            </strong>{' '}
            monitored stretches meet the baseline Road Health Index threshold (RHI ≥ 50 out of 100);{' '}
            <strong className="font-mono text-[#B91C1C] tabular-nums">{criticalCount}</strong> require urgent audit attention.
          </p>
        </div>

        <div className="w-full md:w-72 shrink-0 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
            <span className="text-[#64748B]">Baseline Health Pass Rate</span>
            <span className="font-bold text-[#0F2342]">{coveragePct}%</span>
          </div>
          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden border border-[#E2E8F0]">
            <div
              className={`h-full rounded-full transition-all duration-500 ease-out ${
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

      {/* 1. Accountability Pipeline Flowchart */}
      <AuditFlowchart />

      {/* Commuter & Field Tools Showcase Strip */}
      <section aria-label="Commuter and Field Tools" className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Link
          to="/map?mode=route"
          className="group bg-white rounded-xl border border-[#E2E8F0] hover:border-[#B48A3E] p-5 sm:p-6 shadow-xs transition-all flex items-start gap-4"
        >
          <div className="w-11 h-11 rounded-lg bg-[#FAF9F6] border border-[#E2E8F0] group-hover:border-[#B48A3E]/50 flex items-center justify-center shrink-0">
            <Navigation className="w-5 h-5 text-[#107548]" />
          </div>
          <div className="space-y-1.5 flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#107548]">
                Commuter Routing
              </span>
              <ArrowRight className="w-4 h-4 text-[#CBD5E1] group-hover:text-[#B48A3E] group-hover:translate-x-0.5 transition-all shrink-0" />
            </div>
            <h2 className="text-base font-serif font-bold text-[#0F2342] group-hover:text-[#B48A3E] transition-colors">
              Smooth Route Navigation
            </h2>
            <p className="text-xs text-[#64748B] leading-relaxed">
              Two-Wheeler &amp; Car lowest-hazard routing that scores live potholes and low-RHI stretches alongside fastest OSRM paths.
            </p>
          </div>
        </Link>

        <Link
          to="/map?mode=drive"
          className="group bg-white rounded-xl border border-[#E2E8F0] hover:border-[#B48A3E] p-5 sm:p-6 shadow-xs transition-all flex items-start gap-4"
        >
          <div className="w-11 h-11 rounded-lg bg-[#FAF9F6] border border-[#E2E8F0] group-hover:border-[#B48A3E]/50 flex items-center justify-center shrink-0">
            <Radar className="w-5 h-5 text-[#B48A3E]" />
          </div>
          <div className="space-y-1.5 flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#B48A3E]">
                Field Safety
              </span>
              <ArrowRight className="w-4 h-4 text-[#CBD5E1] group-hover:text-[#B48A3E] group-hover:translate-x-0.5 transition-all shrink-0" />
            </div>
            <h2 className="text-base font-serif font-bold text-[#0F2342] group-hover:text-[#B48A3E] transition-colors">
              Live Drive-Mode Audio Alerts
            </h2>
            <p className="text-xs text-[#64748B] leading-relaxed">
              Real-time GPS proximity radar and desktop Drive Simulator issuing spoken hazard warnings within 120 m of unresolved defects.
            </p>
          </div>
        </Link>
      </section>

      {/* 2. Fiscal & SLA Flow Diagram */}
      <section aria-label="Fiscal and SLA Flow Diagram" className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Fiscal Appropriation Flow */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-[#E2E8F0] shadow-xs p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
            <div>
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#B48A3E] block">
                Fiscal Flow
              </span>
              <h2 className="text-lg font-serif font-bold text-[#0F2342]">
                Sanctioned vs. Spent vs. Unutilized
              </h2>
            </div>
            <span className="text-[11px] font-mono text-[#64748B] tabular-nums whitespace-nowrap">
              Released: <strong className="text-[#0F2342]">{formatLakhs(releasedLakhs)}</strong>
            </span>
          </div>

          {/* Horizontal Flow Nodes */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-lg bg-[#FAF9F6] border border-[#E2E8F0] p-3.5 space-y-1">
              <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#64748B]">
                Sanctioned
              </div>
              <div className="text-lg font-serif font-bold text-[#0F2342] tabular-nums whitespace-nowrap">
                {formatLakhs(sanctionedLakhs)}
              </div>
              <div className="text-[11px] font-mono text-[#64748B] tabular-nums">100.0% baseline</div>
            </div>

            <div className="rounded-lg bg-[#FDF8EE] border border-[#B48A3E]/35 p-3.5 space-y-1">
              <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#B48A3E]">
                Spent
              </div>
              <div className="text-lg font-serif font-bold text-[#0F2342] tabular-nums whitespace-nowrap">
                {formatLakhs(spentLakhs)}
              </div>
              <div className="text-[11px] font-mono text-[#B48A3E] font-semibold tabular-nums">
                {utilizationPct}% utilized
              </div>
            </div>

            <div className="rounded-lg bg-white border border-[#E2E8F0] p-3.5 space-y-1">
              <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#64748B]">
                Unutilized
              </div>
              <div className="text-lg font-serif font-bold text-[#0F2342] tabular-nums whitespace-nowrap">
                {formatLakhs(unutilizedLakhs)}
              </div>
              <div className="text-[11px] font-mono text-[#64748B] tabular-nums">
                {unutilizedPct}% remaining
              </div>
            </div>
          </div>

          {/* Stacked Appropriation Bar */}
          <div className="space-y-2">
            <div className="w-full h-3.5 rounded-full bg-slate-100 overflow-hidden flex border border-[#E2E8F0]">
              <div
                className="h-full bg-[#0F2342] transition-all duration-500"
                style={{ width: `${Math.min(100, utilizationPct)}%` }}
                title={`Spent: ${utilizationPct}%`}
              />
              <div
                className="h-full bg-[#B48A3E]/35 transition-all duration-500"
                style={{ width: `${Math.max(0, Math.min(100, unutilizedPct))}%` }}
                title={`Unutilized: ${unutilizedPct}%`}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#64748B]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#0F2342]" />
                Spent ({utilizationPct}%)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#B48A3E]/45 border border-[#B48A3E]/50" />
                Unutilized ({unutilizedPct}%)
              </span>
            </div>
          </div>
        </div>

        {/* Right: Active SLA vs. Overdue Flow */}
        <div className="lg:col-span-5 bg-white rounded-xl border border-[#E2E8F0] shadow-xs p-5 sm:p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-end justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#B48A3E] block">
                  SLA Compliance Flow
                </span>
                <h2 className="text-lg font-serif font-bold text-[#0F2342]">
                  Active vs. Overdue Tickets
                </h2>
              </div>
              <Link
                to="/ledger"
                className="text-xs font-semibold text-[#B48A3E] hover:text-[#0F2342] hover:underline whitespace-nowrap"
              >
                Ledger →
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-lg bg-[#FAF9F6] border border-[#E2E8F0] p-3">
                <div className="text-2xl font-serif font-bold text-[#C27803] tabular-nums">
                  {slaFlow.activeTotal}
                </div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-[#64748B] mt-0.5">
                  Active SLA
                </div>
              </div>
              <div className="rounded-lg bg-rose-50/70 border border-rose-200 p-3">
                <div className="text-2xl font-serif font-bold text-[#B91C1C] tabular-nums">
                  {slaFlow.overdue}
                </div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-rose-700 mt-0.5">
                  Overdue
                </div>
              </div>
              <div className="rounded-lg bg-emerald-50/70 border border-emerald-200 p-3">
                <div className="text-2xl font-serif font-bold text-[#107548] tabular-nums">
                  {slaFlow.resolved}
                </div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-700 mt-0.5">
                  Resolved
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-2">
            <div className="w-full h-3.5 rounded-full bg-slate-100 overflow-hidden flex border border-[#E2E8F0]">
              <div
                className="h-full bg-[#B91C1C] transition-all duration-500"
                style={{ width: `${slaFlow.overduePct}%` }}
                title={`Overdue: ${slaFlow.overdue}`}
              />
              <div
                className="h-full bg-[#C27803] transition-all duration-500"
                style={{ width: `${slaFlow.withinPct}%` }}
                title={`Within SLA: ${slaFlow.withinSla}`}
              />
              <div
                className="h-full bg-[#107548] transition-all duration-500"
                style={{ width: `${slaFlow.resolvedPct}%` }}
                title={`Resolved: ${slaFlow.resolved}`}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#64748B]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#B91C1C]" />
                Overdue ({slaFlow.overduePct}%)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#C27803]" />
                Active ({slaFlow.withinPct}%)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#107548]" />
                Resolved ({slaFlow.resolvedPct}%)
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Jurisdiction & Condition Breakdown (Horizontal Stacked Bars) */}
      <section className="bg-white rounded-xl border border-[#E2E8F0] shadow-xs p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
          <div>
            <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#B48A3E] block">
              Category Distribution
            </span>
            <h2 className="text-lg font-serif font-bold text-[#0F2342]">
              Jurisdiction &amp; Condition Breakdown
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Stacked road health share by highway class — click any row to inspect matching filings in the ledger.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-[#64748B]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#107548]" />
              Healthy (≥75)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#C27803]" />
              Moderate (50–74)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#B91C1C]" />
              Critical (&lt;50)
            </span>
          </div>
        </div>

        {loading ? (
          <div className="space-y-3 animate-pulse">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-slate-100 rounded-lg" />
            ))}
          </div>
        ) : categoryBreakdown.length === 0 ? (
          <div className="py-8 text-center text-xs text-[#64748B] italic">
            No mapped stretches loaded for this jurisdiction.
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0]/80">
            {categoryBreakdown.map((cat) => (
              <Link
                key={cat.code}
                to={`/ledger?class=${encodeURIComponent(cat.code)}`}
                className="py-4 px-2 -mx-2 rounded-lg flex flex-col md:flex-row md:items-center gap-3 md:gap-6 hover:bg-[#FAF9F6] transition-colors group"
              >
                <div className="flex items-center gap-3 md:w-56 shrink-0">
                  <span
                    className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded shrink-0 ${getRoadBadgeStyle(
                      cat.code
                    )}`}
                  >
                    {cat.code}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#0F2342] group-hover:text-[#B48A3E] truncate transition-colors">
                      {cat.label}
                    </div>
                    <div className="text-[11px] font-mono text-[#64748B] tabular-nums">
                      {cat.count} stretch{cat.count === 1 ? '' : 'es'}
                    </div>
                  </div>
                </div>

                {/* Stacked Health Bar */}
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden flex border border-[#E2E8F0]">
                    {cat.healthy > 0 && (
                      <div
                        className="h-full bg-[#107548] transition-all duration-500 ease-out"
                        style={{ width: `${cat.healthyPct}%` }}
                        title={`Healthy: ${cat.healthy}`}
                      />
                    )}
                    {cat.moderate > 0 && (
                      <div
                        className="h-full bg-[#C27803] transition-all duration-500 ease-out"
                        style={{ width: `${cat.moderatePct}%` }}
                        title={`Moderate: ${cat.moderate}`}
                      />
                    )}
                    {cat.critical > 0 && (
                      <div
                        className="h-full bg-[#B91C1C] transition-all duration-500 ease-out"
                        style={{ width: `${cat.criticalPct}%` }}
                        title={`Critical: ${cat.critical}`}
                      />
                    )}
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#64748B] tabular-nums">
                    <span>{cat.healthy} healthy · {cat.moderate} moderate · {cat.critical} critical</span>
                  </div>
                </div>

                <div className="flex items-center justify-between md:justify-end gap-3 md:w-36 shrink-0">
                  <div className="text-right">
                    <div className="text-xs font-mono font-bold text-[#0F2342] tabular-nums">
                      {cat.avgScore} / 100
                    </div>
                    <div className="text-[10px] font-mono text-[#64748B]">Avg RHI</div>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-[#CBD5E1] group-hover:text-[#B48A3E] transition-colors shrink-0" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* 4. Priority Escalations & Repeat-Failure Preview */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Priority Overdue Escalations */}
        <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-xs p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
            <div>
              <h2 className="text-base font-serif font-bold text-[#0F2342] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#B91C1C]" />
                <span>Priority Escalations Preview</span>
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Most urgent unresolved SLA filings ordered by breach urgency
              </p>
            </div>
            <Link
              to="/ledger"
              className="text-xs font-semibold text-[#B48A3E] hover:text-[#0F2342] hover:underline whitespace-nowrap"
            >
              View All →
            </Link>
          </div>

          {priorityEscalations.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#64748B] italic flex flex-col items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[#107548]" />
              <span>All recorded complaints are currently resolved.</span>
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]/80">
              {priorityEscalations.map((c) => (
                <div
                  key={c.id || c.tracking_id}
                  className="py-3.5 flex items-start justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={casePath(c.tracking_id)}
                        className="font-mono font-bold text-xs text-[#0F2342] hover:text-[#B48A3E] hover:underline"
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
                    <div className="text-xs text-[#64748B] truncate">
                      {c.road_id && c.road_name ? (
                        <Link
                          to={roadPath(c.road_id)}
                          className="font-medium text-[#1E293B] hover:text-[#B48A3E] hover:underline"
                        >
                          {c.road_name}
                        </Link>
                      ) : (
                        <span>{c.road_name || 'Assigned Corridor'}</span>
                      )}
                      <span> · {c.routed_authority}</span>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border shrink-0 whitespace-nowrap tabular-nums ${
                      c.sla.overdue
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {c.sla.overdue ? `${c.sla.shortDuration} overdue` : `${c.sla.shortDuration} left`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Repeat-Failure / Lowest-Scoring Stretches */}
        <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-xs p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
            <div>
              <h2 className="text-base font-serif font-bold text-[#0F2342] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#C27803]" />
                <span>Repeat-Failure &amp; Low-Health Stretches</span>
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Lowest Road Health Index stretches linked to responsible contractors
              </p>
            </div>
            <Link
              to="/overview"
              className="text-xs font-semibold text-[#B48A3E] hover:text-[#0F2342] hover:underline whitespace-nowrap"
            >
              Overview →
            </Link>
          </div>

          {repeatFailureRoads.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#64748B] italic">
              No stretches loaded for this jurisdiction.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]/80">
              {repeatFailureRoads.map((road) => {
                const score = Number(road.road_health_score) || 0;
                const tone = getHealthTone(score);
                const defects = road.open_complaints_count ?? (road.complaints?.length || 0);
                return (
                  <div
                    key={road.id}
                    className="py-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1 flex-1">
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
                          className="text-xs sm:text-sm font-semibold text-[#0F2342] hover:text-[#B48A3E] hover:underline truncate"
                        >
                          {road.name}
                        </Link>
                      </div>
                      <div className="text-xs text-[#64748B] flex flex-wrap items-center gap-1.5">
                        <Link
                          to={contractorPath(road.contractor_name)}
                          className="font-medium text-[#1E293B] hover:text-[#B48A3E] hover:underline truncate max-w-[220px]"
                        >
                          {road.contractor_name}
                        </Link>
                        {defects > 0 && (
                          <span className="text-[11px] font-mono text-rose-700">
                            · {defects} active defect{defects === 1 ? '' : 's'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="w-16 hidden sm:block">
                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ease-out ${tone.bar}`}
                            style={{ width: `${Math.min(100, score)}%` }}
                          />
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border tabular-nums whitespace-nowrap ${tone.badge}`}
                      >
                        {score}/100
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 5. Audit Governance & Methodology Band (Bottom Scroll Section) */}
      <section className="space-y-5 pt-2">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-[#E2E8F0] pb-3">
          <div>
            <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#B48A3E] block">
              Audit Governance &amp; Methodology
            </span>
            <h2 className="text-xl font-serif font-bold text-[#0F2342]">
              How RoadWatch Verifies Accountability
            </h2>
          </div>
          <span className="text-xs font-mono text-[#64748B]">
            Statutory framework · FY 2025–2026
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {METHODOLOGY_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="bg-white rounded-xl border border-[#E2E8F0] p-6 shadow-xs space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="w-9 h-9 rounded-lg bg-[#FAF9F6] border border-[#E2E8F0] flex items-center justify-center text-[#0F2342]">
                    <Icon className="w-4 h-4 text-[#B48A3E]" />
                  </div>
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#64748B]">
                    {card.eyebrow}
                  </span>
                </div>
                <h3 className="text-base font-serif font-bold text-[#0F2342]">
                  {card.title}
                </h3>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  {card.description}
                </p>
              </div>
            );
          })}
        </div>

        {/* Bottom Executive Overview CTA Bar */}
        <div className="rounded-xl bg-white border border-[#CBD5E1] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-sm font-serif font-bold text-[#0F2342]">
              Need the full bento audit brief, fiscal benchmarks, and printable one-page report?
            </div>
            <p className="text-xs text-[#64748B]">
              Switch perspectives, run live SLA diagnostics, or export an executive printout.
            </p>
          </div>
          <Link
            to="/overview"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#FAF9F6] hover:bg-[#0F2342] text-[#0F2342] hover:text-white border border-[#0F2342]/30 text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0"
          >
            <span>Open Full Executive Overview →</span>
          </Link>
        </div>

        {/* Sample Audit Dataset Disclaimer Footer */}
        <footer className="pt-4 border-t border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#64748B]">
          <div className="inline-flex items-center gap-2 flex-wrap">
            <span className="font-mono font-bold text-[10px] px-2 py-0.5 rounded bg-[#FAF9F6] border border-[#CBD5E1] text-[#0F2342] uppercase tracking-wide">
              Sample Audit Dataset · OSM / Synthetic Demo Records
            </span>
            <span>
              Road geometry sourced from OpenStreetMap / Bengaluru master CSV; complaints, dates, contacts, and fiscal figures include synthetic demonstration records.
            </span>
          </div>
        </footer>
      </section>
    </div>
  );
}
