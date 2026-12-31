import React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  ExternalLink,
  MapPin,
  Phone,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  DLP_STATUS_BADGES,
  GRADE_BADGES,
  SEVERITY_BADGES,
  STATUS_BADGES,
  casePath,
  contractorPath,
  formatAiConfidence,
  formatCrores,
  formatLakhs,
  getBudgetUtilizationPct,
  getHealthTone,
  getRoadBadgeStyle,
  getSlaInfo,
  isActiveStatus,
  isDemoContact,
  roadPath,
} from '../utils/navigation';
import { FALLBACK_EVIDENCE_FRAME, resolveEvidenceUrl } from '../utils/imageFallback';
import DetectionBadges from './DetectionBadges';

/**
 * Full inline dossier for a single road stretch showing every backend column,
 * full engineer directory, 3-level fiscal integrity, DLP terms, and linked complaints.
 */
export function RoadFullDetailPanel({ road, onFocusMap }) {
  const rhi = Number(road.road_health_score) || 0;
  const tone = getHealthTone(rhi);
  const sanctioned = Number(road.budget_sanctioned) || 0;
  const released = Number(road.budget_released) || 0;
  const spent = Number(road.budget_spent) || 0;
  const unspent = Number(road.budget_unspent) || Math.max(0, released - spent);
  const utilPct = getBudgetUtilizationPct(spent, sanctioned);
  const isOverReleased = released > sanctioned;
  const isFiscalAnomaly = spent > 0.85 * released && rhi < 45;
  const dlpStatus = road.dlp_status || 'N/A';
  const linkedComplaints = Array.isArray(road.complaints) ? road.complaints : [];

  const engineers = [
    { role: 'Executive Engineer (EE)', name: road.executive_engineer, phone: road.ee_contact },
    { role: 'Asst. Exec. Engineer (AEE)', name: road.asst_exec_engineer, phone: road.aee_contact },
    { role: 'Assistant Engineer (AE)', name: road.asst_engineer, phone: road.ae_contact },
  ];

  return (
    <div className="bg-[#FAF9F6] border-t border-[#E2E8F0] px-4 py-4 space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded whitespace-nowrap ${getRoadBadgeStyle(road.road_type)}`}>
              {road.road_type}
            </span>
            <span className="text-[10px] font-mono text-[#64748B] bg-white px-2 py-0.5 rounded border border-[#E2E8F0] tabular-nums">
              DB ID #{road.id}
            </span>
            {road.osm_way_id && (
              <span className="text-[10px] font-mono text-[#64748B] bg-white px-2 py-0.5 rounded border border-[#E2E8F0] tabular-nums">
                Way: {road.osm_way_id}
              </span>
            )}
            {road.road_ref && (
              <span className="text-[10px] font-mono text-[#0F2342] font-bold bg-white px-2 py-0.5 rounded border border-[#CBD5E1]">
                Ref: {road.road_ref}
              </span>
            )}
            <span className="text-[10px] font-mono text-[#64748B]">
              {road.region === 'BLR' ? 'Bengaluru (BLR)' : 'Kothri Kalan (MP)'}
            </span>
          </div>
          <h3 className="text-sm font-serif font-bold text-[#0F2342]">
            {road.name}
          </h3>
          <div className="text-[11px] text-[#64748B] flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span>
              Division: <strong className="text-[#1E293B]">{road.bbmp_division || '—'}</strong>
            </span>
            <span className="font-mono tabular-nums">
              Length: <strong className="text-[#1E293B]">{road.length_km ? `${Number(road.length_km).toFixed(2)} km` : '—'}</strong>
            </span>
            <span>
              Contractor:{' '}
              <Link
                to={contractorPath(road.contractor_name)}
                className="font-semibold text-[#0F2342] hover:text-[#B48A3E] hover:underline"
              >
                {road.contractor_name}
              </Link>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={(e) => onFocusMap(road, e)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-white border border-[#CBD5E1] hover:border-[#B48A3E] text-[#0F2342] text-[11px] font-semibold transition-colors whitespace-nowrap"
          >
            <ExternalLink className="w-3 h-3 text-[#B48A3E]" />
            <span>Map</span>
          </button>
          <Link
            to={roadPath(road.id)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#0F2342] hover:bg-[#162D4F] text-white text-[11px] font-semibold transition-colors whitespace-nowrap"
          >
            <span>Open Profile</span>
            <ArrowRight className="w-3 h-3 text-[#B48A3E]" />
          </Link>
        </div>
      </div>

      {/* 3-Column Full Detail Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Card 1: 3-Level Fiscal Integrity */}
        <div className="bg-white rounded-lg border border-[#E2E8F0] p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F2342]">
              3-Level Budget Integrity
            </span>
            <span className="text-[10px] font-mono text-[#B48A3E] font-bold tabular-nums whitespace-nowrap">
              {utilPct}% util.
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] font-mono tabular-nums">
            <div>
              <span className="text-[9px] uppercase font-sans text-[#64748B] block">Sanctioned</span>
              <span className="font-bold text-[#0F2342] whitespace-nowrap">{formatLakhs(sanctioned)}</span>
            </div>
            <div>
              <span className="text-[9px] uppercase font-sans text-[#64748B] block">Released</span>
              <span className={`font-bold whitespace-nowrap ${isOverReleased ? 'text-rose-700' : 'text-[#0F2342]'}`}>
                {formatLakhs(released)}
              </span>
            </div>
            <div>
              <span className="text-[9px] uppercase font-sans text-[#64748B] block">Spent</span>
              <span className="font-bold text-[#0F2342] whitespace-nowrap">{formatLakhs(spent)}</span>
            </div>
            <div>
              <span className="text-[9px] uppercase font-sans text-[#64748B] block">Unspent</span>
              <span className="font-bold text-[#64748B] whitespace-nowrap">{formatLakhs(unspent)}</span>
            </div>
          </div>
          {(isOverReleased || isFiscalAnomaly) && (
            <div className="p-2 rounded bg-rose-50 border border-rose-200 text-rose-800 text-[10px] flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-600" />
              <span>
                {isOverReleased
                  ? `Released exceeds sanctioned by ₹${(released - sanctioned).toFixed(1)} L.`
                  : `>85% of released funds spent while RHI is ${rhi}/100.`}
              </span>
            </div>
          )}
        </div>

        {/* Card 2: DLP & Maintenance Lifecycle */}
        <div className="bg-white rounded-lg border border-[#E2E8F0] p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F2342] inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#B48A3E]" />
              <span>DLP &amp; Lifecycle</span>
            </span>
            <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border whitespace-nowrap ${DLP_STATUS_BADGES[dlpStatus] || DLP_STATUS_BADGES['N/A']}`}>
              {dlpStatus === 'Breach' ? 'DLP Breach' : dlpStatus}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] font-mono tabular-nums">
            <div>
              <span className="text-[9px] uppercase font-sans text-[#64748B] block">Completion Date</span>
              <span className="text-[#0F2342] font-semibold">{road.completion_date || '—'}</span>
            </div>
            <div>
              <span className="text-[9px] uppercase font-sans text-[#64748B] block">Last Repaired</span>
              <span className="text-[#0F2342] font-semibold">{road.last_repaired_date || '—'}</span>
            </div>
            <div>
              <span className="text-[9px] uppercase font-sans text-[#64748B] block">DLP Period</span>
              <span className="text-[#0F2342] font-semibold">{road.dlp_period || '—'}</span>
            </div>
            <div>
              <span className="text-[9px] uppercase font-sans text-[#64748B] block">DLP Expiry</span>
              <span className={`font-bold ${dlpStatus === 'Breach' ? 'text-rose-700' : dlpStatus === 'Active' ? 'text-[#107548]' : 'text-[#64748B]'}`}>
                {road.dlp_expiry_date || '—'}
              </span>
            </div>
          </div>
          <div className="pt-1 border-t border-slate-100 flex items-center justify-between text-[10px] font-mono tabular-nums">
            <span className="text-[#64748B]">Health Band:</span>
            <span className={`font-bold ${tone.text}`}>{rhi.toFixed(1)}/100 ({tone.shortLabel})</span>
          </div>
        </div>

        {/* Card 3: Full Supervising Engineer Directory */}
        <div className="bg-white rounded-lg border border-[#E2E8F0] p-3.5 space-y-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F2342] inline-flex items-center gap-1">
            <UserCheck className="w-3.5 h-3.5 text-[#B48A3E]" />
            <span>Engineer Directory</span>
          </span>
          <div className="space-y-1.5">
            {engineers.map((eng) => (
              <div
                key={eng.role}
                className="flex items-center justify-between gap-2 text-[11px] bg-[#FAF9F6] px-2 py-1.5 rounded border border-[#E2E8F0]"
              >
                <div className="min-w-0">
                  <span className="text-[9px] text-[#64748B] block leading-tight">{eng.role}</span>
                  <span className="font-semibold text-[#0F2342] truncate block">
                    {eng.name || '—'}
                  </span>
                </div>
                {eng.phone ? (
                  isDemoContact(eng.phone) ? (
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#64748B] break-words shrink-0 tabular-nums">
                      <Phone className="w-3 h-3 text-[#B48A3E] shrink-0" />
                      <span>{eng.phone}</span>
                    </span>
                  ) : (
                    <a
                      href={`tel:${eng.phone}`}
                      className="inline-flex items-center gap-1 font-mono text-[10px] text-[#B48A3E] hover:text-[#0F2342] whitespace-nowrap shrink-0 tabular-nums"
                    >
                      <Phone className="w-3 h-3" />
                      <span>{eng.phone}</span>
                    </a>
                  )
                ) : (
                  <span className="text-[10px] font-mono text-[#94A3B8]">—</span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Linked Complaints List */}
      <div className="bg-white rounded-lg border border-[#E2E8F0] p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F2342]">
            Linked Complaints &amp; Defect History ({linkedComplaints.length})
          </span>
          <span className="text-[10px] font-mono text-[#64748B] tabular-nums">
            {road.active_complaints_count ?? road.open_complaints_count ?? 0} active / {road.total_complaints_count ?? linkedComplaints.length} total
          </span>
        </div>
        {linkedComplaints.length === 0 ? (
          <p className="text-[11px] text-[#64748B] italic">No complaints filed on this corridor.</p>
        ) : (
          <div className="divide-y divide-[#E2E8F0]">
            {linkedComplaints.map((c) => (
              <div key={c.id || c.tracking_id} className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={casePath(c.tracking_id)}
                    className="font-mono font-bold text-[#0F2342] hover:text-[#B48A3E] hover:underline tabular-nums"
                  >
                    {c.tracking_id}
                  </Link>
                  <span className="font-semibold text-[#1E293B]">{c.damage_type}</span>
                  <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold border whitespace-nowrap ${SEVERITY_BADGES[c.severity] || SEVERITY_BADGES.High}`}>
                    {c.severity}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono text-[#64748B] tabular-nums">
                    {c.created_at ? new Date(c.created_at).toLocaleDateString() : ''}
                  </span>
                  <span className={`px-2 py-0.2 rounded-full text-[9px] font-semibold border whitespace-nowrap ${STATUS_BADGES[c.status] || STATUS_BADGES.Open}`}>
                    {c.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Full inline dossier for a contractor showing every backend metric, ALL divisions,
 * ALL assigned road stretches, and ALL unresolved SLA filings.
 */
export function ContractorFullDetailPanel({
  contractor,
  assignedRoads,
  openComplaints,
  onFocusMap,
}) {
  const tone = getHealthTone(contractor.avg_rhi || 0);
  const sanctionedCr = Number(contractor.total_sanctioned_cr) || 0;
  const releasedCr = Number(contractor.total_released_cr) || 0;
  const spentCr = Number(contractor.total_spent_cr) || 0;
  const unspentCr = Math.max(0, releasedCr - spentCr);

  return (
    <div className="bg-[#FAF9F6] border-t border-[#E2E8F0] px-4 py-4 space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border whitespace-nowrap tabular-nums ${GRADE_BADGES[contractor.grade] || GRADE_BADGES.B}`}>
              Grade {contractor.grade} · {Number(contractor.accountability_score || 0).toFixed(1)}/100
            </span>
            <span className="text-[10px] font-mono text-[#64748B] bg-white px-2 py-0.5 rounded border border-[#E2E8F0]">
              slug: {contractor.slug}
            </span>
            {(contractor.regions || []).length > 0 && (
              <span className="text-[10px] font-mono text-[#64748B]">
                Region: {(contractor.regions || []).join(', ')}
              </span>
            )}
          </div>
          <h3 className="text-sm font-serif font-bold text-[#0F2342]">
            {contractor.name}
          </h3>
          <div className="text-[11px] text-[#64748B]">
            All Divisions:{' '}
            <strong className="text-[#1E293B]">
              {(contractor.divisions || []).length > 0
                ? contractor.divisions.join(', ')
                : '—'}
            </strong>
          </div>
        </div>

        <Link
          to={contractorPath(contractor.name)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#0F2342] hover:bg-[#162D4F] text-white text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <span>Open Full Profile</span>
          <ArrowRight className="w-3 h-3 text-[#B48A3E]" />
        </Link>
      </div>

      {/* 3-Column Metrics Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Card 1: Full Portfolio Fiscal Breakdown */}
        <div className="bg-white rounded-lg border border-[#E2E8F0] p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F2342]">
              Portfolio Value (All Stretches)
            </span>
            <span className="text-[10px] font-mono font-bold text-[#B48A3E] tabular-nums whitespace-nowrap">
              {contractor.utilization_pct}% util.
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] font-mono tabular-nums">
            <div>
              <span className="text-[9px] uppercase font-sans text-[#64748B] block">Sanctioned</span>
              <span className="font-bold text-[#0F2342] whitespace-nowrap">{formatCrores(sanctionedCr)}</span>
            </div>
            <div>
              <span className="text-[9px] uppercase font-sans text-[#64748B] block">Released</span>
              <span className="font-bold text-[#0F2342] whitespace-nowrap">{formatCrores(releasedCr)}</span>
            </div>
            <div>
              <span className="text-[9px] uppercase font-sans text-[#64748B] block">Spent</span>
              <span className="font-bold text-[#0F2342] whitespace-nowrap">{formatCrores(spentCr)}</span>
            </div>
            <div>
              <span className="text-[9px] uppercase font-sans text-[#64748B] block">Unspent</span>
              <span className="font-bold text-[#64748B] whitespace-nowrap">{formatCrores(unspentCr)}</span>
            </div>
          </div>
        </div>

        {/* Card 2: Health & Worst Stretch */}
        <div className="bg-white rounded-lg border border-[#E2E8F0] p-3.5 space-y-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F2342] block">
            Health &amp; Scale
          </span>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] font-mono tabular-nums">
            <div>
              <span className="text-[9px] uppercase font-sans text-[#64748B] block">Stretches</span>
              <span className="font-bold text-[#0F2342]">{contractor.stretch_count}</span>
            </div>
            <div>
              <span className="text-[9px] uppercase font-sans text-[#64748B] block">Total Length</span>
              <span className="font-bold text-[#0F2342]">{Number(contractor.total_km || 0).toFixed(2)} km</span>
            </div>
            <div>
              <span className="text-[9px] uppercase font-sans text-[#64748B] block">Avg RHI</span>
              <span className={`font-bold ${tone.text}`}>{Number(contractor.avg_rhi || 0).toFixed(1)}/100</span>
            </div>
            <div>
              <span className="text-[9px] uppercase font-sans text-[#64748B] block">Min RHI</span>
              <span className={`font-bold ${(contractor.min_rhi || 0) < 50 ? 'text-rose-700' : 'text-[#0F2342]'}`}>
                {Number(contractor.min_rhi || 0).toFixed(1)}/100
              </span>
            </div>
          </div>
          {contractor.worst_road && (
            <div className="pt-1 border-t border-slate-100 text-[10px]">
              <span className="text-[#64748B]">Worst stretch: </span>
              <Link
                to={roadPath(contractor.worst_road.id)}
                className="font-semibold text-[#0F2342] hover:text-[#B48A3E] hover:underline"
              >
                {contractor.worst_road.name}
              </Link>
              <span className="font-mono text-rose-700 font-bold ml-1 tabular-nums">
                ({contractor.worst_road.rhi})
              </span>
            </div>
          )}
        </div>

        {/* Card 3: SLA & DLP Compliance */}
        <div className="bg-white rounded-lg border border-[#E2E8F0] p-3.5 space-y-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F2342] block">
            SLA &amp; DLP Accountability
          </span>
          <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
            <div className="bg-[#FAF9F6] rounded p-1.5 border border-[#E2E8F0]">
              <span className="text-[9px] font-sans text-[#64748B] block">Open</span>
              <span className="font-bold text-[#0F2342]">{contractor.open_complaints}</span>
            </div>
            <div className="bg-[#FAF9F6] rounded p-1.5 border border-[#E2E8F0]">
              <span className="text-[9px] font-sans text-[#64748B] block">Critical</span>
              <span className={`font-bold ${contractor.critical_complaints > 0 ? 'text-rose-700' : 'text-[#0F2342]'}`}>
                {contractor.critical_complaints}
              </span>
            </div>
            <div className="bg-[#FAF9F6] rounded p-1.5 border border-[#E2E8F0]">
              <span className="text-[9px] font-sans text-[#64748B] block">Overdue</span>
              <span className={`font-bold ${contractor.overdue_complaints > 0 ? 'text-rose-700' : 'text-[#0F2342]'}`}>
                {contractor.overdue_complaints}
              </span>
            </div>
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono pt-1 border-t border-slate-100 tabular-nums">
            <span className="text-[#107548] font-semibold">
              {contractor.dlp_active_count} active DLP
            </span>
            <span className={contractor.dlp_breach_count > 0 ? 'text-rose-700 font-bold inline-flex items-center gap-1' : 'text-[#64748B]'}>
              {contractor.dlp_breach_count > 0 && <ShieldAlert className="w-3 h-3" />}
              {contractor.dlp_breach_count} DLP breaches
            </span>
          </div>
        </div>
      </div>

      {/* ALL Assigned Road Stretches */}
      <div className="bg-white rounded-lg border border-[#E2E8F0] overflow-hidden">
        <div className="px-3.5 py-2 border-b border-[#E2E8F0] flex items-center justify-between bg-slate-50/70">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F2342]">
            All Assigned Road Stretches ({assignedRoads.length})
          </span>
          <span className="text-[10px] font-mono text-[#64748B]">Sorted lowest RHI first</span>
        </div>
        {assignedRoads.length === 0 ? (
          <p className="p-3 text-[11px] text-[#64748B] italic">No road stretches loaded for this contractor.</p>
        ) : (
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-[#FAF9F6] text-[#64748B] uppercase text-[9px] font-bold sticky top-0 border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2 px-3">Road Name</th>
                  <th className="py-2 px-2">Class / Div</th>
                  <th className="py-2 px-2">km</th>
                  <th className="py-2 px-2">RHI</th>
                  <th className="py-2 px-2">DLP</th>
                  <th className="py-2 px-2">Budget</th>
                  <th className="py-2 px-2">EE / Contact</th>
                  <th className="py-2 px-3 text-right">Map</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {assignedRoads.map((r) => {
                  const rTone = getHealthTone(r.road_health_score || 0);
                  const rDlp = r.dlp_status || 'N/A';
                  return (
                    <tr key={r.id} className="hover:bg-[#FAF9F6]">
                      <td className="py-2 px-3 max-w-[200px]">
                        <Link
                          to={roadPath(r.id)}
                          className="font-semibold text-[#0F2342] hover:text-[#B48A3E] hover:underline truncate block"
                          title={r.name}
                        >
                          {r.name}
                        </Link>
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap">
                        <span className={`text-[9px] font-mono font-bold px-1 py-0.2 rounded mr-1 ${getRoadBadgeStyle(r.road_type)}`}>
                          {r.road_type}
                        </span>
                        <span className="text-[10px] text-[#64748B]">{r.bbmp_division || '—'}</span>
                      </td>
                      <td className="py-2 px-2 font-mono tabular-nums whitespace-nowrap">
                        {r.length_km ? Number(r.length_km).toFixed(2) : '—'}
                      </td>
                      <td className={`py-2 px-2 font-mono font-bold tabular-nums whitespace-nowrap ${rTone.text}`}>
                        {Number(r.road_health_score || 0).toFixed(1)}
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap">
                        <span className={`px-1.5 py-0.2 rounded text-[9px] font-mono font-bold border ${DLP_STATUS_BADGES[rDlp] || DLP_STATUS_BADGES['N/A']}`}>
                          {rDlp === 'Breach' ? 'Breach' : rDlp}
                        </span>
                      </td>
                      <td className="py-2 px-2 font-mono tabular-nums whitespace-nowrap">
                        {formatLakhs(r.budget_spent)} <span className="text-[#94A3B8]">/ {formatLakhs(r.budget_sanctioned)}</span>
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap text-[10px] text-[#64748B]">
                        {r.executive_engineer || '—'}
                        {r.ee_contact ? ` (${r.ee_contact})` : ''}
                      </td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => onFocusMap(r, e)}
                          className="text-[10px] font-mono font-bold text-[#0F2342] hover:text-[#B48A3E]"
                          title="Center on GIS Map"
                        >
                          ↗
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Unresolved SLA Complaints on Contractor's Stretches */}
      {openComplaints.length > 0 && (
        <div className="bg-white rounded-lg border border-[#E2E8F0] p-3.5 space-y-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F2342] block">
            Unresolved SLA Filings ({openComplaints.length})
          </span>
          <div className="divide-y divide-[#E2E8F0]">
            {openComplaints.map((c) => {
              const sla = getSlaInfo(c.sla_deadline);
              return (
                <div key={c.id || c.tracking_id} className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <Link
                      to={casePath(c.tracking_id)}
                      className="font-mono font-bold text-[#0F2342] hover:text-[#B48A3E] hover:underline tabular-nums"
                    >
                      {c.tracking_id}
                    </Link>
                    <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold border whitespace-nowrap ${SEVERITY_BADGES[c.severity] || SEVERITY_BADGES.High}`}>
                      {c.severity}
                    </span>
                    <span className="font-semibold text-[#1E293B]">{c.damage_type}</span>
                    <span className="text-[#64748B] truncate">• {c.road_name}</span>
                  </div>
                  <span className={`inline-flex items-center gap-1 font-mono text-[10px] tabular-nums whitespace-nowrap ${sla.overdue ? 'text-rose-700 font-bold' : 'text-[#64748B]'}`}>
                    <Clock className="w-3 h-3 text-[#B48A3E]" />
                    {sla.text}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Full inline dossier for a single SLA escalation filing.
 */
export function EscalationFullDetailPanel({ complaint, linkedRoad }) {
  const sla = getSlaInfo(complaint.sla_deadline);
  return (
    <div className="bg-[#FAF9F6] border-t border-[#E2E8F0] px-4 py-4 grid grid-cols-1 md:grid-cols-[140px_1fr] gap-4">
      <div className="bg-white rounded-lg border border-[#E2E8F0] overflow-hidden h-28 md:h-full min-h-[100px] flex items-center justify-center">
        <img
          src={resolveEvidenceUrl(complaint.evidence_image_url)}
          alt={`Evidence ${complaint.tracking_id}`}
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = FALLBACK_EVIDENCE_FRAME;
          }}
          className="w-full h-full object-cover"
        />
      </div>
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-bold text-xs text-[#0F2342] tabular-nums">
                {complaint.tracking_id}
              </span>
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${SEVERITY_BADGES[complaint.severity] || SEVERITY_BADGES.High}`}>
                {complaint.severity}
              </span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${STATUS_BADGES[complaint.status] || STATUS_BADGES.Open}`}>
                {complaint.status}
              </span>
              <DetectionBadges
                source={complaint.detection_source}
                needsHumanReview={complaint.needs_human_review}
                isSampleData={complaint.is_sample_data}
                showSample
                compact
              />
            </div>
            <div className="text-[11px] text-[#64748B] mt-1">
              Road:{' '}
              {complaint.road_id ? (
                <Link to={roadPath(complaint.road_id)} className="font-semibold text-[#0F2342] hover:text-[#B48A3E] hover:underline">
                  {complaint.road_name}
                </Link>
              ) : (
                <strong>{complaint.road_name || 'Unmapped'}</strong>
              )}
              {linkedRoad?.contractor_name && (
                <>
                  {' '}• Contractor:{' '}
                  <Link to={contractorPath(linkedRoad.contractor_name)} className="font-semibold text-[#0F2342] hover:text-[#B48A3E] hover:underline">
                    {linkedRoad.contractor_name}
                  </Link>
                </>
              )}
            </div>
          </div>
          <Link
            to={casePath(complaint.tracking_id)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#0F2342] hover:bg-[#162D4F] text-white text-[11px] font-semibold whitespace-nowrap"
          >
            <span>Full Case Details</span>
            <ArrowRight className="w-3 h-3 text-[#B48A3E]" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] bg-white rounded-lg border border-[#E2E8F0] p-3">
          <div>
            <span className="text-[9px] uppercase text-[#64748B] block">Damage / Confidence</span>
            <span className="font-semibold text-[#0F2342]">
              {complaint.damage_type}{' '}
              <span className="font-mono text-[#64748B] tabular-nums">
                ({formatAiConfidence(complaint)})
              </span>
            </span>
          </div>
          <div>
            <span className="text-[9px] uppercase text-[#64748B] block">GPS Coordinates</span>
            <span className="font-mono text-[#0F2342] inline-flex items-center gap-1 tabular-nums">
              <MapPin className="w-3 h-3 text-[#B48A3E] shrink-0" />
              {Number(complaint.latitude || 0).toFixed(4)}, {Number(complaint.longitude || 0).toFixed(4)}
            </span>
          </div>
          <div>
            <span className="text-[9px] uppercase text-[#64748B] block">Filed / Region</span>
            <span className="font-mono text-[#0F2342] tabular-nums">
              {complaint.created_at ? new Date(complaint.created_at).toLocaleDateString() : '—'} · {complaint.region}
            </span>
          </div>
          <div>
            <span className="text-[9px] uppercase text-[#64748B] block">SLA Status</span>
            <span className={`font-mono font-bold tabular-nums ${sla.overdue && isActiveStatus(complaint.status) ? 'text-rose-700' : !isActiveStatus(complaint.status) ? 'text-[#107548]' : 'text-[#0F2342]'}`}>
              {!isActiveStatus(complaint.status) ? 'Closed' : sla.text}
            </span>
          </div>
        </div>

        {complaint.resolution_notes && (
          <div className="text-[11px] bg-emerald-50/60 rounded-lg border border-emerald-200 p-2.5 text-emerald-950">
            <span className="font-semibold">Resolution Notes: </span>
            <span>{complaint.resolution_notes}</span>
          </div>
        )}

        <div className="text-[11px] bg-white rounded-lg border border-[#E2E8F0] p-3 space-y-1">
          <div>
            <span className="text-[#64748B] font-semibold">Routed Authority: </span>
            <span className="text-[#0F2342] font-medium">{complaint.routed_authority}</span>
          </div>
          <div>
            <span className="text-[#64748B] font-semibold">Escalation Path: </span>
            <span className="text-[#1E293B]">{complaint.escalation_path}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
