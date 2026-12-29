import React, { useMemo } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle,
  Clock,
  DollarSign,
  MapPin,
  Phone,
  PlusCircle,
  Shield,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useRoadWatch } from '../context/RoadWatchContext';
import Breadcrumbs from '../components/Breadcrumbs';
import {
  casePath,
  contractorPath,
  formatLakhs,
  getHealthTone,
  getRoadBadgeStyle,
  getSlaInfo,
  SEVERITY_BADGES,
  slugify,
  STATUS_BADGES,
} from '../utils/navigation';

export default function RoadProfilePage() {
  const { roadId } = useParams();
  const navigate = useNavigate();
  const {
    roads,
    complaints,
    loading,
    currentRegion,
    setCurrentRegion,
    setSelectedRoad,
    setPrefilledRoadForInspect,
  } = useRoadWatch();

  const road = useMemo(() => {
    if (!roadId) return null;
    const decoded = decodeURIComponent(roadId);
    return (
      roads.find((r) => String(r.id) === decoded) ||
      roads.find((r) => slugify(r.name) === decoded.toLowerCase()) ||
      null
    );
  }, [roads, roadId]);

  const associatedComplaints = useMemo(() => {
    if (!road) return [];
    const fromContext = complaints.filter((c) => c.road_id === road.id);
    if (fromContext.length > 0) return fromContext;
    return road.complaints || [];
  }, [road, complaints]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-pulse">
        <div className="h-3.5 w-64 bg-slate-200 rounded" />
        <div className="space-y-3 pb-6 border-b border-[#E2E8F0]">
          <div className="h-5 w-40 bg-slate-200 rounded" />
          <div className="h-9 w-80 bg-slate-200 rounded" />
          <div className="h-4 w-56 bg-slate-100 rounded" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-white h-28 rounded-xl border border-[#E2E8F0]" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white h-72 rounded-xl border border-[#E2E8F0]" />
          <div className="lg:col-span-5 bg-white h-72 rounded-xl border border-[#E2E8F0]" />
        </div>
      </div>
    );
  }

  if (!road) {
    const otherRegion = currentRegion === 'MP' ? 'BLR' : 'MP';
    const otherLabel = otherRegion === 'BLR' ? 'Bengaluru (BBMP)' : 'Kothri Kalan (MP)';
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6 animate-fade-in">
        <Breadcrumbs
          items={[
            { label: 'Portal', to: '/' },
            { label: 'Accountability Ledger', to: '/ledger' },
            { label: `Road ${roadId}` },
          ]}
        />
        <div className="bg-white p-10 rounded-xl border border-[#E2E8F0] shadow-xs text-center space-y-4">
          <span className="inline-block text-[10px] font-mono font-bold uppercase tracking-widest px-2.5 py-0.5 rounded bg-slate-100 text-[#64748B] border border-[#E2E8F0]">
            Record Not In Active Jurisdiction
          </span>
          <h1 className="text-2xl font-serif font-bold text-[#0F2342]">
            Road stretch not found in {currentRegion === 'BLR' ? 'Bengaluru (BBMP)' : 'Kothri Kalan (MP)'}
          </h1>
          <p className="text-xs text-[#64748B] max-w-md mx-auto leading-relaxed">
            This road ID may belong to the other jurisdiction or fall outside the currently loaded corridor list.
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
              to="/overview"
              className="px-4 py-2 rounded-lg bg-white border border-[#CBD5E1] hover:border-[#B48A3E] text-[#0F2342] text-xs font-bold uppercase tracking-wider transition-colors"
            >
              Return to Overview
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const healthScore = road.road_health_score || 0;
  const healthTone = getHealthTone(healthScore);
  const sanctioned = road.budget_sanctioned || 0;
  const released = road.budget_released || 0;
  const spent = road.budget_spent || 0;
  const unspent = road.budget_unspent ?? Math.max(0, released - spent);
  const maxBudget = Math.max(sanctioned, released, spent, 1);
  const isOverReleased = released > sanctioned;
  const overReleaseDiff = (released - sanctioned).toFixed(1);
  const isFiscalIrregularity = spent > 0.85 * released && healthScore < 45;
  const utilizationPct = released > 0 ? ((spent / released) * 100).toFixed(1) : '0.0';

  const handleLocateOnMap = () => {
    setSelectedRoad(road);
    navigate('/map');
  };

  const handleInspectStretch = () => {
    setPrefilledRoadForInspect(road);
    navigate('/inspect');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-fade-in">
      <Breadcrumbs
        items={[
          { label: 'Portal', to: '/' },
          { label: 'Accountability Ledger', to: '/ledger' },
          { label: road.name },
        ]}
      />

      {/* Editorial Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E2E8F0]">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${getRoadBadgeStyle(road.road_type)}`}>
              {road.road_type} Highway
            </span>
            {road.road_ref && (
              <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-white text-[#0F2342] border border-[#E2E8F0]">
                {road.road_ref}
              </span>
            )}
            {road.bbmp_division && (
              <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-[#FDF8EE] text-[#B48A3E] border border-[#B48A3E]/30">
                {road.bbmp_division} Division
              </span>
            )}
            <span className="text-xs text-[#64748B] font-mono">
              {road.region === 'BLR' ? 'Bengaluru (BBMP)' : 'Kothri Kalan (MP)'}
            </span>
          </div>

          <h1 className="text-3xl font-serif font-bold text-[#0F2342] tracking-tight">
            {road.name}
          </h1>

          <div className="text-xs text-[#64748B] flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              Contractor:{' '}
              <Link
                to={contractorPath(road.contractor_name)}
                className="font-semibold text-[#0F2342] hover:text-[#B48A3E] hover:underline transition-colors"
              >
                {road.contractor_name}
              </Link>
            </span>
            {road.osm_way_id && (
              <span className="font-mono text-[11px]">• Way ID: {road.osm_way_id}</span>
            )}
            {road.length_km ? (
              <span className="font-mono text-[11px] tabular-nums">• Length: {road.length_km} km</span>
            ) : null}
          </div>
        </div>

        {/* Single primary action button */}
        <button
          type="button"
          onClick={handleLocateOnMap}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F2342] hover:bg-[#162D4F] text-white text-xs font-bold uppercase tracking-wider transition-colors shadow-sm shrink-0"
        >
          <MapPin className="w-4 h-4 text-[#B48A3E]" />
          <span>Locate on GIS Map</span>
        </button>
      </div>

      {/* 4-Column Snapshot Strip */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
          <div className="p-6 space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] block">
              Road Health Score
            </span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-3xl font-serif font-bold text-[#0F2342] tabular-nums">
                {healthScore}
              </span>
              <span className="text-xs font-semibold text-[#64748B]">/ 100</span>
            </div>
            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div className={`h-full rounded-full ${healthTone.bar}`} style={{ width: `${Math.min(100, Math.max(0, healthScore))}%` }} />
            </div>
          </div>

          <div className="p-6 space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] block">
              Mapped Length
            </span>
            <div className="text-3xl font-serif font-bold text-[#0F2342] tabular-nums">
              {road.length_km ? `${road.length_km}` : '—'}
              {road.length_km ? <span className="text-sm font-sans font-semibold text-[#64748B] ml-1">km</span> : null}
            </div>
            <span className="text-xs text-[#64748B] block">
              {road.coordinates?.length || 0} polyline vertices
            </span>
          </div>

          <div className="p-6 space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] block">
              Sanctioned / Spent
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-serif font-bold text-[#0F2342] tabular-nums">
                {formatLakhs(spent)}
              </span>
              <span className="text-xs font-mono text-[#64748B] tabular-nums">
                / {formatLakhs(sanctioned)}
              </span>
            </div>
            <span className="text-xs text-[#B48A3E] font-semibold font-mono block tabular-nums">
              {utilizationPct}% of released utilized
            </span>
          </div>

          <div className="p-6 space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] block">
              Associated SLA Filings
            </span>
            <div className="text-3xl font-serif font-bold text-[#0F2342] tabular-nums">
              {associatedComplaints.length}
            </div>
            <span className={`text-xs font-semibold block ${healthTone.text}`}>
              {healthTone.label}
            </span>
          </div>
        </div>
      </div>

      {/* Main Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left: Budget & Complaints */}
        <div className="lg:col-span-7 space-y-6">
          {/* 3-Level Fiscal Integrity */}
          <div className="bg-white p-6 rounded-xl border border-[#E2E8F0] shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <h2 className="text-base font-serif font-bold text-[#0F2342] flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-[#B48A3E]" />
                3-Level Fiscal Budget Integrity
              </h2>
              <span className="text-[11px] font-mono text-[#64748B]">INR (Lakhs / Cr)</span>
            </div>

            {isOverReleased && (
              <div className="p-3 rounded bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="font-bold">AUDIT IRREGULARITY:</strong> Released grant ({formatLakhs(released)}) exceeds sanctioned appropriation ({formatLakhs(sanctioned)}) by ₹{overReleaseDiff} Lakhs without cabinet revision.
                </div>
              </div>
            )}

            {isFiscalIrregularity && !isOverReleased && (
              <div className="p-3 rounded bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="font-bold">EXPENDITURE ANOMALY:</strong> Over 85% of released funds spent ({formatLakhs(spent)}), yet road health remains severely distressed ({healthScore}/100).
                </div>
              </div>
            )}

            <div className="space-y-3">
              <div className="space-y-1">
                <div className="flex justify-between text-xs font-medium">
                  <span className="text-[#64748B]">1. Sanctioned Appropriation</span>
                  <span className="font-mono text-[#0F2342] font-semibold tabular-nums">{formatLakhs(sanctioned)}</span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-slate-400 rounded-full" style={{ width: `${Math.min(100, (sanctioned / maxBudget) * 100)}%` }} />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs font-medium">
                  <span className="text-[#64748B]">2. Released to Authority</span>
                  <span className={`font-mono font-semibold tabular-nums ${isOverReleased ? 'text-rose-700 font-bold' : 'text-[#0F2342]'}`}>
                    {formatLakhs(released)}
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${isOverReleased ? 'bg-rose-600' : 'bg-[#0F2342]'}`}
                    style={{ width: `${Math.min(100, (released / maxBudget) * 100)}%` }}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs font-medium">
                  <span className="text-[#64748B]">3. Invoiced by Contractor</span>
                  <span className="font-mono text-[#0F2342] font-semibold tabular-nums">{formatLakhs(spent)}</span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-[#B48A3E] rounded-full" style={{ width: `${Math.min(100, (spent / maxBudget) * 100)}%` }} />
                </div>
              </div>
            </div>

            <div className="text-[11px] text-[#64748B] flex justify-between pt-2 font-mono tabular-nums border-t border-slate-100">
              <span>Utilization: {utilizationPct}%</span>
              <span>Unspent Balance: {formatLakhs(unspent)}</span>
            </div>
          </div>

          {/* Associated SLA Complaints */}
          <div className="bg-white p-6 rounded-xl border border-[#E2E8F0] shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <div>
                <h2 className="text-base font-serif font-bold text-[#0F2342]">
                  Associated SLA Complaints ({associatedComplaints.length})
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Select any tracking ID to inspect the complete case dossier and evidence frame
                </p>
              </div>
              <button
                type="button"
                onClick={handleInspectStretch}
                className="text-xs text-[#B48A3E] hover:text-[#0F2342] font-semibold flex items-center gap-1 transition-colors"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Report Defect</span>
              </button>
            </div>

            {associatedComplaints.length === 0 ? (
              <p className="text-xs text-[#64748B] italic py-4">
                No SLA complaints currently recorded for this corridor.
              </p>
            ) : (
              <div className="divide-y divide-[#E2E8F0]/80">
                {associatedComplaints.map((c) => {
                  const sla = getSlaInfo(c.sla_deadline);
                  return (
                    <Link
                      key={c.id || c.tracking_id}
                      to={casePath(c.tracking_id)}
                      className="py-3.5 px-2 -mx-2 rounded flex items-center justify-between gap-4 hover:bg-[#FAF9F6] group transition-colors"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-xs text-[#0F2342] group-hover:text-[#B48A3E] transition-colors">
                            {c.tracking_id}
                          </span>
                          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${SEVERITY_BADGES[c.severity] || SEVERITY_BADGES.High}`}>
                            {c.severity}
                          </span>
                          <span className="text-xs font-semibold text-[#1E293B]">
                            {c.damage_type}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-[#64748B] tabular-nums">
                          {c.routed_authority && <span className="font-sans truncate max-w-[260px]">{c.routed_authority}</span>}
                          {c.sla_deadline && (
                            <span className={`inline-flex items-center gap-1 ${sla.overdue ? 'text-rose-600 font-bold' : ''}`}>
                              <Clock className="w-3 h-3 text-[#B48A3E]" />
                              {sla.text}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-semibold border ${STATUS_BADGES[c.status] || STATUS_BADGES.Open}`}>
                          {c.status}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#B48A3E] group-hover:translate-x-0.5 transition-transform" />
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Contractor, DLP & Supervising Engineers */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white p-6 rounded-xl border border-[#E2E8F0] shadow-xs space-y-4">
            <div className="pb-3 border-b border-[#E2E8F0]">
              <h2 className="text-base font-serif font-bold text-[#0F2342] flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#B48A3E]" />
                Contractor &amp; Engineering Oversight
              </h2>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">
                Assigned Infrastructure Contractor
              </span>
              <Link
                to={contractorPath(road.contractor_name)}
                className="inline-flex items-center gap-1.5 text-sm font-serif font-bold text-[#0F2342] hover:text-[#B48A3E] hover:underline transition-colors"
              >
                <span>{road.contractor_name}</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#B48A3E]" />
              </Link>
            </div>

            {(road.executive_engineer || road.asst_exec_engineer || road.asst_engineer) && (
              <div className="pt-3 border-t border-[#E2E8F0] space-y-2.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5 text-[#B48A3E]" />
                  Supervising Public Engineers
                </span>

                {[
                  { role: 'Executive Engineer', name: road.executive_engineer, phone: road.ee_contact },
                  { role: 'Assistant Executive Engineer', name: road.asst_exec_engineer, phone: road.aee_contact },
                  { role: 'Assistant Engineer', name: road.asst_engineer, phone: road.ae_contact },
                ]
                  .filter((eng) => eng.name)
                  .map((eng) => (
                    <div
                      key={eng.role}
                      className="flex items-center justify-between gap-2 text-xs bg-[#FAF9F6] p-3 rounded border border-[#E2E8F0]"
                    >
                      <div>
                        <span className="text-[#64748B] text-[10px] block font-medium">{eng.role}</span>
                        <span className="font-semibold text-[#0F2342]">{eng.name}</span>
                      </div>
                      {eng.phone && (
                        <a
                          href={`tel:${eng.phone}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white text-[#B48A3E] hover:text-[#0F2342] border border-[#E2E8F0] font-mono text-[11px]"
                        >
                          <Phone className="w-3 h-3" />
                          <span>{eng.phone}</span>
                        </a>
                      )}
                    </div>
                  ))}
              </div>
            )}
          </div>

          {road.dlp_expiry_date && (
            <div className="bg-white p-6 rounded-xl border border-[#E2E8F0] shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#0F2342] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#B48A3E]" />
                  Defect Liability Period (DLP)
                </span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-[#0F2342] border border-[#CBD5E1]">
                  {road.dlp_period || '3 Years'}
                </span>
              </div>
              <div className="text-xs text-[#1E293B]">
                Handover: <span className="font-mono text-[#0F2342]">{road.completion_date || 'N/A'}</span> • Expiry:{' '}
                <span className="font-mono text-[#B48A3E] font-bold">{road.dlp_expiry_date}</span>
              </div>
              <div className="p-3 rounded bg-[#FDF8EE] border border-[#B48A3E]/30 text-[#0F2342] text-xs flex items-start gap-2">
                <CheckCircle className="w-4 h-4 text-[#B48A3E] shrink-0 mt-0.5" />
                <span>
                  Statutory rectification accountability record under Clause 34 for{' '}
                  <strong>{road.contractor_name}</strong>.
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
