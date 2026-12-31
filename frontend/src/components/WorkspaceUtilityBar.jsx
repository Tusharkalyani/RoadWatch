import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Search,
  X,
  RefreshCw,
  UserCheck,
  Sparkles,
  Route,
  Building2,
  Ticket,
  ChevronRight,
  MapPin,
} from 'lucide-react';
import { useRoadWatch } from '../context/RoadWatchContext';
import { popoverVariants, tabIndicatorTransition } from '../utils/motion';
import {
  DEMO_ROLES,
  casePath,
  contractorPath,
  roadPath,
  slugify,
} from '../utils/navigation';

function formatRelativeSync(dateObj, nowMs) {
  if (!dateObj) return 'Pending';
  const diffSec = Math.max(0, Math.floor((nowMs - dateObj.getTime()) / 1000));
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return dateObj.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

export default function WorkspaceUtilityBar() {
  const {
    currentRegion,
    setCurrentRegion,
    roads,
    complaints,
    syncing,
    lastSyncedAt,
    refreshData,
    activeRole,
    setActiveRole,
    setAssistantOpen,
  } = useRoadWatch();

  const navigate = useNavigate();
  const barRef = useRef(null);
  const searchRef = useRef(null);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Measure combined Header (64px) + UtilityBar height so /map and drawers align flush
  useEffect(() => {
    const updateChromeHeight = () => {
      const barH = barRef.current ? Math.round(barRef.current.getBoundingClientRect().height) : 48;
      document.documentElement.style.setProperty('--rw-chrome-h', `${64 + barH}px`);
    };
    updateChromeHeight();
    let ro;
    if (typeof ResizeObserver !== 'undefined' && barRef.current) {
      ro = new ResizeObserver(updateChromeHeight);
      ro.observe(barRef.current);
    }
    window.addEventListener('resize', updateChromeHeight);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', updateChromeHeight);
    };
  }, []);

  // Tick relative sync timestamp gently every 15s
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (lastSyncedAt) setNowMs(Date.now());
  }, [lastSyncedAt]);

  // Close search dropdown on outside click
  useEffect(() => {
    function handleOutside(e) {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setSearchOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const contractors = useMemo(() => {
    const map = new Map();
    roads.forEach((r) => {
      if (!r.contractor_name) return;
      const key = slugify(r.contractor_name);
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, { name: r.contractor_name, slug: key, count: 1 });
      }
    });
    return Array.from(map.values());
  }, [roads]);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return { roads: [], contractors: [], tickets: [], total: 0 };

    const matchedRoads = roads
      .filter(
        (r) =>
          r.name?.toLowerCase().includes(q) ||
          r.road_ref?.toLowerCase().includes(q) ||
          r.road_type?.toLowerCase().includes(q) ||
          String(r.id) === q
      )
      .slice(0, 4);

    const matchedContractors = contractors
      .filter((c) => c.name.toLowerCase().includes(q))
      .slice(0, 3);

    const matchedTickets = complaints
      .filter(
        (c) =>
          c.tracking_id?.toLowerCase().includes(q) ||
          c.damage_type?.toLowerCase().includes(q) ||
          c.routed_authority?.toLowerCase().includes(q) ||
          c.road_name?.toLowerCase().includes(q)
      )
      .slice(0, 4);

    return {
      roads: matchedRoads,
      contractors: matchedContractors,
      tickets: matchedTickets,
      total: matchedRoads.length + matchedContractors.length + matchedTickets.length,
    };
  }, [query, roads, contractors, complaints]);

  const handleResultNavigate = (to) => {
    setSearchOpen(false);
    setQuery('');
    navigate(to);
  };

  const relativeSync = formatRelativeSync(lastSyncedAt, nowMs);

  return (
    <div
      ref={barRef}
      role="region"
      aria-label="Workspace utility bar"
      className="sticky top-16 z-40 bg-white border-b border-[#E2E8F0] print-hide"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-1.5 min-h-[48px] flex flex-wrap md:flex-nowrap items-center justify-between gap-2">
        {/* Left: Region Switcher + Global Quick Search */}
        <div className="relative z-20 flex items-center gap-2 sm:gap-3 min-w-0 flex-1 w-full md:w-auto">
          {/* Compact Region / Workspace Switcher */}
          <div
            className="inline-flex items-center rounded-md border border-[#CBD5E1] bg-[#FAF9F6] p-0.5 shrink-0"
            role="group"
            aria-label="Active workspace region"
          >
            <span className="hidden xl:inline-flex items-center pl-1.5 pr-1 text-[#B48A3E]">
              <MapPin className="w-3 h-3" />
            </span>
            <button
              type="button"
              onClick={() => setCurrentRegion('BLR')}
              className={`relative px-2 py-1 rounded text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                currentRegion === 'BLR'
                  ? 'text-white'
                  : 'text-[#64748B] hover:text-[#0F2342]'
              }`}
              title="Bengaluru Urban (BBMP)"
            >
              {currentRegion === 'BLR' && (
                <motion.span
                  layoutId="utility-region-pill"
                  transition={tabIndicatorTransition}
                  className="absolute inset-0 rounded bg-[#0F2342] shadow-2xs"
                />
              )}
              <span className="relative z-10 hidden sm:inline">Bengaluru (BBMP)</span>
              <span className="relative z-10 sm:hidden">BLR</span>
            </button>
            <button
              type="button"
              onClick={() => setCurrentRegion('MP')}
              className={`relative px-2 py-1 rounded text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                currentRegion === 'MP'
                  ? 'text-white'
                  : 'text-[#64748B] hover:text-[#0F2342]'
              }`}
              title="Kothri Kalan (MP)"
            >
              {currentRegion === 'MP' && (
                <motion.span
                  layoutId="utility-region-pill"
                  transition={tabIndicatorTransition}
                  className="absolute inset-0 rounded bg-[#0F2342] shadow-2xs"
                />
              )}
              <span className="relative z-10 hidden sm:inline">Kothri Kalan (MP)</span>
              <span className="relative z-10 sm:hidden">MP</span>
            </button>
          </div>

          {/* Global Quick Search */}
          <div ref={searchRef} className="relative flex-1 min-w-0 max-w-md">
            <label htmlFor="utility-global-search" className="sr-only">
              Search roads, contractors, ticket IDs
            </label>
            <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="utility-global-search"
              type="text"
              value={query}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setSearchOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setSearchOpen(false);
              }}
              placeholder="Search roads, contractors, ticket IDs..."
              className={`w-full bg-[#FAF9F6] border border-[#CBD5E1] rounded-md pl-8 py-1.5 text-xs text-[#0F2342] placeholder-[#94A3B8] focus:outline-none focus:border-[#0F2342] focus:bg-white transition-colors ${
                query ? 'pr-7' : 'pr-2.5'
              }`}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear quick search"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-[#94A3B8] hover:text-[#0F2342] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            <AnimatePresence>
              {searchOpen && query.trim().length > 0 && (
                <motion.div
                  key="utility-search-dropdown"
                  variants={popoverVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className="absolute left-0 right-0 mt-1.5 bg-white rounded-xl border border-[#CBD5E1] shadow-lg z-50 max-h-80 overflow-y-auto divide-y divide-[#E2E8F0] origin-top"
                >
                {searchResults.total === 0 ? (
                  <div className="px-3.5 py-4 text-xs text-[#64748B] italic text-center">
                    No matching records in {currentRegion}.
                  </div>
                ) : (
                  <>
                    {searchResults.roads.length > 0 && (
                      <div className="py-1.5">
                        <div className="px-3 py-1 text-[10px] font-mono font-bold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5">
                          <Route className="w-3 h-3 text-[#B48A3E]" />
                          Roads
                        </div>
                        {searchResults.roads.map((r) => (
                          <button
                            key={`u-road-${r.id}`}
                            type="button"
                            onClick={() => handleResultNavigate(roadPath(r.id))}
                            className="group w-full text-left px-3 py-2 hover:bg-[#FAF9F6] active:bg-slate-100/80 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#0F2342] truncate">
                                {r.name}
                              </div>
                              <div className="text-[10px] font-mono text-[#64748B]">
                                {r.road_type} • RHI {r.road_health_score}/100
                              </div>
                            </div>
                            <ChevronRight className="w-3.5 h-3.5 text-[#CBD5E1] rw-nudge shrink-0" />
                          </button>
                        ))}
                      </div>
                    )}

                    {searchResults.contractors.length > 0 && (
                      <div className="py-1.5">
                        <div className="px-3 py-1 text-[10px] font-mono font-bold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5">
                          <Building2 className="w-3 h-3 text-[#B48A3E]" />
                          Contractors
                        </div>
                        {searchResults.contractors.map((c) => (
                          <button
                            key={`u-con-${c.slug}`}
                            type="button"
                            onClick={() => handleResultNavigate(contractorPath(c.name))}
                            className="group w-full text-left px-3 py-2 hover:bg-[#FAF9F6] active:bg-slate-100/80 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#0F2342] truncate">
                                {c.name}
                              </div>
                              <div className="text-[10px] font-mono text-[#64748B]">
                                {c.count} stretch{c.count === 1 ? '' : 'es'} assigned
                              </div>
                            </div>
                            <ChevronRight className="w-3.5 h-3.5 text-[#CBD5E1] rw-nudge shrink-0" />
                          </button>
                        ))}
                      </div>
                    )}

                    {searchResults.tickets.length > 0 && (
                      <div className="py-1.5">
                        <div className="px-3 py-1 text-[10px] font-mono font-bold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5">
                          <Ticket className="w-3 h-3 text-[#B48A3E]" />
                          SLA Tickets
                        </div>
                        {searchResults.tickets.map((t) => (
                          <button
                            key={`u-tkt-${t.id || t.tracking_id}`}
                            type="button"
                            onClick={() => handleResultNavigate(casePath(t.tracking_id))}
                            className="group w-full text-left px-3 py-2 hover:bg-[#FAF9F6] active:bg-slate-100/80 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-mono font-bold text-[#0F2342] truncate">
                                {t.tracking_id}
                              </div>
                              <div className="text-[10px] text-[#64748B] truncate">
                                {t.damage_type} • {t.severity} • {t.status}
                              </div>
                            </div>
                            <ChevronRight className="w-3.5 h-3.5 text-[#CBD5E1] rw-nudge shrink-0" />
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Right: Sync + Demo Perspective + Audit Q&A */}
        <div className="relative z-10 flex items-center justify-end gap-2 shrink-0 w-full md:w-auto">
          {/* Compact Sync Control + Relative Last Synced */}
          <div className="inline-flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={refreshData}
              disabled={syncing}
              title={lastSyncedAt ? `Last synced at ${lastSyncedAt.toLocaleTimeString('en-IN')}` : 'Sync live data'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#CBD5E1] bg-white hover:border-[#0F2342] text-[11px] font-semibold text-[#0F2342] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-3 h-3 text-[#B48A3E] ${syncing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{syncing ? 'Syncing…' : 'Sync'}</span>
            </button>
            <span
              className="hidden xl:inline-block text-[10px] font-mono text-[#64748B] tabular-nums whitespace-nowrap"
              title={lastSyncedAt ? `Synced ${lastSyncedAt.toLocaleString('en-IN')}` : 'Waiting for initial sync'}
            >
              {syncing ? 'Updating…' : `Synced ${relativeSync}`}
            </span>
          </div>

          {/* Demo Perspective Selector (ready to swap for real Login) */}
          <div
            className="hidden sm:inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-[#E2E8F0] bg-[#FAF9F6] shrink-0"
            title="Demo perspective selector — preview role-tailored actions without login"
          >
            <UserCheck className="w-3.5 h-3.5 text-[#B48A3E] shrink-0" />
            <label htmlFor="utility-demo-role" className="hidden lg:inline text-[10px] font-mono font-semibold uppercase tracking-wider text-[#64748B] whitespace-nowrap">
              Demo Role
            </label>
            <select
              id="utility-demo-role"
              value={activeRole}
              onChange={(e) => setActiveRole(e.target.value)}
              aria-label="Demo Perspective role selector"
              className="bg-transparent text-[11px] font-semibold text-[#0F2342] focus:outline-none cursor-pointer pr-1"
            >
              {DEMO_ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </div>

          {/* Clear Audit Q&A CTA */}
          <button
            type="button"
            onClick={() => setAssistantOpen(true)}
            title="Query live roads, SLAs & contractors"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#FDF8EE] hover:bg-[#0F2342] text-[#0F2342] hover:text-white border border-[#B48A3E]/50 hover:border-[#0F2342] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#B48A3E]" />
            <span>Audit Q&amp;A</span>
          </button>
        </div>
      </div>
    </div>
  );
}
