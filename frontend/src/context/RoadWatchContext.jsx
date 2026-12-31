import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from 'react';
import axios from 'axios';
import {
  computeActiveDeduction,
  computeOptimisticDlpStatus,
  getSlaInfo,
  isActiveStatus,
  isResolvedStatus,
} from '../utils/navigation';

const RoadWatchContext = createContext(null);

function matchesTicket(complaint, ticketOrId) {
  if (!complaint || ticketOrId === undefined || ticketOrId === null) return false;
  const target = String(ticketOrId).trim().toLowerCase();
  return (
    String(complaint.id) === target ||
    String(complaint.tracking_id || '').trim().toLowerCase() === target
  );
}

function recalcRoadOptimistic(road, allComplaints) {
  const linked = allComplaints.filter((c) => c.road_id === road.id);
  const active = linked.filter((c) => isActiveStatus(c.status));
  const deduction = computeActiveDeduction(active);
  const baseRhi =
    road.base_rhi != null
      ? Number(road.base_rhi)
      : Math.min(
          100,
          Math.max(
            0,
            (Number(road.road_health_score) || 0) +
              computeActiveDeduction(road.complaints || [])
          )
        );
  const nextRhi = Number(Math.max(0, Math.min(100, baseRhi - deduction)).toFixed(1));
  const nextDlp = computeOptimisticDlpStatus(road.dlp_expiry_date, active.length);

  return {
    ...road,
    base_rhi: Number(baseRhi.toFixed(1)),
    road_health_score: nextRhi,
    active_complaints_count: active.length,
    open_complaints_count: active.length,
    total_complaints_count: linked.length,
    dlp_status: nextDlp,
    complaints: linked.map((c) => ({
      id: c.id,
      tracking_id: c.tracking_id,
      damage_type: c.damage_type,
      severity: c.severity,
      status: c.status,
      created_at: c.created_at,
      resolved_at: c.resolved_at || null,
    })),
  };
}

