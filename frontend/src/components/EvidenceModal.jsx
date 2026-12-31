import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  X,
  Clock,
  UserCheck,
  ArrowRight,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { useRoadWatch } from '../context/RoadWatchContext';
import { resolveEvidenceUrl, FALLBACK_EVIDENCE_FRAME } from '../utils/imageFallback';
import DetectionBadges from './DetectionBadges';
import { backdropVariants, modalVariants } from '../utils/motion';
import {
  COMPLAINT_STATUS_OPTIONS,
  SEVERITY_BADGES,
  STATUS_BADGES,
  casePath,
  contractorPath,
  formatAiConfidence,
  getSlaInfo,
  isResolvedStatus,
  roadPath,
} from '../utils/navigation';

function EvidenceModalBody({ complaint, onClose, onStatusUpdated }) {
  const {
    complaints,
    roads,
    activeRole,
    pendingIds,
    updateComplaintStatus,
  } = useRoadWatch();

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Always read the freshest record from context so optimistic updates reflect immediately
  const liveComplaint =
    complaints.find(
      (c) =>
        c.id === complaint.id ||
        (complaint.tracking_id && c.tracking_id === complaint.tracking_id)
    ) || complaint;

  const parentRoad = liveComplaint.road_id
    ? roads.find((r) => r.id === liveComplaint.road_id)
    : null;

  const currentStatus = liveComplaint.status || 'Open';
  const isResolved = isResolvedStatus(currentStatus);
  const sla = getSlaInfo(liveComplaint.sla_deadline);
  const isPending =
    pendingIds.has(String(liveComplaint.tracking_id)) ||
    pendingIds.has(String(liveComplaint.id));

  const handleUpdateStatus = async (newStatus) => {
    if (newStatus === currentStatus || isPending) return;
    const res = await updateComplaintStatus(
      liveComplaint.tracking_id || liveComplaint.id,
      {
        status: newStatus,
        resolved_by_role: activeRole,
      }
    );
    if (res.ok && onStatusUpdated) {
      onStatusUpdated(res.data);
    }
  };

  const latDisplay = (Number(liveComplaint.latitude) || 0).toFixed(4);
  const lngDisplay = (Number(liveComplaint.longitude) || 0).toFixed(4);

  return (
    <motion.div
      key="evidence-modal-backdrop"
      variants={backdropVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/25 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <motion.div
        key="evidence-modal-dialog"
        variants={modalVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        role="dialog"
        aria-modal="true"
        className="bg-white border border-[#E2E8F0] rounded-xl max-w-3xl w-full overflow-hidden shadow-2xl max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Navy Header */}
        <div className="px-6 py-4 bg-[#0F2342] text-white flex items-center justify-between border-b border-[#1E3A5F] gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span className="font-mono text-xs px-2.5 py-1 rounded bg-[#162D4F] text-[#B48A3E] border border-[#B48A3E]/30 font-bold">
              {liveComplaint.tracking_id}
            </span>
            <span
              className={`text-xs px-2.5 py-0.5 rounded-full border font-semibold ${
                SEVERITY_BADGES[liveComplaint.severity] || SEVERITY_BADGES.High
              }`}
            >
              {liveComplaint.severity} Hazard
            </span>
            <span
              className={`text-xs px-2.5 py-0.5 rounded-full border font-medium ${
                STATUS_BADGES[currentStatus] || 'bg-white/10 text-slate-200 border-white/20'
              }`}
            >
              {currentStatus}
            </span>
            {isPending && (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#B48A3E]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Syncing…
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="overflow-y-auto p-6 space-y-5 bg-[#FAF9F6]">
          {/* Before / After Evidence */}
          {liveComplaint.after_image_url ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-lg overflow-hidden border border-[#E2E8F0] bg-white relative shadow-sm">
                <div className="absolute top-2.5 left-2.5 bg-[#0F2342]/90 text-white text-[10px] px-2 py-0.5 rounded border border-[#B48A3E]/40 font-mono z-10">
                  BEFORE (Defect Evidence)
                </div>
                <img
                  src={resolveEvidenceUrl(liveComplaint.evidence_image_url)}
                  alt="Before repair evidence"
                  className="w-full h-56 object-contain mx-auto bg-slate-900/5"
                  onError={(e) => {
                    e.target.onerror = null;
                    e.target.src = FALLBACK_EVIDENCE_FRAME;
                  }}
                />
              </div>
              <div className="rounded-lg overflow-hidden border border-emerald-300 bg-white relative shadow-sm">
                <div className="absolute top-2.5 left-2.5 bg-[#107548]/95 text-white text-[10px] px-2 py-0.5 rounded font-mono z-10">
                  AFTER (Repair Proof)
                </div>
                <img
                  src={resolveEvidenceUrl(liveComplaint.after_image_url)}
                  alt="After repair proof"
                  className="w-full h-56 object-contain mx-auto bg-emerald-50/40"
                  onError={(e) => {
                    e.target.onerror = null;
                    e.target.src = FALLBACK_EVIDENCE_FRAME;
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="rounded-lg overflow-hidden border border-[#E2E8F0] bg-white relative shadow-sm">
              <div className="absolute top-3 left-3 bg-[#0F2342]/90 backdrop-blur text-white text-[11px] px-2.5 py-1 rounded border border-[#B48A3E]/40 font-mono font-medium z-10 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#B48A3E]" />
                YOLOv8 Machine-Vision Evidence
              </div>
              <img
                src={resolveEvidenceUrl(liveComplaint.evidence_image_url)}
                alt="Road Damage Evidence"
                className="w-full max-h-[320px] object-contain mx-auto bg-slate-900/5"
                onError={(e) => {
                  e.target.onerror = null;
                  e.target.src = FALLBACK_EVIDENCE_FRAME;
                }}
              />
            </div>
          )}

          {/* AI Metrics Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white p-3.5 rounded-lg border border-[#E2E8F0]">
              <span className="text-[11px] text-[#64748B] block uppercase tracking-wider font-semibold">
                Defect Class
              </span>
              <span className="text-sm font-bold text-[#0F2342] mt-0.5 block">
                {liveComplaint.damage_type}
              </span>
            </div>
            <div className="bg-white p-3.5 rounded-lg border border-[#E2E8F0]">
              <span className="text-[11px] text-[#64748B] block uppercase tracking-wider font-semibold">
                Model Confidence
              </span>
              <span className="text-sm font-bold text-[#B48A3E] mt-0.5 block font-mono tabular-nums">
                {formatAiConfidence(liveComplaint)}
              </span>
              <div className="flex flex-wrap items-center gap-1 mt-1">
                <DetectionBadges
                  source={liveComplaint.detection_source}
                  needsHumanReview={liveComplaint.needs_human_review}
                  compact
                />
              </div>
            </div>
            <div className="bg-white p-3.5 rounded-lg border border-[#E2E8F0]">
              <span className="text-[11px] text-[#64748B] block uppercase tracking-wider font-semibold">
                Monitored Corridor
              </span>
              {liveComplaint.road_id ? (
                <Link
                  to={roadPath(liveComplaint.road_id)}
                  onClick={onClose}
                  className="text-xs font-bold text-[#0F2342] hover:text-[#B48A3E] hover:underline mt-0.5 block truncate"
                  title={liveComplaint.road_name}
                >
                  {liveComplaint.road_name || 'Corridor Link'}
                </Link>
              ) : (
                <span className="text-xs font-bold text-[#0F2342] mt-0.5 block truncate">
                  {liveComplaint.road_name || 'Corridor Link'}
                </span>
              )}
              {parentRoad && (
                <span className="text-[10px] font-mono text-[#64748B] tabular-nums">
                  RHI {parentRoad.road_health_score}/100
                </span>
              )}
            </div>
            <div className="bg-white p-3.5 rounded-lg border border-[#E2E8F0]">
              <span className="text-[11px] text-[#64748B] block uppercase tracking-wider font-semibold">
                GPS Coordinates
              </span>
              <span className="text-xs font-mono text-[#1E293B] mt-0.5 block tabular-nums">
                {latDisplay}, {lngDisplay}
              </span>
            </div>
          </div>

          {/* Jurisdictional Routing Receipt */}
          <div className="bg-white rounded-lg p-5 border border-[#E2E8F0] space-y-3 shadow-sm">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0F2342]">
                <UserCheck className="w-4 h-4 text-[#B48A3E]" />
                <span>Statutory Jurisdiction Routing Record</span>
              </div>
              {parentRoad?.contractor_name && (
                <Link
                  to={contractorPath(parentRoad.contractor_name)}
                  onClick={onClose}
                  className="text-[11px] font-semibold text-[#B48A3E] hover:text-[#0F2342] hover:underline"
                >
                  {parentRoad.contractor_name} →
                </Link>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              <div>
                <span className="text-xs text-[#64748B] block font-medium">
                  Assigned Authority:
                </span>
                <span className="text-sm font-semibold text-[#0F2342] block mt-0.5 break-words">
                  {liveComplaint.routed_authority}
                </span>
              </div>
              <div>
                <span className="text-xs text-[#64748B] block font-medium">
                  Binding Resolution SLA:
                </span>
                <span
                  className={`text-sm font-semibold block mt-0.5 flex items-center gap-1.5 tabular-nums ${
                    isResolved
                      ? 'text-[#107548]'
                      : sla.overdue
                      ? 'text-[#B91C1C]'
                      : 'text-[#B48A3E]'
                  }`}
                >
                  {isResolved ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <Clock className="w-3.5 h-3.5" />
                  )}
                  {isResolved
                    ? `Resolved${liveComplaint.resolved_at ? ` (${new Date(liveComplaint.resolved_at).toLocaleDateString()})` : ''}`
                    : sla.text}
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-[#E2E8F0]">
              <span className="text-xs text-[#64748B] block font-medium">
                Administrative Escalation Path:
              </span>
              <div className="flex items-center gap-2 mt-1 text-xs text-[#1E293B] bg-[#FAF9F6] p-2.5 rounded border border-[#E2E8F0] font-mono">
                <ArrowRight className="w-3.5 h-3.5 text-[#B48A3E] shrink-0" />
                <span className="truncate">{liveComplaint.escalation_path}</span>
              </div>
            </div>

            {liveComplaint.resolution_notes && (
              <div className="pt-2 border-t border-[#E2E8F0] text-xs">
                <span className="text-[#64748B] font-semibold">Resolution Notes: </span>
                <span className="text-[#1E293B]">{liveComplaint.resolution_notes}</span>
              </div>
            )}
          </div>

          {/* Administrative Status Lifecycle Controls (Synced via Context) */}
          <div className="bg-white p-4 rounded-lg border border-[#E2E8F0] space-y-3 shadow-sm">
            <div>
              <span className="text-xs font-bold text-[#0F2342] block">
                Resolution Lifecycle Stage
              </span>
              <span className="text-[11px] text-[#64748B]">
                Changes immediately update road RHI, DLP status, contractor scorecard &amp; GIS map
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {COMPLAINT_STATUS_OPTIONS.map((st) => (
                <button
                  key={st}
                  type="button"
                  disabled={isPending || currentStatus === st}
                  onClick={() => handleUpdateStatus(st)}
                  className={`px-2.5 py-1.5 rounded text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    currentStatus === st
                      ? 'bg-[#0F2342] text-white shadow-sm'
                      : 'bg-white text-[#64748B] hover:text-[#0F2342] hover:bg-slate-50 border border-[#E2E8F0]'
                  } disabled:opacity-55`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-[#E2E8F0] flex items-center justify-between gap-2 bg-white shrink-0">
          <Link
            to={casePath(liveComplaint.tracking_id)}
            onClick={onClose}
            className="group inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F2342] hover:text-[#B48A3E] hover:underline"
          >
            <span>Open Full Case File &amp; Repair Proof Upload</span>
            <ArrowRight className="w-3.5 h-3.5 text-[#B48A3E] rw-nudge" />
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded text-xs font-semibold text-[#0F2342] hover:bg-slate-100 border border-[#CBD5E1] transition-colors"
          >
            Dismiss Record
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

export default function EvidenceModal({ complaint, onClose, onStatusUpdated }) {
  return (
    <AnimatePresence>
      {complaint && (
        <EvidenceModalBody
          key={complaint.tracking_id || complaint.id || 'evidence-modal'}
          complaint={complaint}
          onClose={onClose}
          onStatusUpdated={onStatusUpdated}
        />
      )}
    </AnimatePresence>
  );
}
