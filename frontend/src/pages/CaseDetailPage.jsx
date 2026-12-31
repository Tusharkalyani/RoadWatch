import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import axios from 'axios';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  Maximize2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { useRoadWatch } from '../context/RoadWatchContext';
import Breadcrumbs from '../components/Breadcrumbs';
import DetectionBadges from '../components/DetectionBadges';
import EvidenceModal from '../components/EvidenceModal';
import { FALLBACK_EVIDENCE_FRAME, resolveEvidenceUrl } from '../utils/imageFallback';
import {
  DLP_STATUS_BADGES,
  SEVERITY_BADGES,
  STATUS_BADGES,
  contractorPath,
  formatAiConfidence,
  formatCrores,
  getHealthTone,
  getSlaInfo,
  isResolvedStatus,
  roadPath,
} from '../utils/navigation';

export default function CaseDetailPage() {
  const { ticketId } = useParams();
  const {
    complaints,
    roads,
    loading,
    currentRegion,
    setCurrentRegion,
    activeRole,
    pendingIds,
    updateComplaintStatus,
    submitRepairProof,
    refreshData,
  } = useRoadWatch();

  const [zoomOpen, setZoomOpen] = useState(false);
  const [fallbackComplaint, setFallbackComplaint] = useState(null);
  const [fallbackLoading, setFallbackLoading] = useState(false);

  // Repair / Resolution Form State
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [repairCostCr, setRepairCostCr] = useState('');
  const [proofFile, setProofFile] = useState(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState(null);
  const [proofTargetStatus, setProofTargetStatus] = useState('Resolved');
  const [showProofPanel, setShowProofPanel] = useState(false);
  const fileInputRef = useRef(null);

  const decodedTicket = decodeURIComponent(ticketId || '');

  const contextComplaint = useMemo(
    () =>
      complaints.find(
        (c) =>
          String(c.tracking_id).toLowerCase() === decodedTicket.toLowerCase() ||
          String(c.id) === decodedTicket
      ) || null,
    [complaints, decodedTicket]
  );

  // Fetch directly if deep-linking before region switch or after hard reload
  useEffect(() => {
    if (contextComplaint || loading || !decodedTicket) return;
    let active = true;
    setFallbackLoading(true);
    axios
      .get(`/api/complaints/${encodeURIComponent(decodedTicket)}`)
      .then((res) => {
        if (active) setFallbackComplaint(res.data || null);
      })
      .catch(() => {
        if (active) setFallbackComplaint(null);
      })
      .finally(() => {
        if (active) setFallbackLoading(false);
      });
    return () => {
      active = false;
    };
  }, [contextComplaint, loading, decodedTicket]);

  const complaint = contextComplaint || fallbackComplaint;

  useEffect(() => {
    if (complaint?.resolution_notes && !resolutionNotes) {
      setResolutionNotes(complaint.resolution_notes);
    }
    if (complaint?.repair_cost_cr != null && repairCostCr === '') {
      setRepairCostCr(String(complaint.repair_cost_cr));
    }
  }, [complaint?.tracking_id]);

  // Clean up object URLs on replace/unmount
  useEffect(() => {
    return () => {
      if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    };
  }, [proofPreviewUrl]);

  const linkedRoad = useMemo(() => {
    if (!complaint?.road_id) return null;
    return roads.find((r) => r.id === complaint.road_id) || null;
  }, [roads, complaint]);

  const isPending = complaint
    ? pendingIds.has(String(complaint.tracking_id)) ||
      pendingIds.has(String(complaint.id))
    : false;

  const isResolved = isResolvedStatus(complaint?.status);

  const handleLifecycleTransition = async (targetStatus) => {
    if (!complaint || isPending) return;
    const payload = {
      status: targetStatus,
      resolved_by_role: activeRole,
    };
    if (resolutionNotes.trim()) {
      payload.resolution_notes = resolutionNotes.trim();
    }
    if (repairCostCr !== '' && !Number.isNaN(Number(repairCostCr)) && Number(repairCostCr) >= 0) {
      payload.repair_cost_cr = Number(repairCostCr);
    }
    const res = await updateComplaintStatus(complaint.tracking_id || complaint.id, payload);
    if (res.ok && res.data?.complaint && !contextComplaint) {
      setFallbackComplaint(res.data.complaint);
    }
  };

  const handleProofFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    setProofFile(file);
    setProofPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmitRepairProof = async (e) => {
    e.preventDefault();
    if (!complaint || isPending) return;

    const formData = new FormData();
    if (proofFile) {
      formData.append('file', proofFile);
    }
    formData.append('status', proofTargetStatus);
    formData.append('resolved_by_role', activeRole);
    if (resolutionNotes.trim()) {
      formData.append('resolution_notes', resolutionNotes.trim());
    }
    if (repairCostCr !== '' && !Number.isNaN(Number(repairCostCr)) && Number(repairCostCr) >= 0) {
      formData.append('repair_cost_cr', String(Number(repairCostCr)));
    }

    const res = await submitRepairProof(
      complaint.tracking_id || complaint.id,
      formData,
      {
        status: proofTargetStatus,
        resolution_notes: resolutionNotes.trim() || complaint.resolution_notes,
        resolved_by_role: activeRole,
      }
    );

    if (res.ok) {
      setProofFile(null);
      if (proofPreviewUrl) {
        URL.revokeObjectURL(proofPreviewUrl);
        setProofPreviewUrl(null);
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
      setShowProofPanel(false);
      if (res.data?.complaint && !contextComplaint) {
        setFallbackComplaint(res.data.complaint);
      }
    }
  };

  if (loading || (fallbackLoading && !complaint)) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-pulse">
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
            Ticket {decodedTicket} not found in{' '}
            {currentRegion === 'BLR' ? 'Bengaluru (BBMP)' : 'Kothri Kalan (MP)'}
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
  const roadTone = linkedRoad ? getHealthTone(linkedRoad.road_health_score || 0) : null;
  const dlpStatus = linkedRoad?.dlp_status || 'N/A';

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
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
            <span
              className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                SEVERITY_BADGES[complaint.severity] || SEVERITY_BADGES.High
              }`}
            >
              {complaint.severity} Hazard
            </span>
            <span
              className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ${
                STATUS_BADGES[complaint.status] || STATUS_BADGES.Open
              }`}
            >
              {complaint.status}
            </span>
            <DetectionBadges
              source={complaint.detection_source}
              needsHumanReview={complaint.needs_human_review}
              isSampleData={complaint.is_sample_data}
              showSample
            />
            {isPending && (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#B48A3E]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Syncing DB…
              </span>
            )}
          </div>

          <h1 className="text-3xl font-serif font-bold text-[#0F2342] tracking-tight">
            {complaint.damage_type} — Case Dossier
          </h1>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#64748B]">
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              {isResolved ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#107548]" />
                  <span className="text-[#107548] font-bold">
                    Resolved
                    {complaint.resolved_at
                      ? ` on ${new Date(complaint.resolved_at).toLocaleDateString()}`
                      : ''}
                  </span>
                </>
              ) : (
                <>
                  <Clock className="w-3.5 h-3.5 text-[#B48A3E]" />
                  <span className={sla.overdue ? 'text-rose-600 font-bold' : ''}>
                    {sla.text}
                  </span>
                </>
              )}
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
                <span className="font-semibold text-[#0F2342]">
                  {complaint.road_name || 'Unmapped Local Sector'}
                </span>
              )}
            </span>
            {linkedRoad && (
              <>
                <span>•</span>
                <span className={`font-mono font-bold tabular-nums ${roadTone?.text}`}>
                  Live RHI {linkedRoad.road_health_score}/100
                </span>
              </>
            )}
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
        {/* Left: Before vs. After Evidence Comparison */}
        <div className="lg:col-span-6 space-y-4">
          {complaint.after_image_url ? (
            <div className="bg-white p-4 rounded-xl border border-[#E2E8F0] shadow-xs space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold uppercase tracking-wider text-[#0F2342]">
                  Before vs. After Verification Evidence
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                  Repair Photo Logged
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div
                  onClick={() => setZoomOpen(true)}
                  className="rounded-lg overflow-hidden border border-[#E2E8F0] bg-slate-900/5 relative cursor-zoom-in"
                >
                  <div className="absolute top-2 left-2 bg-[#0F2342]/90 text-white text-[10px] px-2 py-0.5 rounded border border-[#B48A3E]/40 font-mono z-10">
                    BEFORE
                  </div>
                  <img
                    src={resolveEvidenceUrl(complaint.evidence_image_url)}
                    alt={`${complaint.tracking_id} before`}
                    className="w-full h-64 object-contain mx-auto"
                    onError={(e) => {
                      e.target.onerror = null;
                      e.target.src = FALLBACK_EVIDENCE_FRAME;
                    }}
                  />
                </div>
                <div
                  onClick={() => setZoomOpen(true)}
                  className="rounded-lg overflow-hidden border border-emerald-300 bg-emerald-50/40 relative cursor-zoom-in"
                >
                  <div className="absolute top-2 left-2 bg-[#107548]/95 text-white text-[10px] px-2 py-0.5 rounded font-mono z-10">
                    AFTER
                  </div>
                  <img
                    src={resolveEvidenceUrl(complaint.after_image_url)}
                    alt={`${complaint.tracking_id} after repair`}
                    className="w-full h-64 object-contain mx-auto"
                    onError={(e) => {
                      e.target.onerror = null;
                      e.target.src = FALLBACK_EVIDENCE_FRAME;
                    }}
                  />
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono text-[#64748B] px-1">
                <span>Click frames to inspect side-by-side in modal</span>
                <span className="tabular-nums">
                  {latDisplay}, {lngDisplay}
                </span>
              </div>
            </div>
          ) : (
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
                  className="w-full max-h-[380px] object-contain mx-auto"
                  onError={(e) => {
                    e.target.onerror = null;
                    e.target.src = FALLBACK_EVIDENCE_FRAME;
                  }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono text-[#64748B] px-1">
                <span>Click frame to open high-resolution inspection view</span>
                <span className="tabular-nums">
                  {latDisplay}, {lngDisplay}
                </span>
              </div>
            </div>
          )}

          {/* Resolution Metadata Card (when resolved or notes present) */}
          {(complaint.resolution_notes ||
            complaint.resolved_at ||
            complaint.repair_cost_cr != null) && (
            <div className="bg-white p-5 rounded-xl border border-emerald-200 shadow-xs space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-emerald-100">
                <span className="text-xs font-bold uppercase tracking-wider text-[#107548] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  Official Resolution Audit Record
                </span>
                {complaint.resolved_by_role && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                    {complaint.resolved_by_role}
                  </span>
                )}
              </div>
              {complaint.resolution_notes && (
                <p className="text-xs text-[#1E293B] leading-relaxed">
                  {complaint.resolution_notes}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-[#64748B] tabular-nums">
                {complaint.resolved_at && (
                  <span>
                    Resolved: <strong className="text-[#0F2342]">{new Date(complaint.resolved_at).toLocaleString()}</strong>
                  </span>
                )}
                {complaint.repair_cost_cr != null && (
                  <span>
                    Logged Repair Spend:{' '}
                    <strong className="text-[#B48A3E]">
                      {formatCrores(complaint.repair_cost_cr)}
                    </strong>
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right: Structured Metadata, Routing & Lifecycle Resolution Panel */}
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
                {formatAiConfidence(complaint)}
              </span>
            </div>
            <div className="bg-white p-4 rounded-xl border border-[#E2E8F0] shadow-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">
                Jurisdiction &amp; DLP
              </span>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span className="text-sm font-semibold text-[#0F2342]">
                  {complaint.region === 'BLR' ? 'Bengaluru (BBMP)' : 'Kothri Kalan (MP)'}
                </span>
                {linkedRoad && (
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${
                      DLP_STATUS_BADGES[dlpStatus] || DLP_STATUS_BADGES['N/A']
                    }`}
                  >
                    {dlpStatus === 'Breach' && <ShieldAlert className="w-3 h-3" />}
                    {dlpStatus === 'Breach' ? 'DLP Breach' : `DLP ${dlpStatus}`}
                  </span>
                )}
              </div>
            </div>
            <div className="bg-white p-4 rounded-xl border border-[#E2E8F0] shadow-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">
                Filed Date
              </span>
              <span className="text-sm font-mono font-semibold text-[#0F2342] mt-1 block tabular-nums">
                {complaint.created_at
                  ? new Date(complaint.created_at).toLocaleDateString()
                  : 'N/A'}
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
                    {complaint.sla_deadline
                      ? new Date(complaint.sla_deadline).toLocaleString()
                      : 'N/A'}
                  </span>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded border ${
                      isResolved
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 font-bold'
                        : sla.overdue
                        ? 'bg-rose-50 text-rose-700 border-rose-200 font-bold'
                        : 'bg-[#FDF8EE] text-[#B48A3E] border-[#B48A3E]/30'
                    }`}
                  >
                    {isResolved ? 'Closed / Repaired' : sla.text}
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

          {/* Case Lifecycle & Resolution Panel */}
          <div className="bg-white p-6 rounded-xl border border-[#E2E8F0] shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
              <div>
                <h2 className="text-sm font-serif font-bold text-[#0F2342] flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-[#B48A3E]" />
                  <span>Case Lifecycle &amp; Resolution Panel</span>
                </h2>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Acting as <strong className="text-[#0F2342]">{activeRole}</strong> — writes recalculate road RHI, DLP &amp; contractor grades immediately.
                </p>
              </div>
              <span
                className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full border ${
                  STATUS_BADGES[complaint.status] || STATUS_BADGES.Open
                }`}
              >
                {complaint.status}
              </span>
            </div>

            {/* Optional Notes & Repair Cost */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-8 space-y-1">
                <label
                  htmlFor="case-resolution-notes"
                  className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block"
                >
                  Resolution / Inspection Notes (Optional)
                </label>
                <textarea
                  id="case-resolution-notes"
                  rows={2}
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  placeholder="e.g., Hot-mix asphalt patch completed, compacted & levelled..."
                  className="w-full bg-[#FAF9F6] border border-[#CBD5E1] rounded-lg px-3 py-2 text-xs text-[#0F2342] placeholder-[#94A3B8] focus:outline-none focus:border-[#0F2342]"
                />
              </div>
              <div className="sm:col-span-4 space-y-1">
                <label
                  htmlFor="case-repair-cost"
                  className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block"
                >
                  Repair Cost (₹ Cr)
                </label>
                <input
                  id="case-repair-cost"
                  type="number"
                  step="0.01"
                  min="0"
                  value={repairCostCr}
                  onChange={(e) => setRepairCostCr(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-[#FAF9F6] border border-[#CBD5E1] rounded-lg px-3 py-2 text-xs font-mono text-[#0F2342] placeholder-[#94A3B8] focus:outline-none focus:border-[#0F2342] tabular-nums"
                />
                <span className="text-[10px] text-[#94A3B8] block">
                  Adds to road spent budget
                </span>
              </div>
            </div>

            {/* Workflow Progression Buttons */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {!isResolved && (
                <>
                  <button
                    type="button"
                    disabled={isPending || complaint.status === 'Acknowledged'}
                    onClick={() => handleLifecycleTransition('Acknowledged')}
                    className="px-3 py-2 rounded-lg text-xs font-semibold border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-800 transition-colors disabled:opacity-45 cursor-pointer"
                  >
                    Acknowledge SLA
                  </button>

                  <button
                    type="button"
                    disabled={isPending || complaint.status === 'In Progress'}
                    onClick={() => handleLifecycleTransition('In Progress')}
                    className="px-3 py-2 rounded-lg text-xs font-semibold border border-sky-200 bg-sky-50/70 hover:bg-sky-100 text-sky-800 transition-colors disabled:opacity-45 cursor-pointer"
                  >
                    Mark In Progress
                  </button>

                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => setShowProofPanel((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#B48A3E]/50 bg-[#FDF8EE] hover:bg-[#FAF1DA] text-[#0F2342] transition-colors disabled:opacity-45 cursor-pointer"
                  >
                    <UploadCloud className="w-3.5 h-3.5 text-[#B48A3E]" />
                    <span>Upload Repair Proof &amp; Verify</span>
                  </button>

                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleLifecycleTransition('Resolved')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold border border-[#107548] bg-[#107548] hover:bg-[#0D603B] text-white transition-colors disabled:opacity-45 cursor-pointer shadow-2xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Mark Repaired / Resolved</span>
                  </button>
                </>
              )}

              {isResolved && (
                <>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleLifecycleTransition('Reopened')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 transition-colors disabled:opacity-45 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reopen Case</span>
                  </button>

                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => setShowProofPanel((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#CBD5E1] bg-white hover:border-[#B48A3E] text-[#0F2342] transition-colors disabled:opacity-45 cursor-pointer"
                  >
                    <UploadCloud className="w-3.5 h-3.5 text-[#B48A3E]" />
                    <span>{complaint.after_image_url ? 'Replace After Photo' : 'Attach After Photo'}</span>
                  </button>
                </>
              )}
            </div>

            {/* Expandable Repair-Proof Upload Form */}
            {showProofPanel && (
              <form
                onSubmit={handleSubmitRepairProof}
                className="p-4 rounded-xl bg-[#FAF9F6] border border-[#B48A3E]/40 space-y-3 animate-fade-in"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#0F2342]">
                    Post-Repair Verification Photo
                  </span>
                  <div className="inline-flex items-center rounded border border-[#CBD5E1] bg-white overflow-hidden text-[10px] font-mono">
                    {['Pending Verification', 'Resolved'].map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setProofTargetStatus(opt)}
                        className={`px-2 py-1 font-semibold transition-colors cursor-pointer ${
                          proofTargetStatus === opt
                            ? 'bg-[#0F2342] text-[#B48A3E]'
                            : 'text-[#64748B] hover:text-[#0F2342]'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="relative border-2 border-dashed border-[#B48A3E]/40 hover:border-[#B48A3E] bg-white p-4 rounded-lg text-center transition-colors">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleProofFileChange}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                  {proofPreviewUrl ? (
                    <div className="space-y-2">
                      <img
                        src={proofPreviewUrl}
                        alt="After repair preview"
                        className="max-h-40 mx-auto rounded border border-[#E2E8F0] object-contain"
                      />
                      <span className="text-[11px] font-mono text-[#64748B] block">
                        {proofFile?.name} — Click to replace
                      </span>
                    </div>
                  ) : (
                    <div className="py-2 space-y-1">
                      <UploadCloud className="w-6 h-6 text-[#B48A3E] mx-auto" />
                      <p className="text-xs font-medium text-[#0F2342]">
                        Upload completed-repair photo (JPG, PNG, WebP · optional)
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowProofPanel(false)}
                    className="px-3 py-1.5 rounded text-xs font-semibold text-[#64748B] hover:text-[#0F2342] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#0F2342] hover:bg-[#162D4F] text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {isPending ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#B48A3E]" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#B48A3E]" />
                    )}
                    <span>Submit as {proofTargetStatus}</span>
                  </button>
                </div>
              </form>
            )}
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