function recomputeSummaryOptimistic(prevStats, nextRoads, nextComplaints) {
  const totalRoads = nextRoads.length;
  const totalComplaints = nextComplaints.length;

  let activeCount = 0;
  let openOnly = 0;
  let ackCount = 0;
  let inProgCount = 0;
  let pendingVerifCount = 0;
  let reopenedCount = 0;
  let resolvedCount = 0;
  let criticalCount = 0;
  let overdueCount = 0;
  let recent24hCount = 0;
  let aiVerifiedCount = 0;
  const cutoff24hMs = Date.now() - 24 * 60 * 60 * 1000;

  for (const c of nextComplaints) {
    if (c.created_at) {
      const ts = new Date(c.created_at).getTime();
      if (!Number.isNaN(ts) && ts >= cutoff24hMs) recent24hCount += 1;
    }
    const src = String(c.detection_source || 'AI-Detected').trim();
    const aiConf = c.ai_confidence !== undefined ? c.ai_confidence : c.confidence;
    if (src !== 'User-Reported' && (Number(aiConf) || 0) > 0) aiVerifiedCount += 1;
    const st = String(c.status || 'Open').trim();
    if (isResolvedStatus(st)) {
      resolvedCount += 1;
      continue;
    }
    activeCount += 1;
    if (st === 'Open') openOnly += 1;
    else if (st === 'Acknowledged') ackCount += 1;
    else if (st === 'In Progress') inProgCount += 1;
    else if (st === 'Pending Verification') pendingVerifCount += 1;
    else if (st === 'Reopened') reopenedCount += 1;

    if (c.severity === 'Critical') criticalCount += 1;
    if (getSlaInfo(c.sla_deadline).overdue) overdueCount += 1;
  }

  let rhiSum = 0;
  let sanctionedLakhs = 0;
  let releasedLakhs = 0;
  let spentLakhs = 0;
  let unspentLakhs = 0;
  let dlpTracked = 0;
  let dlpActive = 0;
  let dlpBreach = 0;
  let healthyStretches = 0;
  let criticalStretches = 0;
  let nhStretches = 0;
  let shStretches = 0;
  let municipalStretches = 0;
  let totalKmAudited = 0;

  for (const r of nextRoads) {
    const rhiVal = Number(r.road_health_score) || 0;
    rhiSum += rhiVal;
    if (rhiVal >= 50) healthyStretches += 1;
    else criticalStretches += 1;
    const rtype = String(r.road_type || '').trim().toUpperCase();
    if (rtype === 'NH') nhStretches += 1;
    else if (rtype === 'SH') shStretches += 1;
    else municipalStretches += 1;
    totalKmAudited += Number(r.length_km) || 0;
    sanctionedLakhs += Number(r.budget_sanctioned) || 0;
    releasedLakhs += Number(r.budget_released) || 0;
    spentLakhs += Number(r.budget_spent) || 0;
    unspentLakhs += Number(r.budget_unspent) || 0;
    if (r.dlp_status && r.dlp_status !== 'N/A') dlpTracked += 1;
    if (r.dlp_status === 'Active' || r.dlp_status === 'Breach') dlpActive += 1;
    if (r.dlp_status === 'Breach') dlpBreach += 1;
  }

  const avgRhi = totalRoads > 0 ? Number((rhiSum / totalRoads).toFixed(1)) : 0;
  const sLakhs = Number(sanctionedLakhs.toFixed(2));
  const rLakhs = Number(releasedLakhs.toFixed(2));
  const spLakhs = Number(spentLakhs.toFixed(2));
  const unLakhs = Number(unspentLakhs.toFixed(2));
  const unutilizedLakhs = Number(Math.max(0, sLakhs - spLakhs).toFixed(2));
  const unutilizedCr = Number((unutilizedLakhs / 100).toFixed(2));
  const utilPct = sLakhs > 0 ? Number(((spLakhs / sLakhs) * 100).toFixed(1)) : 0;
  const relUtilPct = rLakhs > 0 ? Number(((spLakhs / rLakhs) * 100).toFixed(1)) : 0;

  return {
    ...(prevStats || {}),
    total_roads: totalRoads,
    total_stretches: totalRoads,
    total_km_audited: Number(totalKmAudited.toFixed(1)),
    healthy_stretches_count: healthyStretches,
    critical_stretches_count: criticalStretches,
    nh_stretches_count: nhStretches,
    sh_stretches_count: shStretches,
    municipal_stretches_count: municipalStretches,
    total_complaints: totalComplaints,
    open_complaints: activeCount,
    active_sla_complaints: activeCount,
    open_only_complaints: openOnly,
    acknowledged_complaints: ackCount,
    in_progress_complaints: inProgCount,
    pending_verification_complaints: pendingVerifCount,
    reopened_complaints: reopenedCount,
    resolved_complaints: resolvedCount,
    resolved_complaints_count: resolvedCount,
    recent_24h_complaints_count: recent24hCount,
    critical_alerts: criticalCount,
    critical_sla_count: criticalCount,
    overdue_sla_count: overdueCount,
    average_health_score: avgRhi,
    avg_rhi: avgRhi,
    avg_road_health: avgRhi,
    dlp_tracked_count: dlpTracked,
    dlp_active_count: dlpActive,
    dlp_breach_count: dlpBreach,
    total_sanctioned_cr: Number((sLakhs / 100).toFixed(2)),
    total_released_cr: Number((rLakhs / 100).toFixed(2)),
    total_spent_cr: Number((spLakhs / 100).toFixed(2)),
    unutilized_cr: unutilizedCr,
    utilization_pct: utilPct,
    budget_summary: {
      sanctioned_lakhs: sLakhs,
      released_lakhs: rLakhs,
      spent_lakhs: spLakhs,
      unspent_lakhs: unLakhs,
      unutilized_lakhs: unutilizedLakhs,
      sanctioned_cr: Number((sLakhs / 100).toFixed(2)),
      released_cr: Number((rLakhs / 100).toFixed(2)),
      spent_cr: Number((spLakhs / 100).toFixed(2)),
      unutilized_cr: unutilizedCr,
      utilization_pct: utilPct,
      released_utilization_pct: relUtilPct,
    },
    pipeline_stages: {
      captured: totalComplaints,
      ai_verified: aiVerifiedCount,
      dlp_flagged: dlpBreach,
      sla_escalated: activeCount,
      repaired_verified: resolvedCount,
    },
  };
}

