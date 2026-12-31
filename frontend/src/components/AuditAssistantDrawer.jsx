import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X, Search, Sparkles, ArrowRight, RotateCcw } from 'lucide-react';
import { useRoadWatch } from '../context/RoadWatchContext';
import { backdropVariants, drawerRightVariants, stepSwapVariants } from '../utils/motion';
import {
  casePath,
  contractorPath,
  formatLakhs,
  getBudgetUtilizationPct,
  getSlaInfo,
  isActiveStatus,
  roadPath,
  slugify,
} from '../utils/navigation';

const PRESET_QUERIES = [
  'Which contractors have DLP breaches?',
  'Show lowest RHI roads',
  'Summarize overdue SLAs',
];

/**
 * Pure client-side civic audit answer builder using live RoadWatchContext data.
 * Returns structured blocks containing clickable RoadWatch deep links.
 */
function computeAuditAnswer(question, { roads, complaints, stats, currentRegion }) {
  const q = question.trim().toLowerCase();
  const regionName = currentRegion === 'BLR' ? 'Bengaluru (BBMP)' : 'Kothri Kalan (MP)';

  // 0. Contractors with DLP warranty breaches
  if (q.includes('dlp') || q.includes('breach') || q.includes('warranty')) {
    const map = new Map();
    const breachRoads = [];
    roads.forEach((r) => {
      if (r.dlp_status !== 'Breach') return;
      breachRoads.push(r);
      const name = r.contractor_name || 'Unassigned';
      const slug = slugify(name);
      const entry = map.get(slug) || { name, slug, count: 0, openDefects: 0, worstRhi: 100 };
      entry.count += 1;
      entry.openDefects += Number(r.active_complaints_count ?? r.open_complaints_count ?? 0);
      entry.worstRhi = Math.min(entry.worstRhi, Number(r.road_health_score) || 0);
      map.set(slug, entry);
    });
    const ranked = Array.from(map.values()).sort(
      (a, b) => b.count - a.count || a.worstRhi - b.worstRhi
    );

    return {
      title: `Contractors with Active DLP Breaches — ${regionName}`,
      summary:
        ranked.length > 0
          ? `${ranked.length} contractor${ranked.length === 1 ? '' : 's'} currently hold${ranked.length === 1 ? 's' : ''} ${breachRoads.length} stretch${breachRoads.length === 1 ? '' : 'es'} in active Defect Liability Period breach (repairs owed at zero public cost).`
          : `Zero contractors currently have active DLP warranty breaches in ${regionName}.`,
      items: ranked.map((c) => ({
        key: `dlp-${c.slug}`,
        primary: c.name,
        to: contractorPath(c.name),
        badge: `${c.count} breach${c.count === 1 ? '' : 'es'}`,
        badgeTone: 'bg-rose-50 text-rose-700 border-rose-200',
        meta: `${c.openDefects} open defect${c.openDefects === 1 ? '' : 's'} • Lowest RHI ${c.worstRhi}/100`,
      })),
    };
  }

  // 1. Lowest health stretches
  if (q.includes('lowest') || q.includes('worst') || q.includes('distress') || q.includes('rhi') || (q.includes('health') && !q.includes('optimal') && !q.includes('best') && !q.includes('highest'))) {
    const sorted = [...roads]
      .sort((a, b) => (Number(a.road_health_score) || 0) - (Number(b.road_health_score) || 0))
      .slice(0, 5);
    const avg = stats?.average_health_score ?? (roads.length ? (roads.reduce((s, r) => s + (Number(r.road_health_score) || 0), 0) / roads.length).toFixed(1) : 0);

    return {
      title: `Lowest Road Health Stretches — ${regionName}`,
      summary: `City average stands at ${avg}/100 across ${stats?.total_roads ?? roads.length} stretches. These ${sorted.length} corridors carry the highest distress scores:`,
      items: sorted.map((r) => ({
        key: `r-${r.id}`,
        primary: r.name,
        to: roadPath(r.id),
        badge: `${r.road_health_score}/100`,
        badgeTone:
          r.road_health_score < 40
            ? 'bg-rose-50 text-rose-700 border-rose-200'
            : 'bg-amber-50 text-amber-700 border-amber-200',
        secondaryLabel: r.contractor_name,
        secondaryTo: contractorPath(r.contractor_name),
        meta: `${r.road_type}${r.length_km ? ` • ${r.length_km} km` : ''}`,
      })),
    };
  }

  // 2. Critical overdue SLA complaints
  if (q.includes('overdue') || q.includes('critical') || q.includes('sla') || q.includes('complaint') || q.includes('ticket')) {
    const overdue = complaints
      .filter((c) => isActiveStatus(c.status))
      .map((c) => ({ ...c, sla: getSlaInfo(c.sla_deadline) }))
      .filter((c) => c.severity === 'Critical' || c.sla.overdue)
      .sort((a, b) => (a.sla.diffHours ?? 0) - (b.sla.diffHours ?? 0));

    return {
      title: `Critical & Overdue SLA Complaints — ${regionName}`,
      summary:
        overdue.length > 0
          ? `Found ${overdue.length} unresolved critical or overdue filing${overdue.length === 1 ? '' : 's'} requiring statutory escalation:`
          : `Zero critical or overdue unresolved SLA complaints are currently recorded in ${regionName}.`,
      items: overdue.slice(0, 6).map((c) => ({
        key: `c-${c.id || c.tracking_id}`,
        primary: c.tracking_id,
        to: casePath(c.tracking_id),
        badge: c.sla.overdue ? c.sla.text : c.severity,
        badgeTone: c.sla.overdue
          ? 'bg-rose-50 text-rose-700 border-rose-200'
          : 'bg-orange-50 text-orange-700 border-orange-200',
        secondaryLabel: c.road_name || 'View corridor',
        secondaryTo: c.road_id ? roadPath(c.road_id) : null,
        meta: `${c.damage_type} • ${c.routed_authority}`,
      })),
    };
  }

  // 3. Contractor managing the most stretches
  if (q.includes('contractor') || q.includes('agency') || q.includes('vendor') || q.includes('most stretches')) {
    const map = new Map();
    roads.forEach((r) => {
      const name = r.contractor_name || 'Unassigned';
      const slug = slugify(name);
      const entry = map.get(slug) || { name, count: 0, totalScore: 0, sanctioned: 0 };
      entry.count += 1;
      entry.totalScore += Number(r.road_health_score) || 0;
      entry.sanctioned += Number(r.budget_sanctioned) || 0;
      map.set(slug, entry);
    });
    const ranked = Array.from(map.values())
      .map((e) => ({ ...e, avgScore: e.count ? Math.round(e.totalScore / e.count) : 0 }))
      .sort((a, b) => b.count - a.count || b.sanctioned - a.sanctioned)
      .slice(0, 5);

    const top = ranked[0];
    return {
      title: `Top Contractors by Assigned Stretches — ${regionName}`,
      summary: top
        ? `${top.name} manages the largest portfolio in the active sample with ${top.count} stretch${top.count === 1 ? '' : 'es'} (avg health ${top.avgScore}/100).`
        : 'No contractor records are currently loaded.',
      items: ranked.map((c) => ({
        key: `con-${slugify(c.name)}`,
        primary: c.name,
        to: contractorPath(c.name),
        badge: `${c.count} stretch${c.count === 1 ? '' : 'es'}`,
        badgeTone: 'bg-[#FDF8EE] text-[#B48A3E] border-[#B48A3E]/30',
        meta: `Avg RHI ${c.avgScore}/100 • ${formatLakhs(c.sanctioned)} sanctioned`,
      })),
    };
  }

  // 4. Budget utilization summary
  if (q.includes('budget') || q.includes('spent') || q.includes('sanctioned') || q.includes('fund') || q.includes('fiscal')) {
    const sanctioned = Number(stats?.budget_summary?.sanctioned_lakhs) || 0;
    const released = Number(stats?.budget_summary?.released_lakhs) || 0;
    const spent = Number(stats?.budget_summary?.spent_lakhs) || 0;
    const unspent = Math.max(0, released - spent);
    const pct = getBudgetUtilizationPct(spent, sanctioned);

    const flagged = roads
      .filter((r) => (r.budget_released > r.budget_sanctioned) || (r.budget_spent > 0.85 * (r.budget_released || 1) && r.road_health_score < 45))
      .sort((a, b) => (b.budget_sanctioned || 0) - (a.budget_sanctioned || 0))
      .slice(0, 4);

    return {
      title: `Fiscal Utilization Summary — ${regionName}`,
      summary: `Out of ${formatLakhs(sanctioned)} sanctioned, ${formatLakhs(released)} has been released and ${formatLakhs(spent)} spent (${pct}% of sanctioned appropriation utilized). Unspent released balance: ${formatLakhs(unspent)}.`,
      metrics: [
        { label: 'Sanctioned', value: formatLakhs(sanctioned) },
        { label: 'Released', value: formatLakhs(released) },
        { label: 'Spent', value: formatLakhs(spent) },
        { label: 'Utilization', value: `${pct}%` },
      ],
      items: flagged.map((r) => ({
        key: `b-${r.id}`,
        primary: r.name,
        to: roadPath(r.id),
        badge: `RHI ${r.road_health_score}`,
        badgeTone: 'bg-rose-50 text-rose-700 border-rose-200',
        secondaryLabel: r.contractor_name,
        secondaryTo: contractorPath(r.contractor_name),
        meta: `${formatLakhs(r.budget_spent)} spent of ${formatLakhs(r.budget_sanctioned)}`,
      })),
    };
  }

  // 5. Optimal / healthiest corridors
  if (q.includes('optimal') || q.includes('best') || q.includes('highest') || q.includes('compliant') || q.includes('healthy')) {
    const topRoads = [...roads]
      .sort((a, b) => (Number(b.road_health_score) || 0) - (Number(a.road_health_score) || 0))
      .slice(0, 5);

    return {
      title: `Top-Performing Compliant Corridors — ${regionName}`,
      summary: `These ${topRoads.length} stretches record the highest Road Health Index scores in the active dataset and currently need no urgent intervention.`,
      items: topRoads.map((r) => ({
        key: `opt-${r.id}`,
        primary: r.name,
        to: roadPath(r.id),
        badge: `${r.road_health_score}/100`,
        badgeTone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        secondaryLabel: r.contractor_name,
        secondaryTo: contractorPath(r.contractor_name),
        meta: `${r.road_type}${r.length_km ? ` • ${r.length_km} km` : ''}`,
      })),
    };
  }

  // 6. General keyword lookup across roads, contractors, and tickets
  const matchedRoads = roads
    .filter((r) => r.name?.toLowerCase().includes(q) || r.road_type?.toLowerCase().includes(q))
    .slice(0, 4);
  const matchedTickets = complaints
    .filter((c) => c.tracking_id?.toLowerCase().includes(q) || c.damage_type?.toLowerCase().includes(q) || c.routed_authority?.toLowerCase().includes(q))
    .slice(0, 4);
  const contractorNames = Array.from(new Set(roads.map((r) => r.contractor_name).filter(Boolean)))
    .filter((name) => name.toLowerCase().includes(q))
    .slice(0, 3);

  const items = [
    ...matchedRoads.map((r) => ({
      key: `gr-${r.id}`,
      primary: r.name,
      to: roadPath(r.id),
      badge: `${r.road_health_score}/100`,
      badgeTone: 'bg-slate-100 text-[#0F2342] border-[#CBD5E1]',
      secondaryLabel: r.contractor_name,
      secondaryTo: contractorPath(r.contractor_name),
      meta: `Corridor • ${r.road_type}`,
    })),
    ...contractorNames.map((name) => ({
      key: `gc-${slugify(name)}`,
      primary: name,
      to: contractorPath(name),
      badge: 'Contractor',
      badgeTone: 'bg-[#FDF8EE] text-[#B48A3E] border-[#B48A3E]/30',
      meta: 'Assigned contractor dossier',
    })),
    ...matchedTickets.map((c) => ({
      key: `gt-${c.id || c.tracking_id}`,
      primary: c.tracking_id,
      to: casePath(c.tracking_id),
      badge: c.severity,
      badgeTone: 'bg-orange-50 text-orange-700 border-orange-200',
      secondaryLabel: c.road_name,
      secondaryTo: c.road_id ? roadPath(c.road_id) : null,
      meta: `${c.damage_type} • ${c.status}`,
    })),
  ];

  return {
    title: `Audit Search Results for "${question.trim()}"`,
    summary:
      items.length > 0
        ? `Matched ${items.length} record${items.length === 1 ? '' : 's'} in ${regionName}. Try one of the preset audit queries below for full ranked insights.`
        : `No direct match found for "${question.trim()}" in ${regionName}. Select a preset audit query below for live computed insights.`,
    items,
  };
}

