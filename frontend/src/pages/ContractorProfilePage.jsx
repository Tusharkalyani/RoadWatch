import React, { useMemo } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, ExternalLink } from 'lucide-react';
import { useRoadWatch } from '../context/RoadWatchContext';
import Breadcrumbs from '../components/Breadcrumbs';
import {
  formatLakhs,
  getHealthTone,
  getRoadBadgeStyle,
  roadPath,
  slugify,
} from '../utils/navigation';

export default function ContractorProfilePage() {
  const { contractorSlug } = useParams();
  const navigate = useNavigate();
  const {
    roads,
    complaints,
    loading,
    currentRegion,
    setCurrentRegion,
    setSelectedRoad,
  } = useRoadWatch();

  const normalizedSlug = decodeURIComponent(contractorSlug || '').toLowerCase();

  const assignedRoads = useMemo(
    () => roads.filter((r) => slugify(r.contractor_name) === normalizedSlug),
    [roads, normalizedSlug]
  );

  const contractorName = assignedRoads[0]?.contractor_name || normalizedSlug.replace(/-/g, ' ');

  const summary = useMemo(() => {
    if (assignedRoads.length === 0) {
      return { avgHealth: 0, sanctioned: 0, spent: 0, released: 0, openComplaints: 0 };
    }
    const roadIds = new Set(assignedRoads.map((r) => r.id));
    const avgHealth =
      Math.round(
        (assignedRoads.reduce((sum, r) => sum + (Number(r.road_health_score) || 0), 0) /
          assignedRoads.length) *
          10
      ) / 10;
    const sanctioned = assignedRoads.reduce((sum, r) => sum + (Number(r.budget_sanctioned) || 0), 0);
    const released = assignedRoads.reduce((sum, r) => sum + (Number(r.budget_released) || 0), 0);
    const spent = assignedRoads.reduce((sum, r) => sum + (Number(r.budget_spent) || 0), 0);

    const openFromComplaints = complaints.filter(
      (c) => roadIds.has(c.road_id) && c.status !== 'Resolved'
    ).length;
    const openFromRoads = assignedRoads.reduce(
      (sum, r) => sum + (Number(r.open_complaints_count) || 0),
      0
    );

    return {
      avgHealth,
      sanctioned,
      released,
      spent,
      openComplaints: Math.max(openFromComplaints, openFromRoads),
    };
  }, [assignedRoads, complaints]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-pulse">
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

  if (assignedRoads.length === 0) {
    const otherRegion = currentRegion === 'MP' ? 'BLR' : 'MP';
    const otherLabel = otherRegion === 'BLR' ? 'Bengaluru (BBMP)' : 'Kothri Kalan (MP)';
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6 animate-fade-in">
        <Breadcrumbs
          items={[
            { label: 'Portal', to: '/' },
            { label: 'Accountability Ledger', to: '/ledger' },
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
              to="/ledger"
              className="px-4 py-2 rounded-lg bg-white border border-[#CBD5E1] hover:border-[#B48A3E] text-[#0F2342] text-xs font-bold uppercase tracking-wider transition-colors"
            >
              Back to Ledger
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const healthTone = getHealthTone(summary.avgHealth);
  const utilizationPct =
    summary.sanctioned > 0 ? ((summary.spent / summary.sanctioned) * 100).toFixed(1) : '0.0';

  const handleOpenMapForFirstRoad = () => {
    setSelectedRoad(assignedRoads[0]);
    navigate('/map');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-fade-in">
      <Breadcrumbs
        items={[
          { label: 'Portal', to: '/' },
          { label: 'Accountability Ledger', to: '/ledger' },
          { label: contractorName },
        ]}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E2E8F0]">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono font-bold uppercase tracking-widest px-2.5 py-0.5 rounded bg-[#0F2342] text-[#B48A3E]">
              Contractor Profile
            </span>
            <span className="text-xs text-[#64748B] font-mono">
              {currentRegion === 'BLR' ? 'Bengaluru (BBMP)' : 'Kothri Kalan (MP)'}
            </span>
          </div>
          <h1 className="text-3xl font-serif font-bold text-[#0F2342] tracking-tight">
            {contractorName}
          </h1>
          <p className="text-xs text-[#64748B]">
            Aggregated infrastructure performance, public appropriations, and open defect liability filings across {assignedRoads.length} assigned {assignedRoads.length === 1 ? 'stretch' : 'stretches'}.
          </p>
        </div>

        {/* Single primary action button */}
        <button
          type="button"
          onClick={handleOpenMapForFirstRoad}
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
              Assigned Stretches
            </span>
            <div className="text-3xl font-serif font-bold text-[#0F2342] tabular-nums">
              {assignedRoads.length}
            </div>
            <span className="text-xs text-[#64748B] block">
              Active audit corridors
            </span>
          </div>

          <div className="p-6 space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] block">
              Average Road Health
            </span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-3xl font-serif font-bold text-[#0F2342] tabular-nums">
                {summary.avgHealth}
              </span>
              <span className="text-xs font-semibold text-[#64748B]">/ 100</span>
            </div>
            <span className={`text-xs font-semibold block ${healthTone.text}`}>
              {healthTone.shortLabel} portfolio average
            </span>
          </div>

          <div className="p-6 space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] block">
              Sanctioned / Spent
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-serif font-bold text-[#0F2342] tabular-nums">
                {formatLakhs(summary.spent)}
              </span>
              <span className="text-xs font-mono text-[#64748B] tabular-nums">
                / {formatLakhs(summary.sanctioned)}
              </span>
            </div>
            <span className="text-xs text-[#B48A3E] font-semibold font-mono block tabular-nums">
              {utilizationPct}% sanctioned utilized
            </span>
          </div>

          <div className="p-6 space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] block">
              Open Complaints
            </span>
            <div className={`text-3xl font-serif font-bold tabular-nums ${summary.openComplaints > 0 ? 'text-[#B91C1C]' : 'text-[#107548]'}`}>
              {summary.openComplaints}
            </div>
            <span className="text-xs text-[#64748B] block">
              Unresolved SLA obligations
            </span>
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
              Select any stretch to open its dedicated profile, DLP terms, and SLA filings
            </p>
          </div>
          <span className="text-xs font-mono text-[#64748B]">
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
                <th className="py-3.5 px-4">Sanctioned / Spent</th>
                <th className="py-3.5 px-4">Open Defects</th>
                <th className="py-3.5 px-6 text-right">Map</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {assignedRoads.map((r) => {
                const tone = getHealthTone(r.road_health_score || 0);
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
                        <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${getRoadBadgeStyle(r.road_type)}`}>
                          {r.road_type}
                        </span>
                        {r.bbmp_division && (
                          <span className="text-[11px] text-[#64748B]">{r.bbmp_division}</span>
                        )}
                      </div>
                    </td>
                    <td className="py-4 px-4 min-w-[160px]">
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-mono tabular-nums">
                          <span className={tone.text}>{tone.shortLabel}</span>
                          <span className="font-bold text-[#0F2342]">{r.road_health_score}/100</span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${Math.min(100, Math.max(0, r.road_health_score || 0))}%` }} />
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-4 font-mono tabular-nums">
                      <div className="text-[#0F2342] font-semibold">{formatLakhs(r.budget_spent)}</div>
                      <div className="text-[11px] text-[#64748B]">of {formatLakhs(r.budget_sanctioned)}</div>
                    </td>
                    <td className="py-4 px-4 font-mono tabular-nums">
                      <span className={r.open_complaints_count > 0 ? 'text-[#B91C1C] font-bold' : 'text-[#64748B]'}>
                        {r.open_complaints_count ?? 0}
                      </span>
                    </td>
                    <td className="py-4 px-6 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedRoad(r);
                          navigate('/map');
                        }}
                        title="Locate on GIS Map"
                        className="inline-flex items-center gap-1 text-[11px] text-[#64748B] hover:text-[#B48A3E] font-semibold transition-colors"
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
    </div>
  );
}
