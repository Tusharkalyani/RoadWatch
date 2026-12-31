import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle,
  CheckCircle2,
  Clock,
  DollarSign,
  Edit3,
  Loader2,
  MapPin,
  Phone,
  PlusCircle,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { useRoadWatch } from '../context/RoadWatchContext';
import Breadcrumbs from '../components/Breadcrumbs';
import { backdropVariants, modalVariants } from '../utils/motion';
import {
  DLP_STATUS_BADGES,
  SEVERITY_BADGES,
  STATUS_BADGES,
  casePath,
  contractorPath,
  formatLakhs,
  getHealthTone,
  getRoadBadgeStyle,
  getSlaInfo,
  isActiveStatus,
  isDemoContact,
  slugify,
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
    activeRole,
    pendingIds,
    setSelectedRoad,
    setPrefilledRoadForInspect,
    markRoadRepaired,
    updateRoadDetails,
  } = useRoadWatch();

  const [complaintTab, setComplaintTab] = useState('active'); // 'active' | 'resolved' | 'all'
  const [repairModalOpen, setRepairModalOpen] = useState(false);
  const [repairNotes, setRepairNotes] = useState('');
  const [repairCostCr, setRepairCostCr] = useState('');

  const [auditEditOpen, setAuditEditOpen] = useState(false);
  const [editSpentCr, setEditSpentCr] = useState('');
  const [editSanctionedCr, setEditSanctionedCr] = useState('');
  const [editRhi, setEditRhi] = useState('');
  const [editDlpValidity, setEditDlpValidity] = useState('');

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

  const activeComplaints = useMemo(
    () => associatedComplaints.filter((c) => isActiveStatus(c.status)),
    [associatedComplaints]
  );

  const resolvedComplaints = useMemo(
    () => associatedComplaints.filter((c) => !isActiveStatus(c.status)),
    [associatedComplaints]
  );

  const displayedComplaints =
    complaintTab === 'active'
      ? activeComplaints
      : complaintTab === 'resolved'
      ? resolvedComplaints
      : associatedComplaints;

  const isPending = road
    ? pendingIds.has(`road-${road.id}`) || pendingIds.has(String(road.id))
    : false;

  if (loading) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-pulse">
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
            Road stretch not found in{' '}
            {currentRegion === 'BLR' ? 'Bengaluru (BBMP)' : 'Kothri Kalan (MP)'}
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

  const healthScore = Number(road.road_health_score) || 0;
  const healthTone = getHealthTone(healthScore);
  const sanctioned = Number(road.budget_sanctioned) || 0;
  const released = Number(road.budget_released) || 0;
  const spent = Number(road.budget_spent) || 0;
  const unspent = road.budget_unspent ?? Math.max(0, released - spent);
  const maxBudget = Math.max(sanctioned, released, spent, 1);
  const isOverReleased = released > sanctioned;
  const overReleaseDiff = (released - sanctioned).toFixed(1);
  const isFiscalIrregularity = spent > 0.85 * released && healthScore < 45;
  const utilizationPct = sanctioned > 0 ? ((spent / sanctioned) * 100).toFixed(1) : '0.0';
  const dlpStatus = road.dlp_status || 'N/A';

  const handleLocateOnMap = () => {
    setSelectedRoad(road);
    navigate('/map');
  };

  const handleLogDefect = () => {
    setPrefilledRoadForInspect(road);
    navigate(`/inspect?roadId=${encodeURIComponent(road.id)}`);
  };

  const handleOpenAuditEdit = () => {
    setEditSanctionedCr((sanctioned / 100).toFixed(2));
    setEditSpentCr((spent / 100).toFixed(2));
    setEditRhi(String(healthScore));
    setEditDlpValidity(road.dlp_expiry_date || '');
    setAuditEditOpen((v) => !v);
  };

  const handleSaveAuditEdit = async (e) => {
    e.preventDefault();
    const updates = {};
    if (editSanctionedCr !== '' && !Number.isNaN(Number(editSanctionedCr))) {
      updates.sanctioned_cr = Number(editSanctionedCr);
    }
    if (editSpentCr !== '' && !Number.isNaN(Number(editSpentCr))) {
      updates.spent_cr = Number(editSpentCr);
    }
    if (editRhi !== '' && !Number.isNaN(Number(editRhi))) {
      updates.rhi = Math.max(0, Math.min(100, Number(editRhi)));
    }
    if (editDlpValidity.trim()) {
      updates.dlp_validity = editDlpValidity.trim();
    }
    const res = await updateRoadDetails(road.id, updates);
    if (res.ok) setAuditEditOpen(false);
  };

  const handleConfirmBulkRepair = async (e) => {
    e.preventDefault();
    const res = await markRoadRepaired(road.id, {
      resolution_notes: repairNotes.trim() || undefined,
      resolved_by_role: activeRole,
      repair_cost_cr: repairCostCr !== '' ? Number(repairCostCr) : undefined,
    });
    if (res.ok) {
      setRepairNotes('');
      setRepairCostCr('');
      setRepairModalOpen(false);
      setComplaintTab('resolved');
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <Breadcrumbs
        items={[
          { label: 'Portal', to: '/' },
          { label: 'Accountability Ledger', to: '/ledger?tab=roads' },
          { label: road.name },
        ]}
      />

      {/* Editorial Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[#E2E8F0]">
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
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                DLP_STATUS_BADGES[dlpStatus] || DLP_STATUS_BADGES['N/A']
              }`}
            >
              {dlpStatus === 'Breach' && <ShieldAlert className="w-3 h-3" />}
              {dlpStatus === 'Breach' ? 'DLP Breach' : `DLP ${dlpStatus}`}
            </span>
            {isPending && (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#B48A3E]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Updating…
              </span>
            )}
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
            {road.last_repaired_date && (
              <span className="font-mono text-[11px]">
                • Last Repaired: {road.last_repaired_date}
              </span>
            )}
          </div>
        </div>

        {/* Action buttons: secondary controls + single primary navy action */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeComplaints.length > 0 && (
            <button
              type="button"
              disabled={isPending}
              onClick={() => setRepairModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[#107548] text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Mark Stretch Repaired</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleLogDefect}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-white hover:bg-[#FDF8EE] border border-[#CBD5E1] hover:border-[#B48A3E] text-[#0F2342] text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5 text-[#B48A3E]" />
            <span>Log Defect</span>
          </button>
          <button
            type="button"
            onClick={handleLocateOnMap}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F2342] hover:bg-[#162D4F] text-white text-xs font-bold uppercase tracking-wider transition-colors shadow-sm cursor-pointer"
          >
            <MapPin className="w-4 h-4 text-[#B48A3E]" />
            <span>Locate on GIS Map</span>
          </button>
        </div>
      </div>

      {/* 4-Column Snapshot Strip */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
          <div className="p-6 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                Live Road Health
              </span>
              {road.base_rhi != null && (
                <span className="text-[10px] font-mono text-[#64748B] tabular-nums">
                  Base {road.base_rhi}
                </span>
              )}
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-3xl font-serif font-bold text-[#0F2342] tabular-nums">
                {healthScore}
              </span>
              <span className="text-xs font-semibold text-[#64748B]">/ 100</span>
            </div>
            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${healthTone.bar}`}
                style={{ width: `${Math.min(100, Math.max(0, healthScore))}%` }}
              />
            </div>
          </div>

          <div className="p-6 space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] block">
              Mapped Length
            </span>
            <div className="text-3xl font-serif font-bold text-[#0F2342] tabular-nums">
              {road.length_km ? `${road.length_km}` : '—'}
              {road.length_km ? (
                <span className="text-sm font-sans font-semibold text-[#64748B] ml-1">km</span>
              ) : null}
            </div>
            <span className="text-xs text-[#64748B] block">
              {road.coordinates?.length || 0} polyline vertices
            </span>
          </div>

          <div className="p-6 space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] block">
              Spent / Sanctioned
            </span>
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="text-2xl font-serif font-bold text-[#0F2342] tabular-nums whitespace-nowrap">
                {formatLakhs(spent)}
              </span>
              <span className="text-xs font-mono text-[#64748B] tabular-nums whitespace-nowrap">
                / {formatLakhs(sanctioned)}
              </span>
            </div>
            <span className="text-xs text-[#B48A3E] font-semibold font-mono block tabular-nums">
              {utilizationPct}% sanctioned utilized
            </span>
          </div>

          <div className="p-6 space-y-1">
            <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] block">
              Active vs. Resolved SLAs
            </span>
            <div className="flex items-baseline gap-2 tabular-nums">
              <span
                className={`text-3xl font-serif font-bold ${
                  activeComplaints.length > 0 ? 'text-[#B91C1C]' : 'text-[#107548]'
                }`}
              >
                {activeComplaints.length}
              </span>
              <span className="text-xs font-mono text-[#64748B]">
                active · {resolvedComplaints.length} resolved
              </span>
            </div>
            <span className={`text-xs font-semibold block ${healthTone.text}`}>
              {healthTone.label}
            </span>
          </div>
        </div>
      </div>

      {/* Main Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left: Budget & Tabbed Complaints */}
        <div className="lg:col-span-7 space-y-6">
          {/* 3-Level Fiscal Integrity + Audit Edit Trigger */}
          <div className="bg-white p-6 rounded-xl border border-[#E2E8F0] shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <h2 className="text-base font-serif font-bold text-[#0F2342] flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-[#B48A3E]" />
                3-Level Fiscal Budget Integrity
              </h2>
              <button
                type="button"
                onClick={handleOpenAuditEdit}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#64748B] hover:text-[#0F2342] px-2.5 py-1 rounded border border-[#E2E8F0] hover:border-[#B48A3E] transition-colors cursor-pointer"
              >
                <Edit3 className="w-3 h-3 text-[#B48A3E]" />
                <span>{auditEditOpen ? 'Close Audit Edit' : 'Edit Audit Values'}</span>
              </button>
            </div>

            {auditEditOpen && (
              <form
                onSubmit={handleSaveAuditEdit}
                className="p-4 rounded-lg bg-[#FAF9F6] border border-[#B48A3E]/40 space-y-3 animate-fade-in"
              >
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="text-[10px] font-bold uppercase text-[#64748B] block mb-1">
                      Sanctioned (₹ Cr)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={editSanctionedCr}
                      onChange={(e) => setEditSanctionedCr(e.target.value)}
                      className="w-full bg-white border border-[#CBD5E1] rounded px-2.5 py-1.5 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-[#64748B] block mb-1">
                      Spent (₹ Cr)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={editSpentCr}
                      onChange={(e) => setEditSpentCr(e.target.value)}
                      className="w-full bg-white border border-[#CBD5E1] rounded px-2.5 py-1.5 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-[#64748B] block mb-1">
                      RHI Override
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={editRhi}
                      onChange={(e) => setEditRhi(e.target.value)}
                      className="w-full bg-white border border-[#CBD5E1] rounded px-2.5 py-1.5 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-[#64748B] block mb-1">
                      DLP Expiry
                    </label>
                    <input
                      type="text"
                      value={editDlpValidity}
                      onChange={(e) => setEditDlpValidity(e.target.value)}
                      placeholder="DD.MM.YYYY"
                      className="w-full bg-white border border-[#CBD5E1] rounded px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAuditEditOpen(false)}
                    className="px-3 py-1.5 text-xs text-[#64748B] hover:text-[#0F2342]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="px-3.5 py-1.5 rounded bg-[#0F2342] hover:bg-[#162D4F] text-white text-xs font-bold disabled:opacity-50"
                  >
                    Save Audit Update
                  </button>
                </div>
              </form>
            )}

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
              <span>Utilization (of Sanctioned): {utilizationPct}%</span>
              <span>Unspent Balance: {formatLakhs(unspent)}</span>
            </div>
          </div>

          {/* Tabbed Associated SLA Complaints */}
          <div className="bg-white p-6 rounded-xl border border-[#E2E8F0] shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
              <div>
                <h2 className="text-base font-serif font-bold text-[#0F2342]">
                  Associated SLA Complaints
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Open hazards impact RHI &amp; DLP; repaired cases stay auditable in history
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogDefect}
                className="text-xs text-[#B48A3E] hover:text-[#0F2342] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>+ Log Defect on This Road</span>
              </button>
            </div>

            {/* Active / Resolved / All Tabs */}
            <div className="flex items-center gap-1.5 border-b border-[#E2E8F0] pb-2">
              {[
                { id: 'active', label: 'Active', count: activeComplaints.length },
                { id: 'resolved', label: 'Resolved', count: resolvedComplaints.length },
                { id: 'all', label: 'All', count: associatedComplaints.length },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setComplaintTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                    complaintTab === t.id
                      ? 'bg-[#0F2342] text-white border-[#0F2342]'
                      : 'bg-[#FAF9F6] text-[#64748B] border-[#E2E8F0] hover:border-[#B48A3E] hover:text-[#0F2342]'
                  }`}
                >
                  <span>{t.label}</span>
                  <span className="font-mono text-[10px] tabular-nums">{t.count}</span>
                </button>
              ))}
            </div>

            {displayedComplaints.length === 0 ? (
              <p className="text-xs text-[#64748B] italic py-4">
                {complaintTab === 'active'
                  ? 'Zero active defects on this corridor — stretch is clear.'
                  : complaintTab === 'resolved'
                  ? 'No resolved repair records logged yet.'
                  : 'No SLA complaints currently recorded for this corridor.'}
              </p>
            ) : (
              <div className="divide-y divide-[#E2E8F0]/80">
                {displayedComplaints.map((c) => {
                  const sla = getSlaInfo(c.sla_deadline);
                  const active = isActiveStatus(c.status);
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
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                              SEVERITY_BADGES[c.severity] || SEVERITY_BADGES.High
                            }`}
                          >
                            {c.severity}
                          </span>
                          <span className="text-xs font-semibold text-[#1E293B]">
                            {c.damage_type}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-[#64748B] tabular-nums">
                          {c.routed_authority && (
                            <span className="font-sans break-words leading-snug">
                              {c.routed_authority}
                            </span>
                          )}
                          {!active ? (
                            <span className="inline-flex items-center gap-1 text-[#107548] font-semibold">
                              <CheckCircle2 className="w-3 h-3" />
                              {c.resolved_at
                                ? `Resolved ${new Date(c.resolved_at).toLocaleDateString()}`
                                : 'Resolved'}
                            </span>
                          ) : c.sla_deadline ? (
                            <span
                              className={`inline-flex items-center gap-1 ${
                                sla.overdue ? 'text-rose-600 font-bold' : ''
                              }`}
                            >
                              <Clock className="w-3 h-3 text-[#B48A3E]" />
                              {sla.text}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-[10px] px-2.5 py-0.5 rounded-full font-semibold border ${
                            STATUS_BADGES[c.status] || STATUS_BADGES.Open
                          }`}
                        >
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
                      {eng.phone &&
                        (isDemoContact(eng.phone) ? (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white text-[#64748B] border border-[#E2E8F0] font-mono text-[10px] break-words">
                            <Phone className="w-3 h-3 text-[#B48A3E] shrink-0" />
                            <span>{eng.phone}</span>
                          </span>
                        ) : (
                          <a
                            href={`tel:${eng.phone}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white text-[#B48A3E] hover:text-[#0F2342] border border-[#E2E8F0] font-mono text-[11px]"
                          >
                            <Phone className="w-3 h-3" />
                            <span>{eng.phone}</span>
                          </a>
                        ))}
                    </div>
                  ))}
              </div>
            )}
          </div>

          {road.dlp_expiry_date && (
            <div className="bg-white p-6 rounded-xl border border-[#E2E8F0] shadow-xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#0F2342] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#B48A3E]" />
                  Defect Liability Period (DLP)
                </span>
                <span
                  className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                    DLP_STATUS_BADGES[dlpStatus] || DLP_STATUS_BADGES['N/A']
                  }`}
                >
                  {dlpStatus === 'Breach' ? 'DLP Breach' : dlpStatus}
                </span>
              </div>
              <div className="text-xs text-[#1E293B]">
                Handover: <span className="font-mono text-[#0F2342]">{road.completion_date || 'N/A'}</span> • Expiry:{' '}
                <span className="font-mono text-[#B48A3E] font-bold">{road.dlp_expiry_date}</span>
              </div>
              <div
                className={`p-3 rounded border text-xs flex items-start gap-2 ${
                  dlpStatus === 'Breach'
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : 'bg-[#FDF8EE] border-[#B48A3E]/30 text-[#0F2342]'
                }`}
              >
                {dlpStatus === 'Breach' ? (
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle className="w-4 h-4 text-[#B48A3E] shrink-0 mt-0.5" />
                )}
                <span>
                  {dlpStatus === 'Breach'
                    ? `Statutory breach flagged: ${activeComplaints.length} active defect(s) must be repaired by ${road.contractor_name} at zero municipal cost.`
                    : `Statutory rectification accountability record under Clause 34 for ${road.contractor_name}.`}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bulk Stretch Repair Confirmation Modal */}
      <AnimatePresence>
        {repairModalOpen && (
          <motion.div
            key="repair-modal-backdrop"
            variants={backdropVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/20 backdrop-blur-[1px]"
            onClick={() => setRepairModalOpen(false)}
          >
            <motion.form
              key="repair-modal-dialog"
              variants={modalVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              onSubmit={handleConfirmBulkRepair}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-xl border border-[#E2E8F0] shadow-2xl max-w-md w-full overflow-hidden"
            >
              <div className="px-5 py-4 bg-[#0F2342] text-white border-b border-[#1E3A5F]">
                <h3 className="text-base font-serif font-bold">
                  Mark Stretch Repaired
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  {road.name} — resolves all {activeComplaints.length} active complaint
                  {activeComplaints.length === 1 ? '' : 's'} and restores RHI toward {road.base_rhi ?? 100}/100.
                </p>
              </div>
              <div className="p-5 space-y-4 bg-[#FAF9F6]">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                    Repair Notes (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={repairNotes}
                    onChange={(e) => setRepairNotes(e.target.value)}
                    placeholder="e.g., Full-width milling & resurfacing completed across affected chainage."
                    className="w-full bg-white border border-[#CBD5E1] rounded-lg px-3 py-2 text-xs text-[#0F2342] focus:outline-none focus:border-[#0F2342]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                    Total Repair Spend (₹ Cr, Optional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={repairCostCr}
                    onChange={(e) => setRepairCostCr(e.target.value)}
                    placeholder="0.00"
                    className="w-full bg-white border border-[#CBD5E1] rounded-lg px-3 py-2 text-xs font-mono text-[#0F2342] focus:outline-none focus:border-[#0F2342] tabular-nums"
                  />
                </div>
              </div>
              <div className="px-5 py-3.5 bg-white border-t border-[#E2E8F0] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRepairModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold text-[#64748B] hover:text-[#0F2342]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#107548] hover:bg-[#0D603B] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-50 cursor-pointer"
                >
                  {isPending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>Confirm Repair</span>
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
