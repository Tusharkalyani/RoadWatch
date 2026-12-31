import React, { useState, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  X,
  Shield,
  AlertTriangle,
  CheckCircle,
  CheckCircle2,
  DollarSign,
  PlusCircle,
  Phone,
  UserCheck,
  ShieldAlert,
  ShieldCheck,
  ArrowRight,
  Loader2,
  Wrench,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useRoadWatch } from '../context/RoadWatchContext';
import { drawerRightVariants, stepSwapVariants } from '../utils/motion';
import {
  DLP_STATUS_BADGES,
  casePath,
  contractorPath,
  formatLakhs,
  isActiveStatus,
  isDemoContact,
  roadPath,
} from '../utils/navigation';

function RoadDetailDrawerBody({ road, onClose, onSelectComplaint }) {
  const navigate = useNavigate();
  const {
    roads,
    complaints,
    activeRole,
    pendingIds,
    setPrefilledRoadForInspect,
    markRoadRepaired,
  } = useRoadWatch();

  const [repairOpen, setRepairOpen] = useState(false);
  const [repairNotes, setRepairNotes] = useState('');
  const [repairCostCr, setRepairCostCr] = useState('');

  // Close drawer on Escape
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Always prefer freshest road object from context
  const liveRoad = roads.find((r) => r.id === road.id) || road;
  const linkedComplaints = complaints.filter((c) => c.road_id === liveRoad.id);
  const displayComplaints =
    linkedComplaints.length > 0 ? linkedComplaints : liveRoad.complaints || [];
  const activeCount = displayComplaints.filter((c) => isActiveStatus(c.status)).length;
  const resolvedCount = displayComplaints.length - activeCount;

  const isPending =
    pendingIds.has(`road-${liveRoad.id}`) || pendingIds.has(String(liveRoad.id));

  const sanctioned = liveRoad.budget_sanctioned || 0;
  const released = liveRoad.budget_released || 0;
  const spent = liveRoad.budget_spent || 0;
  const unspent = liveRoad.budget_unspent ?? Math.max(0, released - spent);

  const maxBudget = Math.max(sanctioned, released, spent, 1);
  const sanctionedPct = Math.min(100, (sanctioned / maxBudget) * 100);
  const releasedPct = Math.min(100, (released / maxBudget) * 100);
  const spentPct = Math.min(100, (spent / maxBudget) * 100);

  const isOverReleased = released > sanctioned;
  const overReleaseDiff = (released - sanctioned).toFixed(1);
  const healthScore = Number(liveRoad.road_health_score) || 0;
  const isFiscalIrregularity = spent > 0.85 * released && healthScore < 45;
  const dlpStatus = liveRoad.dlp_status || 'N/A';

  const healthBadge =
    healthScore >= 70
      ? { label: 'Optimal Condition', color: 'text-emerald-700 bg-emerald-50 border-emerald-200' }
      : healthScore >= 40
      ? { label: 'Moderate Wear', color: 'text-amber-700 bg-amber-50 border-amber-200' }
      : { label: 'Severe Distress', color: 'text-rose-700 bg-rose-50 border-rose-200' };

  const handleLaunchInspector = () => {
    setPrefilledRoadForInspect(liveRoad);
    if (onClose) onClose();
    navigate(`/inspect?roadId=${encodeURIComponent(liveRoad.id)}`);
  };

  const handleConfirmStretchRepair = async (e) => {
    e.preventDefault();
    const res = await markRoadRepaired(liveRoad.id, {
      resolution_notes: repairNotes.trim() || undefined,
      resolved_by_role: activeRole,
      repair_cost_cr: repairCostCr !== '' ? Number(repairCostCr) : undefined,
    });
    if (res.ok) {
      setRepairNotes('');
      setRepairCostCr('');
      setRepairOpen(false);
    }
  };

  return (
    <motion.aside
      key="road-detail-drawer"
      variants={drawerRightVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="absolute inset-y-0 right-0 z-30 w-full sm:w-[480px] max-w-full bg-white border-l border-[#E2E8F0] shadow-[-10px_0_30px_-8px_rgba(15,35,66,0.18)] flex flex-col"
    >
      {/* Imperial Navy Header */}
      <div className="px-6 pt-5 pb-6 bg-[#0F2342] text-white flex items-start justify-between border-b border-[#1E3A5F] shrink-0">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="text-[10px] font-sans font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-[#B48A3E]/20 text-[#B48A3E] border border-[#B48A3E]/30 font-mono">
              {liveRoad.road_type} Highway
            </span>
            {liveRoad.bbmp_division && (
              <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-white/10 text-slate-200 border border-white/20">
                {liveRoad.bbmp_division} Division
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
          </div>
          <h2 className="text-xl font-serif font-bold text-white tracking-tight leading-snug">
            {liveRoad.name}
          </h2>
          <div className="text-[11px] text-slate-300 font-mono mt-1">
            Way ID: {liveRoad.osm_way_id}{' '}
            {liveRoad.length_km ? `• Length: ${liveRoad.length_km} km` : ''}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Drawer Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto drawer-scroll p-6 space-y-5 bg-[#FAF9F6]">
        {/* Health Index Card */}
        <div className="bg-white p-5 rounded-lg border border-[#E2E8F0] shadow-sm space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#0F2342] flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-[#B48A3E]" />
              Road Health Index (RHI)
            </span>
            <span className={`text-[11px] px-2.5 py-0.5 rounded-full border font-semibold ${healthBadge.color}`}>
              {healthBadge.label}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-serif font-bold text-[#0F2342] tabular-nums">
                {healthScore}
              </span>
              <span className="text-xs font-semibold text-[#64748B]">/ 100</span>
            </div>
            {liveRoad.base_rhi != null && (
              <span className="text-[11px] font-mono text-[#64748B] tabular-nums">
                Base RHI: {liveRoad.base_rhi}
              </span>
            )}
          </div>

          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden border border-[#E2E8F0]">
            <div
              className={`h-full rounded-full transition-all duration-500 ease-out ${
                healthScore >= 70 ? 'bg-[#107548]' : healthScore >= 40 ? 'bg-[#C27803]' : 'bg-[#B91C1C]'
              }`}
              style={{ width: `${Math.min(100, Math.max(0, healthScore))}%` }}
            />
          </div>

          {/* Bulk Stretch Repair Trigger */}
          {activeCount > 0 && !repairOpen && (
            <button
              type="button"
              disabled={isPending}
              onClick={() => setRepairOpen(true)}
              className="w-full mt-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-[#107548] border border-emerald-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Mark Stretch Repaired ({activeCount} active)</span>
            </button>
          )}

          <AnimatePresence>
            {repairOpen && (
              <motion.form
                key="inline-repair-form"
                variants={stepSwapVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                onSubmit={handleConfirmStretchRepair}
                className="mt-2 p-3 rounded-lg bg-[#FAF9F6] border border-emerald-200 space-y-2.5"
              >
                <div className="text-[11px] font-bold text-[#0F2342]">
                  Confirm repair of all {activeCount} active defect{activeCount === 1 ? '' : 's'}
                </div>
                <input
                  type="text"
                  value={repairNotes}
                  onChange={(e) => setRepairNotes(e.target.value)}
                  placeholder="Repair notes (optional)"
                  className="w-full bg-white border border-[#CBD5E1] rounded px-2.5 py-1.5 text-xs text-[#0F2342] focus:outline-none focus:border-[#0F2342]"
                />
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={repairCostCr}
                    onChange={(e) => setRepairCostCr(e.target.value)}
                    placeholder="Cost (₹ Cr, optional)"
                    className="flex-1 bg-white border border-[#CBD5E1] rounded px-2.5 py-1.5 text-xs font-mono text-[#0F2342] focus:outline-none focus:border-[#0F2342] tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => setRepairOpen(false)}
                    className="px-2.5 py-1.5 text-[11px] text-[#64748B] hover:text-[#0F2342]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#107548] hover:bg-[#0D603B] text-white text-[11px] font-bold disabled:opacity-50"
                  >
                    {isPending ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3 h-3" />
                    )}
                    <span>Confirm</span>
                  </button>
                </div>
              </motion.form>
            )}
          </AnimatePresence>
        </div>

        {/* Defect Liability Period (DLP) Warranty Record */}
        {liveRoad.dlp_expiry_date && (
          <div className="bg-white p-5 rounded-lg border border-[#E2E8F0] space-y-2.5 shadow-sm">
            <div className="flex items-center justify-between">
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
              Handover: <span className="font-mono text-[#0F2342]">{liveRoad.completion_date || 'N/A'}</span> • Expiry:{' '}
              <span className="font-mono text-[#B48A3E] font-bold">{liveRoad.dlp_expiry_date}</span>
              {liveRoad.last_repaired_date ? (
                <div className="text-[11px] text-[#64748B] mt-0.5 font-mono">
                  Last Repaired: {liveRoad.last_repaired_date}
                </div>
              ) : null}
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
                  ? `Active warranty breach: ${activeCount} open defect(s) require zero-cost rectification by ${liveRoad.contractor_name}.`
                  : `Contractor ${liveRoad.contractor_name} is statutorily liable to rectify structural ruts and potholes under Clause 34.`}
              </span>
            </div>
          </div>
        )}

        {/* Assigned Contractor & Civic Engineers */}
        <div className="bg-white p-5 rounded-lg border border-[#E2E8F0] space-y-4 shadow-sm">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#64748B] block mb-1">
              Infrastructure Contractor
            </span>
            <Link
              to={contractorPath(liveRoad.contractor_name)}
              onClick={() => onClose && onClose()}
              className="text-sm font-serif font-bold text-[#0F2342] hover:text-[#B48A3E] hover:underline transition-colors inline-block"
            >
              {liveRoad.contractor_name}
            </Link>
          </div>

          {(liveRoad.executive_engineer || liveRoad.asst_engineer) && (
            <div className="pt-3 border-t border-[#E2E8F0] space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block flex items-center gap-1">
                <UserCheck className="w-3.5 h-3.5 text-[#B48A3E]" />
                Supervising Public Engineers
              </span>

              {liveRoad.executive_engineer && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#FAF9F6] p-2.5 rounded border border-[#E2E8F0]">
                  <div>
                    <span className="text-[#64748B] text-[10px] block font-medium">Executive Engineer</span>
                    <span className="font-semibold text-[#0F2342]">{liveRoad.executive_engineer}</span>
                  </div>
                  {liveRoad.ee_contact &&
                    (isDemoContact(liveRoad.ee_contact) ? (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white text-[#64748B] border border-[#E2E8F0] font-mono text-[10px] break-words">
                        <Phone className="w-3 h-3 text-[#B48A3E] shrink-0" />
                        <span>{liveRoad.ee_contact}</span>
                      </span>
                    ) : (
                      <a
                        href={`tel:${liveRoad.ee_contact}`}
                        className="flex items-center gap-1 px-2.5 py-1 rounded bg-white text-[#B48A3E] hover:text-[#0F2342] border border-[#E2E8F0] font-mono text-[11px]"
                      >
                        <Phone className="w-3 h-3" />
                        <span>{liveRoad.ee_contact}</span>
                      </a>
                    ))}
                </div>
              )}

              {liveRoad.asst_engineer && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#FAF9F6] p-2.5 rounded border border-[#E2E8F0]">
                  <div>
                    <span className="text-[#64748B] text-[10px] block font-medium">Assistant Engineer</span>
                    <span className="font-semibold text-[#0F2342]">{liveRoad.asst_engineer}</span>
                  </div>
                  {liveRoad.ae_contact &&
                    (isDemoContact(liveRoad.ae_contact) ? (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white text-[#64748B] border border-[#E2E8F0] font-mono text-[10px] break-words">
                        <Phone className="w-3 h-3 text-[#B48A3E] shrink-0" />
                        <span>{liveRoad.ae_contact}</span>
                      </span>
                    ) : (
                      <a
                        href={`tel:${liveRoad.ae_contact}`}
                        className="flex items-center gap-1 px-2.5 py-1 rounded bg-white text-[#B48A3E] hover:text-[#0F2342] border border-[#E2E8F0] font-mono text-[11px]"
                      >
                        <Phone className="w-3 h-3" />
                        <span>{liveRoad.ae_contact}</span>
                      </a>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 3-Level Budget Comparison Bar */}
        <div className="bg-white p-5 rounded-lg border border-[#E2E8F0] space-y-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#0F2342] flex items-center gap-1.5">
              <DollarSign className="w-4 h-4 text-[#B48A3E]" />
              3-Level Fiscal Budget Integrity
            </span>
            <span className="text-[11px] font-mono text-[#64748B]">INR (Lakhs / Cr)</span>
          </div>

          {isOverReleased && (
            <div className="p-3 rounded bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <strong className="font-bold">AUDIT IRREGULARITY:</strong> Released grant ({formatLakhs(released)}) exceeds sanctioned appropriation ({formatLakhs(sanctioned)}) by ₹{overReleaseDiff} Lakhs without cabinet revision!
              </div>
            </div>
          )}

          {isFiscalIrregularity && !isOverReleased && (
            <div className="p-3 rounded bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <strong className="font-bold">EXPENDITURE ANOMALY:</strong> Over 85% of allocated public funds spent ({formatLakhs(spent)}), yet the road remains severely distressed ({healthScore}/100).
              </div>
            </div>
          )}

          <div className="space-y-1">
            <div className="flex justify-between text-xs font-medium">
              <span className="text-[#64748B]">1. Sanctioned Appropriation</span>
              <span className="font-mono text-[#0F2342] font-semibold tabular-nums">{formatLakhs(sanctioned)}</span>
            </div>
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-slate-400 rounded-full transition-all duration-500 ease-out" style={{ width: `${sanctionedPct}%` }} />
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
                className={`h-full rounded-full transition-all duration-500 ease-out ${isOverReleased ? 'bg-rose-600' : 'bg-[#0F2342]'}`}
                style={{ width: `${releasedPct}%` }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-xs font-medium">
              <span className="text-[#64748B]">3. Invoiced by Contractor</span>
              <span className="font-mono text-[#0F2342] font-semibold tabular-nums">{formatLakhs(spent)}</span>
            </div>
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-[#B48A3E] rounded-full transition-all duration-500 ease-out" style={{ width: `${spentPct}%` }} />
            </div>
          </div>

          <div className="text-[11px] text-[#64748B] flex justify-between pt-1 font-mono tabular-nums border-t border-slate-100">
            <span>Utilization: {sanctioned > 0 ? ((spent / sanctioned) * 100).toFixed(1) : '0.0'}%</span>
            <span>Unspent Balance: {formatLakhs(unspent)}</span>
          </div>
        </div>

        {/* Complaints on this Road */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold uppercase tracking-wider text-[#64748B]">
              Reported Defects ({displayComplaints.length})
            </span>
            <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
              {activeCount} active · {resolvedCount} resolved
            </span>
          </div>

          {displayComplaints.length === 0 ? (
            <p className="text-xs text-[#64748B] italic">No defects recorded on this stretch.</p>
          ) : (
            <div className="space-y-2">
              {displayComplaints.map((c) => {
                const active = isActiveStatus(c.status);
                return (
                  <div
                    key={c.id || c.tracking_id}
                    onClick={() => onSelectComplaint && onSelectComplaint(c)}
                    className="p-3 rounded-lg bg-white border border-[#E2E8F0] hover:border-[#B48A3E] cursor-pointer transition-all flex items-center justify-between text-xs shadow-2xs group"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          !active
                            ? 'bg-[#107548]'
                            : c.severity === 'Critical'
                            ? 'bg-[#B91C1C]'
                            : c.severity === 'High'
                            ? 'bg-[#EA580C]'
                            : 'bg-[#C27803]'
                        }`}
                      />
                      <Link
                        to={casePath(c.tracking_id)}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onClose) onClose();
                        }}
                        className="font-mono text-[#0F2342] font-bold hover:text-[#B48A3E] hover:underline transition-colors"
                      >
                        {c.tracking_id}
                      </Link>
                      <span className="text-[#64748B]">• {c.damage_type}</span>
                    </div>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded font-medium border ${
                        !active
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Footer: Profile Deep-Link + Single Primary Action Button */}
      <div className="p-4 bg-white border-t border-[#E2E8F0] space-y-2 shrink-0">
        <Link
          to={roadPath(liveRoad.id)}
          onClick={() => onClose && onClose()}
          className="group w-full flex items-center justify-center gap-2 py-2 px-4 rounded text-xs font-semibold text-[#0F2342] bg-[#FAF9F6] hover:bg-slate-100 border border-[#CBD5E1] transition-colors"
        >
          <span>View Full Road Profile</span>
          <ArrowRight className="w-3.5 h-3.5 text-[#B48A3E] rw-nudge" />
        </Link>
        <button
          type="button"
          onClick={handleLaunchInspector}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded text-xs font-bold uppercase tracking-wider bg-[#0F2342] hover:bg-[#162D4F] text-white transition-colors shadow-sm"
        >
          <PlusCircle className="w-4 h-4 text-[#B48A3E]" />
          <span>+ Log Defect on This Road</span>
        </button>
      </div>
    </motion.aside>
  );
}

export default function RoadDetailDrawer({ road, onClose, onSelectComplaint }) {
  const lastRoadRef = useRef(road);
  if (road) lastRoadRef.current = road;

  return (
    <AnimatePresence>
      {road && (
        <RoadDetailDrawerBody
          key="road-detail-drawer"
          road={road || lastRoadRef.current}
          onClose={onClose}
          onSelectComplaint={onSelectComplaint}
        />
      )}
    </AnimatePresence>
  );
}