export default function AuditAssistantDrawer({ open, onClose }) {
  const { currentRegion, roads, complaints, stats } = useRoadWatch();
  const { pathname } = useLocation();
  const [input, setInput] = useState('');
  const [activeQuery, setActiveQuery] = useState(PRESET_QUERIES[0]);
  const closeBtnRef = useRef(null);
  const previousFocusRef = useRef(null);
  const lastPathRef = useRef(pathname);

  // Gracefully close drawer on route change
  useEffect(() => {
    if (lastPathRef.current !== pathname) {
      lastPathRef.current = pathname;
      if (open) onClose?.();
    }
  }, [pathname, open, onClose]);

  useEffect(() => {
    if (open) {
      previousFocusRef.current = document.activeElement;
      const timer = setTimeout(() => closeBtnRef.current?.focus(), 20);
      const onKeyDown = (e) => {
        if (e.key === 'Escape') {
          onClose?.();
        }
      };
      document.addEventListener('keydown', onKeyDown);
      return () => {
        clearTimeout(timer);
        document.removeEventListener('keydown', onKeyDown);
      };
    } else if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [open, onClose]);

  const answer = useMemo(() => {
    if (!activeQuery) return null;
    return computeAuditAnswer(activeQuery, { roads, complaints, stats, currentRegion });
  }, [activeQuery, roads, complaints, stats, currentRegion]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!input.trim()) return;
    setActiveQuery(input.trim());
    setInput('');
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          key="audit-assistant-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Audit Q&A — Live Registry Assistant"
          className="fixed top-[var(--rw-chrome-h,7rem)] inset-x-0 bottom-0 z-[45] flex justify-end print-hide"
        >
          {/* Subtle non-jarring backdrop fade scoped below top bars */}
          <motion.div
            key="audit-assistant-backdrop"
            variants={backdropVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="absolute inset-0 bg-slate-900/15 backdrop-blur-[1px]"
            onClick={onClose}
          />

          {/* Right slide-over drawer */}
          <motion.aside
            key="audit-assistant-panel"
            variants={drawerRightVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="relative z-10 w-full sm:w-[460px] max-w-full h-full bg-white border-l border-[#E2E8F0] shadow-[-10px_0_30px_-8px_rgba(15,35,66,0.18)] flex flex-col"
          >
        {/* Institutional Navy Header */}
        <div className="p-5 bg-[#0F2342] text-white border-b border-[#1E3A5F] flex items-start justify-between gap-3 shrink-0">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Sparkles className="w-4 h-4 text-[#B48A3E]" />
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#B48A3E]">
                Live Registry · {currentRegion === 'BLR' ? 'Bengaluru (BBMP)' : 'Kothri Kalan (MP)'}
              </span>
            </div>
            <h2 className="text-lg font-serif font-bold text-white leading-snug">
              Audit Q&amp;A — Live Registry Assistant
            </h2>
            <p className="text-[11px] text-slate-300 mt-0.5">
              Ask questions answered directly from live road, SLA, and contractor records.
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close Audit Q&A drawer"
            className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto drawer-scroll p-5 space-y-5 bg-[#FAF9F6]">
          {/* 3 Clickable Starter Prompt Chips */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#64748B]">
                Try a Starter Question
              </span>
              <button
                type="button"
                onClick={() => setActiveQuery(PRESET_QUERIES[0])}
                className="text-[11px] text-[#64748B] hover:text-[#0F2342] inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>
            <div className="space-y-1.5">
              {PRESET_QUERIES.map((preset) => {
                const isSelected = activeQuery === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setActiveQuery(preset)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-lg border text-xs font-medium transition-all flex items-center justify-between gap-2 cursor-pointer ${
                      isSelected
                        ? 'bg-[#0F2342] text-white border-[#0F2342] shadow-2xs'
                        : 'bg-white text-[#1E293B] border-[#E2E8F0] hover:border-[#B48A3E]'
                    }`}
                  >
                    <span>{preset}</span>
                    <ArrowRight
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isSelected ? 'text-[#B48A3E]' : 'text-[#CBD5E1]'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Computed Answer Card */}
          <AnimatePresence mode="wait">
          {answer && (
            <motion.div
              key={activeQuery}
              variants={stepSwapVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-2xs space-y-4"
            >
              <div className="space-y-1.5 border-b border-[#E2E8F0] pb-3">
                <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#B48A3E]">
                  Verified Query Output
                </div>
                <h3 className="text-sm font-serif font-bold text-[#0F2342]">
                  {answer.title}
                </h3>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  {answer.summary}
                </p>
              </div>

              {answer.metrics && (
                <div className="grid grid-cols-2 gap-2.5">
                  {answer.metrics.map((m) => (
                    <div
                      key={m.label}
                      className="bg-[#FAF9F6] border border-[#E2E8F0] rounded-lg px-3 py-2"
                    >
                      <div className="text-[10px] font-mono uppercase tracking-wider text-[#64748B]">
                        {m.label}
                      </div>
                      <div className="text-sm font-mono font-bold text-[#0F2342] tabular-nums mt-0.5">
                        {m.value}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {answer.items && answer.items.length > 0 && (
                <div className="divide-y divide-[#E2E8F0]/80">
                  {answer.items.map((item) => (
                    <div key={item.key} className="py-2.5 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          to={item.to}
                          onClick={onClose}
                          className="text-xs font-semibold text-[#0F2342] hover:text-[#B48A3E] hover:underline transition-colors leading-snug"
                        >
                          {item.primary}
                        </Link>
                        {item.badge && (
                          <span
                            className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border shrink-0 tabular-nums ${item.badgeTone}`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#64748B] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span>{item.meta}</span>
                        {item.secondaryLabel && item.secondaryTo && (
                          <>
                            <span>•</span>
                            <Link
                              to={item.secondaryTo}
                              onClick={onClose}
                              className="text-[#1E293B] font-medium hover:text-[#B48A3E] hover:underline transition-colors"
                            >
                              {item.secondaryLabel}
                            </Link>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          )}
          </AnimatePresence>
        </div>

        {/* Bottom Question Input (native IME-safe form submit) */}
        <form onSubmit={handleSubmit} className="p-4 bg-white border-t border-[#E2E8F0] shrink-0">
          <label htmlFor="audit-assistant-input" className="sr-only">
            Ask a civic audit question
          </label>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-2.5 pointer-events-none" />
              <input
                id="audit-assistant-input"
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.isComposing || e.keyCode === 229)) {
                    e.preventDefault();
                  }
                }}
                placeholder="Ask about roads, SLAs, contractors..."
                className="w-full bg-[#FAF9F6] border border-[#CBD5E1] rounded-lg pl-8 pr-3 py-2 text-xs text-[#0F2342] placeholder-[#94A3B8] focus:outline-none focus:border-[#0F2342]"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#0F2342] hover:bg-[#162D4F] text-white text-xs font-bold uppercase tracking-wider transition-colors shrink-0"
            >
              Ask
            </button>
          </div>
        </form>
      </motion.aside>
    </div>
      )}
    </AnimatePresence>
  );
}
