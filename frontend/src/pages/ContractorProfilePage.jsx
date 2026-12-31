import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import { ArrowRight, ExternalLink, ShieldAlert, Clock } from 'lucide-react';
import { useRoadWatch } from '../context/RoadWatchContext';
import Breadcrumbs from '../components/Breadcrumbs';
import GradeFormulaPopover from '../components/GradeFormulaPopover';
import {
  DLP_STATUS_BADGES,
  GRADE_BADGES,
  SEVERITY_BADGES,
  casePath,
  formatCrores,
  formatLakhs,
  getHealthTone,
  getRoadBadgeStyle,
  getSlaInfo,
  isActiveStatus,
  roadPath,
  slugify,
} from '../utils/navigation';

export default function ContractorProfilePage() {
  const { contractorSlug } = useParams();
  const navigate = useNavigate();
  const {
    roads,
    complaints,
    contractors,
    loading,
    currentRegion,
    setCurrentRegion,
    setSelectedRoad,
  } = useRoadWatch();

  const normalizedSlug = decodeURIComponent(contractorSlug || '').toLowerCase();

  // Direct-link fallback fetched from GET /api/contractors/{slug}
  const [detailData, setDetailData] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const contextContractor = useMemo(
    () => (contractors || []).find((c) => c.slug === normalizedSlug) || null,
    [contractors, normalizedSlug]
  );

  const contextRoads = useMemo(
    () =>
      roads.filter(
        (r) => (r.contractor_slug || slugify(r.contractor_name)) === normalizedSlug
      ),
    [roads, normalizedSlug]
  );

  useEffect(() => {
    let active = true;
    const fetchDetail = async () => {
      try {
        setDetailLoading(true);
        const res = await axios.get(
          `/api/contractors/${encodeURIComponent(normalizedSlug)}?region=${encodeURIComponent(currentRegion)}`
        );
        if (active) setDetailData(res.data);
      } catch {
        // Fallback: try cross-region lookup when user lands directly on a deep link
        if (contextRoads.length === 0) {
          try {
            const globalRes = await axios.get(
              `/api/contractors/${encodeURIComponent(normalizedSlug)}`
            );
            if (active) {
              setDetailData(globalRes.data);
              return;
            }
          } catch {
            // handled by not-found state
          }
        }
        if (active) setDetailData(null);
      } finally {
        if (active) setDetailLoading(false);
      }
    };

    if (normalizedSlug) {
      fetchDetail();
    }
    return () => {
      active = false;
    };
  }, [normalizedSlug, currentRegion, contextRoads.length, complaints]);

  const effectiveProfile = useMemo(() => {
    if (detailData && detailData.slug === normalizedSlug) return detailData;
    if (contextContractor) return contextContractor;
    return null;
  }, [detailData, contextContractor, normalizedSlug]);

  const assignedRoads = useMemo(() => {
    if (detailData && detailData.slug === normalizedSlug && Array.isArray(detailData.roads)) {
      return detailData.roads;
    }
    return contextRoads;
  }, [detailData, normalizedSlug, contextRoads]);

  const openComplaintsList = useMemo(() => {
    if (detailData && detailData.slug === normalizedSlug && Array.isArray(detailData.complaints)) {
      return detailData.complaints;
    }
    const roadIds = new Set(assignedRoads.map((r) => r.id));
    return complaints.filter((c) => roadIds.has(c.road_id) && isActiveStatus(c.status));
  }, [detailData, normalizedSlug, assignedRoads, complaints]);

  const contractorName =
    effectiveProfile?.name ||
    assignedRoads[0]?.contractor_name ||
    normalizedSlug.replace(/-/g, ' ');

  const isLoading = (loading && !effectiveProfile) || (detailLoading && !effectiveProfile && assignedRoads.length === 0);

  if (isLoading) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-pulse">
        <div className="h-3.5 w-64 bg-slate-200 rounded" />
        <div className="space-y-3 pb-6 border-b border-[#E2E8F0]">
          <div className="h-5 w-36 bg-slate-200 rounded" />
          <div className="h-9 w-80 bg-slate-200 rounded" />
        </div>
        <div className="bg-white h-28 rounded-xl border border-[#E2E8F0]" />
        <div className="bg-white h-72 rounded-xl border border-[#E2E8F0]" />
      </div>
    );
  }

  if (assignedRoads.length === 0 && !effectiveProfile) {
    const otherRegion = currentRegion === 'MP' ? 'BLR' : 'MP';
    const otherLabel = otherRegion === 'BLR' ? 'Bengaluru (BBMP)' : 'Kothri Kalan (MP)';
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6 animate-fade-in">
        <Breadcrumbs
          items={[
            { label: 'Portal', to: '/' },
            { label: 'Accountability Ledger', to: '/ledger?tab=contractors' },
            { label: contractorName },
          ]}
        />
        <div className="bg-white p-10 rounded-xl border border-[#E2E8F0] shadow-xs text-center space-y-4">
          <span className="inline-block text-[10px] font-mono font-bold uppercase tracking-widest px-2.5 py-0.5 rounded bg-slate-100 text-[#64748B] border border-[#E2E8F0]">
            Contractor Not Found In Active Jurisdiction
          </span>
          <h1 className="text-2xl font-serif font-bold text-[#0F2342]">
            No assigned stretches in {currentRegion === 'BLR' ? 'Bengaluru (BBMP)' : 'Kothri Kalan (MP)'}
          </h1>
          <p className="text-xs text-[#64748B] max-w-md mx-auto leading-relaxed">
            This contractor may hold contracts in the other supported jurisdiction. Switch regions to inspect their portfolio.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setCurrentRegion(otherRegion)}
              className="px-4 py-2 rounded-lg bg-[#0F2342] hover:bg-[#162D4F] text-white text-xs font-bold uppercase tracking-wider transition-colors"
            >
              Switch to {otherLabel}
            </button>
            <Link
              to="/ledger?tab=contractors"
              className="px-4 py-2 rounded-lg bg-white border border-[#CBD5E1] hover:border-[#B48A3E] text-[#0F2342] text-xs font-bold uppercase tracking-wider transition-colors"
            >
              Back to Contractors
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const avgHealth = effectiveProfile?.avg_rhi ?? 0;
  const totalKm = effectiveProfile?.total_km ?? 0;
  const stretchCount = effectiveProfile?.stretch_count ?? assignedRoads.length;
  const openCount = effectiveProfile?.open_complaints ?? openComplaintsList.length;
  const overdueCount = effectiveProfile?.overdue_complaints ?? 0;
  const dlpBreachCount = effectiveProfile?.dlp_breach_count ?? 0;
  const dlpActiveCount = effectiveProfile?.dlp_active_count ?? 0;
  const grade = effectiveProfile?.grade || 'B';
  const accountabilityScore = effectiveProfile?.accountability_score ?? avgHealth;
  const utilizationPct = effectiveProfile?.utilization_pct ?? 0;

  const spentLabel =
    effectiveProfile?.total_spent_cr != null
      ? formatCrores(effectiveProfile.total_spent_cr)
      : formatLakhs(effectiveProfile?.total_spent_lakhs ?? 0);
  const sanctionedLabel =
    effectiveProfile?.total_sanctioned_cr != null
      ? formatCrores(effectiveProfile.total_sanctioned_cr)
      : formatLakhs(effectiveProfile?.total_sanctioned_lakhs ?? 0);

  const healthTone = getHealthTone(avgHealth);
  const displayRegion =
    effectiveProfile?.regions?.length === 1
      ? effectiveProfile.regions[0] === 'BLR'
        ? 'Bengaluru (BBMP)'
        : 'Kothri Kalan (MP)'
      : currentRegion === 'BLR'
      ? 'Bengaluru (BBMP)'
      : 'Kothri Kalan (MP)';

  const handleOpenMapForRoad = (road) => {
    if (road.region && road.region !== currentRegion) {
      setCurrentRegion(road.region);
    }
    setSelectedRoad(road);
    navigate('/map');
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <Breadcrumbs
        items={[
          { label: 'Portal', to: '/' },
          { label: 'Accountability Ledger', to: '/ledger?tab=contractors' },
          { label: contractorName },
        ]}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E2E8F0]">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-mono font-bold uppercase tracking-widest px-2.5 py-0.5 rounded bg-[#0F2342] text-[#B48A3E]">
              Contractor Profile
            </span>
            <span
              className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border whitespace-nowrap tabular-nums ${
                GRADE_BADGES[grade] || GRADE_BADGES.B
              }`}
            >
              Grade {grade} · {accountabilityScore}/100
            </span>
            <GradeFormulaPopover align="left" />
            <span className="text-xs text-[#64748B] font-mono">{displayRegion}</span>
          </div>
          <h1 className="text-3xl font-serif font-bold text-[#0F2342] tracking-tight">
            {contractorName}
          </h1>
          <p className="text-xs text-[#64748B]">
            Authoritative backend scorecard across {stretchCount}{' '}
            {stretchCount === 1 ? 'stretch' : 'stretches'} ({totalKm} km)
            {effectiveProfile?.divisions?.length
              ? ` · Divisions: ${effectiveProfile.divisions.join(', ')}`
              : ''}
            .
          </p>
        </div>

        {/* Single primary action button */}
        <button
          type="button"
          onClick={() => assignedRoads[0] && handleOpenMapForRoad(assignedRoads[0])}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F2342] hover:bg-[#162D4F] text-white text-xs font-bold uppercase tracking-wider transition-colors shadow-sm shrink-0"
        >
          <span>Inspect on GIS Map</span>
          <ArrowRight className="w-3.5 h-3.5 text-[#B48A3E]" />
        </button>
      </div>

      {/* 4-Column Aggregated KPI Strip */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
          <div className="p-6 space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] block">
              Assigned Portfolio
            </span>
            <div className="text-3xl font-serif font-bold text-[#0F2342] tabular-nums">
              {stretchCount}
            </div>
            <span className="text-xs text-[#64748B] font-mono block tabular-nums">
              {totalKm} km total · {dlpActiveCount} active DLP
            </span>
          </div>

          <div className="p-6 space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] block">
              Portfolio Avg RHI
            </span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-3xl font-serif font-bold text-[#0F2342] tabular-nums">
                {avgHealth}
              </span>
              <span className="text-xs font-semibold text-[#64748B]">/ 100</span>
            </div>
            <span className={`text-xs font-semibold block ${healthTone.text}`}>
              {healthTone.shortLabel}
              {effectiveProfile?.worst_road
                ? ` · Worst: ${effectiveProfile.worst_road.rhi}`
                : ''}
            </span>
          </div>

          <div className="p-6 space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] block">
              Spent / Sanctioned
            </span>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-2xl font-serif font-bold text-[#0F2342] tabular-nums whitespace-nowrap">
                {spentLabel}
              </span>
              <span className="text-xs font-mono text-[#64748B] tabular-nums whitespace-nowrap">
                / {sanctionedLabel}
              </span>
            </div>
            <span className="text-xs text-[#B48A3E] font-semibold font-mono block tabular-nums whitespace-nowrap">
              {utilizationPct}% sanctioned utilized
            </span>
          </div>

          <div className="p-6 space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] block">
              Open SLAs &amp; DLP
            </span>
            <div
              className={`text-3xl font-serif font-bold tabular-nums ${
                openCount > 0 ? 'text-[#B91C1C]' : 'text-[#107548]'
              }`}
            >
              {openCount}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
              <span className={overdueCount > 0 ? 'text-rose-700 font-bold' : 'text-[#64748B]'}>
                {overdueCount} overdue
              </span>
              {dlpBreachCount > 0 && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold whitespace-nowrap">
                  <ShieldAlert className="w-3 h-3" />
                  {dlpBreachCount} DLP Breach
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Assigned Roads Directory */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-xs overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
          <div>
            <h2 className="text-base font-serif font-bold text-[#0F2342]">
              Assigned Road Stretches
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Sorted lowest RHI first. Select any stretch to open its profile, DLP terms, and SLA filings.
            </p>
          </div>
          <span className="text-xs font-mono text-[#64748B] tabular-nums">
            {assignedRoads.length} total
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF9F6] text-[#64748B] font-bold uppercase tracking-wider text-[11px] border-b border-[#E2E8F0]">
              <tr>
                <th className="py-3.5 px-6">Road Stretch</th>
                <th className="py-3.5 px-4">Type &amp; Division</th>
                <th className="py-3.5 px-4">Health Score</th>
                <th className="py-3.5 px-4">DLP Status</th>
                <th className="py-3.5 px-4">Spent / Sanctioned</th>
                <th className="py-3.5 px-4">Open Defects</th>
                <th className="py-3.5 px-6 text-right">Map</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {assignedRoads.map((r) => {
                const tone = getHealthTone(r.road_health_score || 0);
                const dlpStatus = r.dlp_status || 'N/A';
                const activeDefs = r.active_complaints_count ?? r.open_complaints_count ?? 0;
                return (
                  <tr
                    key={r.id}
                    onClick={() => navigate(roadPath(r.id))}
                    className="group cursor-pointer hover:bg-[#FAF9F6] transition-colors"
                  >
                    <td className="py-4 px-6">
                      <Link
                        to={roadPath(r.id)}
                        onClick={(e) => e.stopPropagation()}
                        className="font-semibold text-[#0F2342] group-hover:text-[#B48A3E] hover:underline transition-colors block"
                      >
                        {r.name}
                      </Link>
                      <span className="text-[11px] text-[#64748B] font-mono tabular-nums">
                        {r.length_km ? `${r.length_km} km` : `ID #${r.id}`}
                        {r.dlp_expiry_date ? ` • DLP until ${r.dlp_expiry_date}` : ''}
                      </span>
                    </td>
                    <td className="py-4 px-4">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded whitespace-nowrap ${getRoadBadgeStyle(
                            r.road_type
                          )}`}
                        >
                          {r.road_type}
                        </span>
                        {r.bbmp_division && (
                          <span className="text-[11px] text-[#64748B]">{r.bbmp_division}</span>
                        )}
                      </div>
                    </td>
                    <td className="py-4 px-4 min-w-[155px]">
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-mono tabular-nums">
                          <span className={tone.text}>{tone.shortLabel}</span>
                          <span className="font-bold text-[#0F2342]">
                            {r.road_health_score}/100
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${tone.bar}`}
                            style={{
                              width: `${Math.min(100, Math.max(0, r.road_health_score || 0))}%`,
                            }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold border whitespace-nowrap ${
                          DLP_STATUS_BADGES[dlpStatus] || DLP_STATUS_BADGES['N/A']
                        }`}
                      >
                        {dlpStatus === 'Breach' ? 'DLP Breach' : dlpStatus}
                      </span>
                    </td>
                    <td className="py-4 px-4 font-mono tabular-nums whitespace-nowrap">
                      <div className="text-[#0F2342] font-semibold">
                        {formatLakhs(r.budget_spent)}
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        of {formatLakhs(r.budget_sanctioned)}
                      </div>
                    </td>
                    <td className="py-4 px-4 font-mono tabular-nums">
                      <span
                        className={
                          activeDefs > 0 ? 'text-[#B91C1C] font-bold' : 'text-[#64748B]'
                        }
                      >
                        {activeDefs}
                      </span>
                    </td>
                    <td className="py-4 px-6 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenMapForRoad(r);
                        }}
                        title="Locate on GIS Map"
                        className="inline-flex items-center gap-1 text-[11px] text-[#64748B] hover:text-[#B48A3E] font-semibold transition-colors whitespace-nowrap"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Open Complaints List (synced from backend detail) */}
      {openComplaintsList.length > 0 && (
        <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
            <div>
              <h2 className="text-base font-serif font-bold text-[#0F2342]">
                Unresolved SLA Filings
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Active defects assigned to this contractor’s stretches
              </p>
            </div>
            <span className="text-xs font-mono text-[#B91C1C] font-bold tabular-nums">
              {openComplaintsList.length} open
            </span>
          </div>
          <div className="divide-y divide-[#E2E8F0]">
            {openComplaintsList.map((c) => {
              const sla = getSlaInfo(c.sla_deadline);
              return (
                <Link
                  key={c.id || c.tracking_id}
                  to={casePath(c.tracking_id)}
                  className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FAF9F6] transition-colors text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <span className="font-mono font-bold text-[#0F2342] tabular-nums">
                      {c.tracking_id}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border whitespace-nowrap ${
                        SEVERITY_BADGES[c.severity] || SEVERITY_BADGES.High
                      }`}
                    >
                      {c.severity}
                    </span>
                    <span className="font-semibold text-[#1E293B]">{c.damage_type}</span>
                    <span className="text-[#64748B] truncate">• {c.road_name}</span>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums shrink-0">
                    <Clock className="w-3.5 h-3.5 text-[#B48A3E]" />
                    <span className={sla.overdue ? 'text-rose-700 font-bold' : 'text-[#64748B]'}>
                      {sla.text}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