export function RoadWatchProvider({ children }) {
  const [currentRegion, setCurrentRegion] = useState('BLR'); // 'BLR' (default) | 'MP'
  const [roads, setRoads] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [contractors, setContractors] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [error, setError] = useState(null);
  const [pendingIds, setPendingIds] = useState(() => new Set());
  const [toasts, setToasts] = useState([]);

  // Inspector, Modal & Workspace UI state
  const [selectedRoad, setSelectedRoad] = useState(null);
  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [prefilledRoadForInspect, setPrefilledRoadForInspect] = useState(null);
  const [activeRole, setActiveRole] = useState('Executive Auditor');
  const [assistantOpen, setAssistantOpen] = useState(false);

  // Refs for atomic snapshots inside async callbacks
  const stateRef = useRef({
    roads: [],
    complaints: [],
    contractors: [],
    stats: null,
    selectedRoad: null,
    selectedComplaint: null,
    currentRegion: 'BLR',
  });

  useEffect(() => {
    stateRef.current = {
      roads,
      complaints,
      contractors,
      stats,
      selectedRoad,
      selectedComplaint,
      currentRegion,
    };
  }, [roads, complaints, contractors, stats, selectedRoad, selectedComplaint, currentRegion]);

  const toastTimersRef = useRef(new Map());

  const dismissToast = useCallback((id) => {
    const t = toastTimersRef.current.get(id);
    if (t) {
      clearTimeout(t);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const addToast = useCallback(
    ({ message, detail = null, tone = 'success', actionLabel = null, actionTo = null, durationMs = null }) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const ttl = durationMs ?? (tone === 'error' ? 6500 : 4500);
      setToasts((prev) => [...prev.slice(-3), { id, message, detail, tone, actionLabel, actionTo }]);
      const timer = setTimeout(() => {
        dismissToast(id);
      }, ttl);
      toastTimersRef.current.set(id, timer);
      return id;
    },
    [dismissToast]
  );

  useEffect(() => {
    return () => {
      toastTimersRef.current.forEach((timer) => clearTimeout(timer));
      toastTimersRef.current.clear();
    };
  }, []);

  const markPending = useCallback((keys, add) => {
    const arr = (Array.isArray(keys) ? keys : [keys])
      .filter((k) => k !== undefined && k !== null)
      .map((k) => String(k));
    if (arr.length === 0) return;
    setPendingIds((prev) => {
      const next = new Set(prev);
      for (const k of arr) {
        if (add) next.add(k);
        else next.delete(k);
      }
      return next;
    });
  }, []);

  const fetchSeqRef = useRef(0);
  const retryTimerRef = useRef(null);

  const fetchData = useCallback(
    async (region = currentRegion, { silent = false, retryCount = 0 } = {}) => {
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      const seq = ++fetchSeqRef.current;

      try {
        if (silent) {
          setSyncing(true);
        } else {
          setLoading(true);
        }
        setError(null);
        const [roadsRes, compRes, statsRes, contractorsRes] = await Promise.all([
          axios.get(`/api/roads?region=${region}&limit=1000`),
          axios.get(`/api/complaints?region=${region}`),
          axios.get(`/api/overview?region=${region}`),
          axios.get(`/api/contractors?region=${region}`),
        ]);

        // Discard stale responses if user switched region mid-flight
        if (seq !== fetchSeqRef.current) return;

        const nextRoads = roadsRes.data || [];
        const nextComplaints = compRes.data || [];
        setRoads(nextRoads);
        setComplaints(nextComplaints);
        setStats(statsRes.data || null);
        setContractors(contractorsRes.data || []);
        setLastSyncedAt(new Date());

        setSelectedRoad((prevSelected) => {
          if (!prevSelected) return null;
          const match = nextRoads.find((r) => r.id === prevSelected.id);
          return match || prevSelected;
        });

        setSelectedComplaint((prevSelected) => {
          if (!prevSelected) return null;
          const match = nextComplaints.find(
            (c) => c.id === prevSelected.id || c.tracking_id === prevSelected.tracking_id
          );
          return match || prevSelected;
        });
      } catch (err) {
        if (seq !== fetchSeqRef.current) return;
        console.error('Failed to fetch RoadWatch data:', err);
        setError(
          'Could not connect to the backend server. Please verify FastAPI is running on port 8000.'
        );
        // Auto-retry transient backend restart hiccups without wiping already-loaded data
        if (!silent && retryCount < 2) {
          retryTimerRef.current = setTimeout(() => {
            fetchData(region, { silent: false, retryCount: retryCount + 1 });
          }, 1500);
        }
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoading(false);
          setSyncing(false);
        }
      }
    },
    [currentRegion]
  );

  useEffect(() => {
    fetchData(currentRegion);
    return () => {
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [currentRegion]);

  const changeRegion = useCallback((newRegion) => {
    if (newRegion !== stateRef.current.currentRegion) {
      setSelectedRoad(null);
      setSelectedComplaint(null);
      setCurrentRegion(newRegion);
    }
  }, []);

  const restoreSnapshot = useCallback((snapshot) => {
    setRoads(snapshot.roads);
    setComplaints(snapshot.complaints);
    setContractors(snapshot.contractors);
    setStats(snapshot.stats);
    setSelectedRoad(snapshot.selectedRoad);
    setSelectedComplaint(snapshot.selectedComplaint);
  }, []);

  const applyCanonicalMutationResult = useCallback(
    (data) => {
      const updatedComplaint = data?.complaint || null;
      const updatedRoad = data?.updated_road || data?.road || null;
      const nextSummary = data?.summary || null;

      if (updatedComplaint) {
        setComplaints((prev) => {
          const exists = prev.some(
            (c) => c.id === updatedComplaint.id || c.tracking_id === updatedComplaint.tracking_id
          );
          if (exists) {
            return prev.map((c) =>
              c.id === updatedComplaint.id || c.tracking_id === updatedComplaint.tracking_id
                ? { ...c, ...updatedComplaint }
                : c
            );
          }
          return [updatedComplaint, ...prev];
        });
        setSelectedComplaint((prev) =>
          prev && (prev.id === updatedComplaint.id || prev.tracking_id === updatedComplaint.tracking_id)
            ? { ...prev, ...updatedComplaint }
            : prev
        );
      }

      if (updatedRoad) {
        setRoads((prev) =>
          prev.map((r) => (r.id === updatedRoad.id ? { ...r, ...updatedRoad } : r))
        );
        setSelectedRoad((prev) =>
          prev && prev.id === updatedRoad.id ? { ...prev, ...updatedRoad } : prev
        );
      }

      if (nextSummary && (!nextSummary.region || nextSummary.region === stateRef.current.currentRegion)) {
        setStats(nextSummary);
      }
    },
    []
  );

  /**
   * Adds an already-created complaint into state with exact backend-matched
   * severity penalties, recalculates summary & road DLP, and silently syncs.
   */
  const addNewComplaint = useCallback(
    (newComplaint, serverData = null) => {
      if (!newComplaint) return;

      if (serverData && (serverData.updated_road || serverData.summary)) {
        applyCanonicalMutationResult({
          complaint: newComplaint,
          updated_road: serverData.updated_road,
          summary: serverData.summary,
        });
      } else {
        const snap = stateRef.current;
        const exists = snap.complaints.some(
          (c) => c.id === newComplaint.id || c.tracking_id === newComplaint.tracking_id
        );
        const nextComplaints = exists ? snap.complaints : [newComplaint, ...snap.complaints];
        const nextRoads = newComplaint.road_id
          ? snap.roads.map((r) =>
              r.id === newComplaint.road_id ? recalcRoadOptimistic(r, nextComplaints) : r
            )
          : snap.roads;
        const nextSummary = recomputeSummaryOptimistic(snap.stats, nextRoads, nextComplaints);

        setComplaints(nextComplaints);
        setRoads(nextRoads);
        setStats(nextSummary);
        setSelectedRoad((prev) =>
          prev && prev.id === newComplaint.road_id
            ? nextRoads.find((r) => r.id === prev.id) || prev
            : prev
        );
      }

      fetchData(stateRef.current.currentRegion, { silent: true });
    },
    [applyCanonicalMutationResult, fetchData]
  );

  /**
   * Centralized complaint creation mutation (supports both multipart AI detection
   * via FormData -> POST /api/complaints/detect AND JSON -> POST /api/complaints).
   */
  const submitComplaint = useCallback(
    async (payload) => {
      const snap = { ...stateRef.current };
      const isFormData = typeof FormData !== 'undefined' && payload instanceof FormData;
      const pendingKey = isFormData ? 'inspect-submit' : `new-${payload?.road_id || 'road'}`;
      markPending([pendingKey, payload?.road_id], true);

      try {
        let res;
        if (isFormData) {
          res = await axios.post('/api/complaints/detect', payload, {
            headers: { 'Content-Type': 'multipart/form-data' },
          });
        } else {
          // Optimistic insert for deterministic JSON complaint filings
          const targetRoad = snap.roads.find((r) => r.id === Number(payload.road_id));
          const tempId = `temp-${Date.now()}`;
          const tempTicket = `${(targetRoad?.region || snap.currentRegion) === 'BLR' ? 'RW-BLR' : 'RW-2026'}-NEW`;
          const optimisticComp = {
            id: tempId,
            region: targetRoad?.region || snap.currentRegion,
            tracking_id: tempTicket,
            road_id: targetRoad?.id || payload.road_id || null,
            road_name: targetRoad?.name || 'Monitored Corridor',
            road_type: targetRoad?.road_type || 'MDR',
            damage_type: payload.damage_type || payload.defect_type || 'Pothole',
            severity: payload.severity || 'High',
            confidence:
              payload.detection_source === 'User-Reported'
                ? 0
                : payload.ai_confidence ?? payload.confidence ?? 0.9,
            ai_confidence:
              payload.detection_source === 'User-Reported'
                ? null
                : payload.ai_confidence ?? payload.confidence ?? null,
            detection_source: payload.detection_source || 'User-Reported',
            needs_human_review: Boolean(payload.needs_human_review),
            is_sample_data: false,
            latitude: payload.latitude ?? payload.lat ?? 12.945,
            longitude: payload.longitude ?? payload.lng ?? 77.585,
            routed_authority: payload.agency || 'Pending Routing',
            escalation_path: 'Statutory Escalation Ladder',
            sla_deadline: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
            status: payload.status || 'Open',
            evidence_image_url: payload.evidence_image_url || payload.evidence_url || '/static/evidence/blr_pothole_02.jpg',
            created_at: new Date().toISOString(),
          };
          const nextComplaints = [optimisticComp, ...snap.complaints];
          const nextRoads = targetRoad
            ? snap.roads.map((r) =>
                r.id === targetRoad.id ? recalcRoadOptimistic(r, nextComplaints) : r
              )
            : snap.roads;
          setComplaints(nextComplaints);
          setRoads(nextRoads);
          setStats(recomputeSummaryOptimistic(snap.stats, nextRoads, nextComplaints));

          res = await axios.post('/api/complaints', payload);
        }

        const data = res.data;
        const created = data?.complaint;
        const targetRegion = created?.region || snap.currentRegion;

        if (!isFormData) {
          // Replace optimistic temp record cleanly before full silent sync
          const withoutTemp = snap.complaints.filter(
            (c) => c.id !== created?.id && c.tracking_id !== created?.tracking_id
          );
          const mergedComplaints = created ? [created, ...withoutTemp] : withoutTemp;
          setComplaints(mergedComplaints);
        }

        if (created && targetRegion === snap.currentRegion) {
          applyCanonicalMutationResult(data);
        }

        await fetchData(stateRef.current.currentRegion, { silent: true });

        const roadName = data?.updated_road?.name || created?.road_name || 'Corridor';
        const rhiText =
          data?.updated_road?.road_health_score != null
            ? ` — ${roadName} RHI updated to ${data.updated_road.road_health_score}/100`
            : '';

        addToast({
          tone: 'success',
          message: created
            ? `${created.tracking_id} filed (${created.severity} ${created.damage_type})`
            : 'Defect complaint filed',
          detail: rhiText ? rhiText.replace(/^ — /, '') : undefined,
          actionLabel: created ? 'Open Case File' : null,
          actionTo: created ? `/cases/${encodeURIComponent(created.tracking_id)}` : null,
        });

        return { ok: true, data };
      } catch (err) {
        if (!isFormData) {
          restoreSnapshot(snap);
        }
        const msg =
          err?.response?.data?.detail || 'Failed to file defect complaint. Changes were rolled back.';
        addToast({
          tone: 'error',
          message: 'Complaint submission failed',
          detail: msg,
        });
        return { ok: false, error: msg };
      } finally {
        markPending([pendingKey, payload?.road_id], false);
      }
    },
    [addToast, applyCanonicalMutationResult, fetchData, markPending, restoreSnapshot]
  );

  /**
   * Optimistically updates a complaint's lifecycle status, notes, role,
   * optional after-image URL, and repair cost via PATCH /api/complaints/{ticketId}.
   * Reconciles with backend response & rolls back snapshot cleanly on failure.
   */
  const updateComplaintStatus = useCallback(
    async (ticketOrId, updatesOrStatus) => {
      const updates =
        typeof updatesOrStatus === 'string'
          ? { status: updatesOrStatus }
          : { ...(updatesOrStatus || {}) };

      const snap = { ...stateRef.current };
      const target = snap.complaints.find((c) => matchesTicket(c, ticketOrId));
      const identifier = target?.tracking_id || String(ticketOrId);
      const pendingKeys = [identifier, target?.id, target?.road_id].filter(Boolean);
      markPending(pendingKeys, true);

      // Step B: Instant Optimistic Update
      let optimisticRoad = null;
      if (target) {
        const nowIso = new Date().toISOString();
        const nextStatus = updates.status ?? target.status;
        const willBeResolved = isResolvedStatus(nextStatus);
        const updatedComp = {
          ...target,
          ...updates,
          status: nextStatus,
          resolved_at: willBeResolved ? target.resolved_at || nowIso : null,
          updated_at: nowIso,
        };

        const nextComplaints = snap.complaints.map((c) =>
          matchesTicket(c, ticketOrId) ? updatedComp : c
        );

        let nextRoads = snap.roads;
        if (target.road_id) {
          nextRoads = snap.roads.map((r) => {
            if (r.id !== target.road_id) return r;
            let adjustedRoad = { ...r };
            if (updates.repair_cost_cr !== undefined && updates.repair_cost_cr !== null) {
              const prevCost = Number(target.repair_cost_cr) || 0;
              const deltaLakhs = (Number(updates.repair_cost_cr) - prevCost) * 100;
              adjustedRoad.budget_spent = Number(
                Math.max(0, (Number(r.budget_spent) || 0) + deltaLakhs).toFixed(2)
              );
              adjustedRoad.budget_unspent = Number(
                Math.max(0, (Number(r.budget_released) || 0) - adjustedRoad.budget_spent).toFixed(2)
              );
            }
            const recomputed = recalcRoadOptimistic(adjustedRoad, nextComplaints);
            optimisticRoad = recomputed;
            return recomputed;
          });
        }

        const nextSummary = recomputeSummaryOptimistic(snap.stats, nextRoads, nextComplaints);
        setComplaints(nextComplaints);
        setRoads(nextRoads);
        setStats(nextSummary);
        setSelectedComplaint((prev) =>
          prev && matchesTicket(prev, ticketOrId) ? updatedComp : prev
        );
        if (optimisticRoad) {
          setSelectedRoad((prev) =>
            prev && prev.id === optimisticRoad.id ? optimisticRoad : prev
          );
        }
      }

      // Step C: Persist & Reconcile
      try {
        const res = await axios.patch(
          `/api/complaints/${encodeURIComponent(identifier)}`,
          updates
        );
        const data = res.data;
        applyCanonicalMutationResult(data);
        await fetchData(stateRef.current.currentRegion, { silent: true });

        const finalComp = data?.complaint || target;
        const finalRoad = data?.updated_road || optimisticRoad;
        const statusLabel = finalComp?.status || updates.status || 'Updated';
        const roadDetail = finalRoad
          ? `${finalRoad.name} RHI updated to ${finalRoad.road_health_score}/100`
          : undefined;

        addToast({
          tone: 'success',
          message: `${identifier} marked ${statusLabel}`,
          detail: roadDetail,
        });

        return { ok: true, data };
      } catch (err) {
        // Step D: Safe Rollback
        restoreSnapshot(snap);
        const msg =
          err?.response?.data?.detail || `Failed to update ${identifier}. Restored previous state.`;
        addToast({
          tone: 'error',
          message: `Update failed for ${identifier}`,
          detail: msg,
        });
        return { ok: false, error: msg };
      } finally {
        markPending(pendingKeys, false);
      }
    },
    [addToast, applyCanonicalMutationResult, fetchData, markPending, restoreSnapshot]
  );

  /**
   * Uploads repair completion photo + notes via POST /api/complaints/{ticketId}/repair-proof
   * with full optimistic status transition, backend reconciliation, and rollback.
   */
  const submitRepairProof = useCallback(
    async (ticketOrId, formData, optimisticMeta = {}) => {
      const snap = { ...stateRef.current };
      const target = snap.complaints.find((c) => matchesTicket(c, ticketOrId));
      const identifier = target?.tracking_id || String(ticketOrId);
      const pendingKeys = [identifier, target?.id, target?.road_id].filter(Boolean);
      markPending(pendingKeys, true);

      const targetStatus =
        optimisticMeta.status ||
        (formData instanceof FormData ? formData.get('status') : null) ||
        'Pending Verification';

      // Optimistic update before upload completes
      if (target) {
        const nowIso = new Date().toISOString();
        const willBeResolved = isResolvedStatus(targetStatus);
        const updatedComp = {
          ...target,
          status: targetStatus,
          resolution_notes:
            optimisticMeta.resolution_notes ?? target.resolution_notes,
          resolved_by_role:
            optimisticMeta.resolved_by_role ?? target.resolved_by_role,
          resolved_at: willBeResolved ? target.resolved_at || nowIso : null,
          updated_at: nowIso,
        };
        const nextComplaints = snap.complaints.map((c) =>
          matchesTicket(c, ticketOrId) ? updatedComp : c
        );
        const nextRoads = target.road_id
          ? snap.roads.map((r) =>
              r.id === target.road_id ? recalcRoadOptimistic(r, nextComplaints) : r
            )
          : snap.roads;
        setComplaints(nextComplaints);
        setRoads(nextRoads);
        setStats(recomputeSummaryOptimistic(snap.stats, nextRoads, nextComplaints));
        setSelectedComplaint((prev) =>
          prev && matchesTicket(prev, ticketOrId) ? updatedComp : prev
        );
      }

      try {
        const res = await axios.post(
          `/api/complaints/${encodeURIComponent(identifier)}/repair-proof`,
          formData,
          { headers: { 'Content-Type': 'multipart/form-data' } }
        );
        const data = res.data;
        applyCanonicalMutationResult(data);
        await fetchData(stateRef.current.currentRegion, { silent: true });

        const finalRoad = data?.updated_road;
        addToast({
          tone: 'success',
          message: `Repair proof logged — ${identifier} is ${data?.complaint?.status || targetStatus}`,
          detail: finalRoad
            ? `${finalRoad.name} RHI updated to ${finalRoad.road_health_score}/100`
            : undefined,
        });
        return { ok: true, data };
      } catch (err) {
        restoreSnapshot(snap);
        const msg =
          err?.response?.data?.detail || `Failed to submit repair proof for ${identifier}.`;
        addToast({
          tone: 'error',
          message: 'Repair proof upload failed',
          detail: msg,
        });
        return { ok: false, error: msg };
      } finally {
        markPending(pendingKeys, false);
      }
    },
    [addToast, applyCanonicalMutationResult, fetchData, markPending, restoreSnapshot]
  );

  /**
   * Bulk stretch repair action: resolves all active complaints on `roadId`,
   * restores RHI to base_rhi, clears DLP Breach, and refreshes all derived views.
   */
  const markRoadRepaired = useCallback(
    async (roadId, payload = {}) => {
      const snap = { ...stateRef.current };
      const numericId = Number(roadId);
      const targetRoad = snap.roads.find((r) => r.id === numericId);
      markPending([`road-${numericId}`, numericId], true);

      // Optimistic bulk update
      const nowIso = new Date().toISOString();
      const noteText =
        payload.resolution_notes?.trim() ||
        'Stretch-level repair completed and logged in civic audit.';
      const nextComplaints = snap.complaints.map((c) => {
        if (c.road_id === numericId && isActiveStatus(c.status)) {
          return {
            ...c,
            status: 'Resolved',
            resolved_at: nowIso,
            resolution_notes: noteText,
            resolved_by_role: payload.resolved_by_role || activeRole,
            updated_at: nowIso,
          };
        }
        return c;
      });

      const nextRoads = snap.roads.map((r) => {
        if (r.id !== numericId) return r;
        let adjusted = { ...r };
        if (payload.repair_cost_cr && Number(payload.repair_cost_cr) > 0) {
          const addedLakhs = Number(payload.repair_cost_cr) * 100;
          adjusted.budget_spent = Number(
            ((Number(r.budget_spent) || 0) + addedLakhs).toFixed(2)
          );
          adjusted.budget_unspent = Number(
            Math.max(0, (Number(r.budget_released) || 0) - adjusted.budget_spent).toFixed(2)
          );
        }
        return recalcRoadOptimistic(adjusted, nextComplaints);
      });

      setComplaints(nextComplaints);
      setRoads(nextRoads);
      setStats(recomputeSummaryOptimistic(snap.stats, nextRoads, nextComplaints));
      const updatedOptRoad = nextRoads.find((r) => r.id === numericId);
      if (updatedOptRoad) {
        setSelectedRoad((prev) => (prev && prev.id === numericId ? updatedOptRoad : prev));
      }

      try {
        const res = await axios.post(`/api/roads/${numericId}/repair`, {
          resolution_notes: noteText,
          resolved_by_role: payload.resolved_by_role || activeRole,
          repair_cost_cr:
            payload.repair_cost_cr !== undefined && payload.repair_cost_cr !== ''
              ? Number(payload.repair_cost_cr)
              : null,
        });
        const data = res.data;
        applyCanonicalMutationResult({
          updated_road: data?.road,
          summary: data?.summary,
        });
        await fetchData(stateRef.current.currentRegion, { silent: true });

        const resolvedCount = (data?.resolved_ticket_ids || []).length;
        const rName = data?.road?.name || targetRoad?.name || `Road #${numericId}`;
        const rhiAfter = data?.road?.road_health_score;
        addToast({
          tone: 'success',
          message: `${rName} marked Repaired`,
          detail: `${resolvedCount} ticket${resolvedCount === 1 ? '' : 's'} closed${
            rhiAfter != null ? ` · RHI restored to ${rhiAfter}/100` : ''
          }`,
        });
        return { ok: true, data };
      } catch (err) {
        restoreSnapshot(snap);
        const msg =
          err?.response?.data?.detail || 'Failed to mark stretch repaired. Rolled back changes.';
        addToast({
          tone: 'error',
          message: 'Bulk stretch repair failed',
          detail: msg,
        });
        return { ok: false, error: msg };
      } finally {
        markPending([`road-${numericId}`, numericId], false);
      }
    },
    [activeRole, addToast, applyCanonicalMutationResult, fetchData, markPending, restoreSnapshot]
  );

  /**
   * Edits road audit fields via PATCH /api/roads/{roadId} with optimistic preview,
   * authoritative backend sync, and rollback on failure.
   */
  const updateRoadDetails = useCallback(
    async (roadId, updates) => {
      const snap = { ...stateRef.current };
      const numericId = Number(roadId);
      markPending([`road-${numericId}`, numericId], true);

      const nextRoads = snap.roads.map((r) => {
        if (r.id !== numericId) return r;
        const merged = { ...r };
        if (updates.sanctioned_cr !== undefined) {
          merged.budget_sanctioned = Number((Number(updates.sanctioned_cr) * 100).toFixed(2));
        } else if (updates.budget_sanctioned !== undefined) {
          merged.budget_sanctioned = Number(updates.budget_sanctioned);
        }
        if (updates.released_cr !== undefined) {
          merged.budget_released = Number((Number(updates.released_cr) * 100).toFixed(2));
        } else if (updates.budget_released !== undefined) {
          merged.budget_released = Number(updates.budget_released);
        }
        if (updates.spent_cr !== undefined) {
          merged.budget_spent = Number((Number(updates.spent_cr) * 100).toFixed(2));
        } else if (updates.budget_spent !== undefined) {
          merged.budget_spent = Number(updates.budget_spent);
        }
        if (updates.dlp_expiry_date !== undefined) merged.dlp_expiry_date = updates.dlp_expiry_date;
        if (updates.dlp_validity !== undefined) merged.dlp_expiry_date = updates.dlp_validity;
        if (updates.dlp_period !== undefined) merged.dlp_period = updates.dlp_period;
        if (updates.rhi !== undefined && updates.rhi !== null) {
          const deduction = computeActiveDeduction(
            snap.complaints.filter((c) => c.road_id === numericId)
          );
          merged.base_rhi = Number(
            Math.min(100, Math.max(0, Number(updates.rhi) + deduction)).toFixed(1)
          );
        }
        merged.budget_unspent = Number(
          Math.max(0, (Number(merged.budget_released) || 0) - (Number(merged.budget_spent) || 0)).toFixed(2)
        );
        return recalcRoadOptimistic(merged, snap.complaints);
      });

      setRoads(nextRoads);
      setStats(recomputeSummaryOptimistic(snap.stats, nextRoads, snap.complaints));

      try {
        const res = await axios.patch(`/api/roads/${numericId}`, updates);
        const data = res.data;
        applyCanonicalMutationResult({
          updated_road: data?.road,
          summary: data?.summary,
        });
        await fetchData(stateRef.current.currentRegion, { silent: true });

        addToast({
          tone: 'success',
          message: `${data?.road?.name || 'Road'} audit record updated`,
          detail: `RHI: ${data?.road?.road_health_score ?? '—'}/100 · DLP: ${data?.road?.dlp_status ?? 'N/A'}`,
        });
        return { ok: true, data };
      } catch (err) {
        restoreSnapshot(snap);
        const msg =
          err?.response?.data?.detail || 'Failed to update road audit fields. Rolled back.';
        addToast({
          tone: 'error',
          message: 'Road update failed',
          detail: msg,
        });
        return { ok: false, error: msg };
      } finally {
        markPending([`road-${numericId}`, numericId], false);
      }
    },
    [addToast, applyCanonicalMutationResult, fetchData, markPending, restoreSnapshot]
  );

  return (
    <RoadWatchContext.Provider
      value={{
        currentRegion,
        setCurrentRegion: changeRegion,
        roads,
        complaints,
        contractors,
        stats,
        summary: stats,
        loading,
        syncing,
        lastSyncedAt,
        error,
        pendingIds,
        toasts,
        addToast,
        dismissToast,
        refreshData: () => fetchData(stateRef.current.currentRegion, { silent: true }),
        submitComplaint,
        addNewComplaint,
        updateComplaintStatus,
        submitRepairProof,
        markRoadRepaired,
        updateRoadDetails,
        selectedRoad,
        setSelectedRoad,
        selectedComplaint,
        setSelectedComplaint,
        prefilledRoadForInspect,
        setPrefilledRoadForInspect,
        activeRole,
        setActiveRole,
        assistantOpen,
        setAssistantOpen,
      }}
    >
      {children}
    </RoadWatchContext.Provider>
  );
}

export function useRoadWatch() {
  const ctx = useContext(RoadWatchContext);
  if (!ctx) {
    throw new Error('useRoadWatch must be used within a RoadWatchProvider');
  }
  return ctx;
}
