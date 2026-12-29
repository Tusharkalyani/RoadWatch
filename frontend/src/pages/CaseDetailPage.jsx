import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowRight,
  Clock,
  Maximize2,
  UserCheck,
} from 'lucide-react';
import { useRoadWatch } from '../context/RoadWatchContext';
import Breadcrumbs from '../components/Breadcrumbs';
import EvidenceModal from '../components/EvidenceModal';
import { FALLBACK_EVIDENCE_FRAME, resolveEvidenceUrl } from '../utils/imageFallback';
import {
  contractorPath,
  getSlaInfo,
  roadPath,
  SEVERITY_BADGES,
  STATUS_BADGES,
} from '../utils/navigation';

export default function CaseDetailPage() {
  const { ticketId } = useParams();
  const {
    complaints,
    roads,
    loading,
    currentRegion,
    setCurrentRegion,
    updateComplaintStatus,
    refreshData,
  } = useRoadWatch();

  const [zoomOpen, setZoomOpen] = useState(false);
  const [updating, setUpdating] = useState(false);

  const decodedTicket = decodeURIComponent(ticketId || '');

  const complaint = useMemo(
    () =>
      complaints.find(
        (c) =>
          String(c.tracking_id).toLowerCase() === decodedTicket.toLowerCase() ||
          String(c.id) === decodedTicket
      ) || null,
    [complaints, decodedTicket]
  );

  const linkedRoad = useMemo(() => {
    if (!complaint?.road_id) return null;
    return roads.find((r) => r.id === complaint.road_id) || null;
  }, [roads, complaint]);

  const handleStatusChange = async (newStatus) => {
    if (!complaint || complaint.status === newStatus) return;
    try {
      setUpdating(true);
      await updateComplaintStatus(complaint.id, newStatus);
    } finally {
      setUpdating(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-pulse">
        <div className="h-3.5 w-64 bg-slate-200 rounded" />
        <div className="space-y-3 pb-6 border-b border-[#E2E8F0]">
          <div className="h-5 w-44 bg-slate-200 rounded" />
          <div className="h-9 w-72 bg-slate-200 rounded" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-6 bg-white h-96 rounded-xl border border-[#E2E8F0]" />
          <div className="lg:col-span-6 bg-white h-96 rounded-xl border border-[#E2E8F0]" />
        </div>
      </div>
    );
  }

  if (!complaint) {
    const otherRegion = currentRegion === 'MP' ? 'BLR' : 'MP';
    const otherLabel = otherRegion === 'BLR' ? 'Bengaluru (BBMP)' : 'Kothri Kalan (MP)';
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6 animate-fade-in">
        <Breadcrumbs
          items={[
            { label: 'Portal', to: '/' },
            { label: 'Accountability Ledger', to: '/ledger' },
            { label: decodedTicket || 'Case' },
          ]}
        />
        <div className="bg-white p-10 rounded-xl border border-[#E2E8F0] shadow-xs text-center space-y-4">
          <span className="inline-block text-[10px] font-mono font-bold uppercase tracking-widest px-2.5 py-0.5 rounded bg-slate-100 text-[#64748B] border border-[#E2E8F0]">
            Case Not Found In Active Jurisdiction
          </span>
          <h1 className="text-2xl font-serif font-bold text-[#0F2342]">
            Ticket {decodedTicket} not found in {currentRegion === 'BLR' ? 'Bengaluru (BBMP)' : 'Kothri Kalan (MP)'}
          </h1>
          <p className="text-xs text-[#64748B] max-w-md mx-auto leading-relaxed">
            This audit filing may belong to the other region. Switch jurisdictions or return to the Accountability Ledger.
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

  const sla = getSlaInfo(complaint.sla_deadline);
  const latDisplay = (Number(complaint.latitude) || 0).toFixed(4);
  const lngDisplay = (Number(complaint.longitude) || 0).toFixed(4);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 animate-fade-in">
      <Breadcrumbs
        items={[
          { label: 'Portal', to: '/' },
          { label: 'Accountability Ledger', to: '/ledger' },
          { label: complaint.tracking_id },
        ]}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E2E8F0]">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs px-2.5 py-0.5 rounded bg-[#0F2342] text-[#B48A3E] font-bold">
              {complaint.tracking_id}
            </span>
            <span className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${SEVERITY_BADGES[complaint.severity] || SEVERITY_BADGES.High}`}>
              {complaint.severity} Hazard
            </span>
            <span className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ${STATUS_BADGES[complaint.status] || STATUS_BADGES.Open}`}>
              {complaint.status}
            </span>
          </div>

          <h1 className="text-3xl font-serif font-bold text-[#0F2342] tracking-tight">
            {complaint.damage_type} — Case Dossier
          </h1>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#64748B]">
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              <Clock className="w-3.5 h-3.5 text-[#B48A3E]" />
              <span className={sla.overdue ? 'text-rose-600 font-bold' : ''}>{sla.text}</span>
            </span>
            <span>•</span>
            <span>
              Corridor:{' '}
              {complaint.road_id ? (
                <Link
                  to={roadPath(complaint.road_id)}
                  className="font-semibold text-[#0F2342] hover:text-[#B48A3E] hover:underline transition-colors"
                >
                  {complaint.road_name || linkedRoad?.name || 'Road Profile'}
                </Link>
              ) : (
                <span className="font-semibold text-[#0F2342]">{complaint.road_name || 'Unmapped Local Sector'}</span>
              )}
            </span>
          </div>
        </div>

        {/* Single primary action button */}
        <button
          type="button"
          onClick={() => setZoomOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F2342] hover:bg-[#162D4F] text-white text-xs font-bold uppercase tracking-wider transition-colors shadow-sm shrink-0"
        >
          <Maximize2 className="w-3.5 h-3.5 text-[#B48A3E]" />
          <span>Inspect Evidence Modal</span>
        </button>
      </div>

      {/* Main Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left: Annotated Evidence Frame */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-white p-4 rounded-xl border border-[#E2E8F0] shadow-xs space-y-3">
            <div
              onClick={() => setZoomOpen(true)}
              className="rounded-lg overflow-hidden border border-[#E2E8F0] bg-slate-900/5 relative cursor-zoom-in group"
              title="Click to zoom evidence frame"
            >
              <div className="absolute top-3 left-3 bg-[#0F2342]/90 backdrop-blur text-white text-[11px] px-2.5 py-1 rounded border border-[#B48A3E]/40 font-mono font-medium z-10 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#B48A3E]" />
                YOLOv8 Annotated Evidence
              </div>
              <img
                src={resolveEvidenceUrl(complaint.evidence_image_url)}
                alt={`${complaint.tracking_id} evidence`}
                className="w-full max-h-[420px] object-contain mx-auto"
                onError={(e) => {
                  e.target.onerror = null;
                  e.target.src = FALLBACK_EVIDENCE_FRAME;
                }}
              />
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono text-[#64748B] px-1">
              <span>Click frame to open high-resolution inspection view</span>
              <span className="tabular-nums">{latDisplay}, {lngDisplay}</span>
            </div>
          </div>
        </div>

        {/* Right: Structured Metadata & Routing */}
        <div className="lg:col-span-6 space-y-6">
          {/* Metrics Grid */}
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-white p-4 rounded-xl border border-[#E2E8F0] shadow-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">
                Defect Type
              </span>
              <span className="text-base font-serif font-bold text-[#0F2342] mt-1 block">
                {complaint.damage_type}
              </span>
            </div>
            <div className="bg-white p-4 rounded-xl border border-[#E2E8F0] shadow-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">
                AI Confidence
              </span>
              <span className="text-base font-mono font-bold text-[#B48A3E] mt-1 block tabular-nums">
                {((Number(complaint.confidence) || 0) * 100).toFixed(1)}%
              </span>
            </div>
            <div className="bg-white p-4 rounded-xl border border-[#E2E8F0] shadow-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">
                Jurisdiction
              </span>
              <span className="text-sm font-semibold text-[#0F2342] mt-1 block">
                {complaint.region === 'BLR' ? 'Bengaluru (BBMP)' : 'Kothri Kalan (MP)'}
              </span>
            </div>
            <div className="bg-white p-4 rounded-xl border border-[#E2E8F0] shadow-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">
                Filed Date
              </span>
              <span className="text-sm font-mono font-semibold text-[#0F2342] mt-1 block tabular-nums">
                {complaint.created_at ? new Date(complaint.created_at).toLocaleDateString() : 'N/A'}
              </span>
            </div>
          </div>

          {/* Routing Agency & SLA */}
          <div className="bg-white p-6 rounded-xl border border-[#E2E8F0] shadow-xs space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0F2342] pb-2 border-b border-[#E2E8F0]">
              <UserCheck className="w-4 h-4 text-[#B48A3E]" />
              <span>Statutory Routing &amp; Escalation</span>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <span className="text-[#64748B] block font-medium">Assigned Routing Agency</span>
                <span className="text-sm font-semibold text-[#0F2342] mt-0.5 block">
                  {complaint.routed_authority}
                </span>
              </div>

              <div>
                <span className="text-[#64748B] block font-medium">Binding SLA Deadline</span>
                <div className="flex flex-wrap items-center gap-2 mt-0.5 font-mono tabular-nums">
                  <span className="text-[#0F2342] font-semibold">
                    {complaint.sla_deadline ? new Date(complaint.sla_deadline).toLocaleString() : 'N/A'}
                  </span>
                  <span className={`text-[11px] px-2 py-0.5 rounded border ${sla.overdue ? 'bg-rose-50 text-rose-700 border-rose-200 font-bold' : 'bg-[#FDF8EE] text-[#B48A3E] border-[#B48A3E]/30'}`}>
                    {sla.text}
                  </span>
                </div>
              </div>

              <div>
                <span className="text-[#64748B] block font-medium">Escalation Path</span>
                <div className="flex items-center gap-2 mt-1 text-xs text-[#1E293B] bg-[#FAF9F6] p-2.5 rounded border border-[#E2E8F0] font-mono">
                  <ArrowRight className="w-3.5 h-3.5 text-[#B48A3E] shrink-0" />
                  <span>{complaint.escalation_path}</span>
                </div>
              </div>
            </div>

            {/* Links to Road and Contractor */}
            <div className="pt-3 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3 text-xs">
              {complaint.road_id && (
                <Link
                  to={roadPath(complaint.road_id)}
                  className="inline-flex items-center gap-1 font-semibold text-[#0F2342] hover:text-[#B48A3E] hover:underline transition-colors"
                >
                  <span>View Road Profile</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#B48A3E]" />
                </Link>
              )}
              {linkedRoad?.contractor_name && (
                <Link
                  to={contractorPath(linkedRoad.contractor_name)}
                  className="inline-flex items-center gap-1 font-semibold text-[#0F2342] hover:text-[#B48A3E] hover:underline transition-colors"
                >
                  <span>Contractor: {linkedRoad.contractor_name}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#B48A3E]" />
                </Link>
              )}
            </div>
          </div>

          {/* Lifecycle Controls */}
          <div className="bg-white p-5 rounded-xl border border-[#E2E8F0] shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-xs font-bold text-[#0F2342] block">Resolution Lifecycle Stage</span>
              <span className="text-[11px] text-[#64748B]">Sync status with official engineering action</span>
            </div>
            <div className="flex items-center gap-2">
              {['Open', 'In Progress', 'Resolved'].map((st) => (
                <button
                  key={st}
                  type="button"
                  disabled={updating || complaint.status === st}
                  onClick={() => handleStatusChange(st)}
                  className={`px-3 py-1.5 rounded text-xs font-semibold transition-all ${
                    complaint.status === st
                      ? 'bg-[#0F2342] text-white shadow-sm'
                      : 'bg-white text-[#64748B] hover:text-[#0F2342] hover:bg-slate-50 border border-[#E2E8F0]'
                  } disabled:opacity-50`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {zoomOpen && (
        <EvidenceModal
          complaint={complaint}
          onClose={() => setZoomOpen(false)}
          onStatusUpdated={refreshData}
        />
      )}
    </div>
  );
}
