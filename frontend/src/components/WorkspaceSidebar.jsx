import React, { useState, useMemo, useRef, useEffect } from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import {
  Search,
  Home,
  BarChart3,
  Map as MapIcon,
  Cpu,
  FileSpreadsheet,
  ShieldCheck,
  X,
  Menu,
  Building2,
  Ticket,
  Route,
  UserCheck,
  ChevronRight,
} from 'lucide-react';
import { useRoadWatch } from '../context/RoadWatchContext';
import {
  DEMO_ROLES,
  casePath,
  contractorPath,
  isActiveStatus,
  roadPath,
  slugify,
} from '../utils/navigation';

const DIRECTORY_LINKS = [
  { name: 'Portal Home', path: '/', icon: Home, end: true },
  { name: 'Executive Overview', path: '/overview', icon: BarChart3 },
  { name: 'GIS Map', path: '/map', icon: MapIcon, badgeKey: 'roads' },
  { name: 'AI Damage Inspector', path: '/inspect', icon: Cpu },
  { name: 'Accountability Ledger', path: '/ledger', icon: FileSpreadsheet, badgeKey: 'complaints' },
];

export default function WorkspaceSidebar() {
  const {
    currentRegion,
    roads,
    complaints,
    stats,
    activeRole,
    setActiveRole,
  } = useRoadWatch();

  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const desktopSearchRef = useRef(null);
  const mobileSearchRef = useRef(null);
  const mobileToggleRef = useRef(null);
  const closeBtnRef = useRef(null);

  const regionLabel =
    currentRegion === 'BLR' ? 'Bengaluru (BBMP)' : 'Kothri Kalan (MP)';

  const totalMapped = stats?.total_stretches ?? stats?.total_roads ?? roads.length;
  const activeSlaCount =
    stats?.active_sla_complaints ??
    stats?.open_complaints ??
    complaints.filter((c) => isActiveStatus(c.status)).length;

  // Audit Coverage progress calculation (stretches meeting baseline health >= 50 vs total loaded)
  const coverage = useMemo(() => {
    const loadedCount = roads.length;
    if (loadedCount === 0) {
      return { meeting: 0, total: 0, pct: 0, registryTotal: totalMapped };
    }
    const meeting = roads.filter((r) => (Number(r.road_health_score) || 0) >= 50).length;
    const pct = Math.round((meeting / loadedCount) * 100);
    return { meeting, total: loadedCount, pct, registryTotal: totalMapped };
  }, [roads, totalMapped]);

  // Unique contractor list for quick search
  const contractors = useMemo(() => {
    const map = new Map();
    roads.forEach((r) => {
      if (!r.contractor_name) return;
      const key = slugify(r.contractor_name);
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, {
          name: r.contractor_name,
          slug: key,
          count: 1,
        });
      }
    });
    return Array.from(map.values());
  }, [roads]);

  // Instant dropdown matches across roads, contractors, and tickets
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

  // Close search dropdown on outside click
  useEffect(() => {
    function handleOutside(e) {
      const inDesktop = desktopSearchRef.current && desktopSearchRef.current.contains(e.target);
      const inMobile = mobileSearchRef.current && mobileSearchRef.current.contains(e.target);
      if (!inDesktop && !inMobile) {
        setSearchOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Escape handler for mobile drawer & focus restoration
  useEffect(() => {
    if (!mobileOpen) return;
    closeBtnRef.current?.focus();
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        mobileToggleRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const handleResultNavigate = (to) => {
    setSearchOpen(false);
    setQuery('');
    setMobileOpen(false);
    navigate(to);
  };

  const renderRailContent = (isDrawer = false) => (
    <div className="flex flex-col h-full bg-white text-[#1E293B]">
      {/* Top: Region / Workspace Indicator */}
      <div className="px-4 pt-5 pb-4 border-b border-[#E2E8F0] space-y-3 shrink-0">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 mb-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#B48A3E] shrink-0" />
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#64748B]">
                Active Workspace
              </span>
            </div>
            <div className="text-sm font-serif font-bold text-[#0F2342] truncate" title={regionLabel}>
              {regionLabel}
            </div>
            <div className="mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#FAF9F6] border border-[#E2E8F0] text-[10px] font-mono text-[#64748B]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#107548]" />
              <span className="truncate">{activeRole}</span>
            </div>
          </div>

          {isDrawer && (
            <button
              ref={closeBtnRef}
              type="button"
              onClick={() => {
                setMobileOpen(false);
                mobileToggleRef.current?.focus();
              }}
              aria-label="Close workspace navigation"
              className="p-1.5 rounded-md text-[#64748B] hover:text-[#0F2342] hover:bg-slate-100 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Global Quick Search Input with Instant Dropdown */}
        <div ref={isDrawer ? mobileSearchRef : desktopSearchRef} className="relative">
          <label htmlFor={isDrawer ? 'rail-search-mobile' : 'rail-search-desktop'} className="sr-only">
            Search roads, contractors, and tickets
          </label>
          <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-2.5 pointer-events-none" />
          <input
            id={isDrawer ? 'rail-search-mobile' : 'rail-search-desktop'}
            type="text"
            value={query}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setSearchOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setSearchOpen(false);
              }
            }}
            placeholder="Search roads, contractors, tickets..."
            className={`w-full bg-[#FAF9F6] border border-[#CBD5E1] rounded-lg pl-8 py-2 text-[11px] xl:text-xs text-[#0F2342] placeholder-[#94A3B8] focus:outline-none focus:border-[#0F2342] focus:bg-white transition-colors ${
              query ? 'pr-7' : 'pr-2.5'
            }`}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-2 p-0.5 text-[#94A3B8] hover:text-[#0F2342]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Instant Search Dropdown */}
          {searchOpen && query.trim().length > 0 && (
            <div className="absolute left-0 right-0 mt-1.5 bg-white rounded-xl border border-[#CBD5E1] shadow-lg z-50 max-h-80 overflow-y-auto divide-y divide-[#E2E8F0]">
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
                          key={`road-${r.id}`}
                          type="button"
                          onClick={() => handleResultNavigate(roadPath(r.id))}
                          className="w-full text-left px-3 py-2 hover:bg-[#FAF9F6] flex items-center justify-between gap-2 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#0F2342] truncate">
                              {r.name}
                            </div>
                            <div className="text-[10px] font-mono text-[#64748B]">
                              {r.road_type} • RHI {r.road_health_score}/100
                            </div>
                          </div>
                          <ChevronRight className="w-3.5 h-3.5 text-[#CBD5E1] shrink-0" />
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
                          key={`contractor-${c.slug}`}
                          type="button"
                          onClick={() => handleResultNavigate(contractorPath(c.name))}
                          className="w-full text-left px-3 py-2 hover:bg-[#FAF9F6] flex items-center justify-between gap-2 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#0F2342] truncate">
                              {c.name}
                            </div>
                            <div className="text-[10px] font-mono text-[#64748B]">
                              {c.count} stretch{c.count === 1 ? '' : 'es'} assigned
                            </div>
                          </div>
                          <ChevronRight className="w-3.5 h-3.5 text-[#CBD5E1] shrink-0" />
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
                          key={`ticket-${t.id || t.tracking_id}`}
                          type="button"
                          onClick={() => handleResultNavigate(casePath(t.tracking_id))}
                          className="w-full text-left px-3 py-2 hover:bg-[#FAF9F6] flex items-center justify-between gap-2 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-mono font-bold text-[#0F2342] truncate">
                              {t.tracking_id}
                            </div>
                            <div className="text-[10px] text-[#64748B] truncate">
                              {t.damage_type} • {t.severity} • {t.status}
                            </div>
                          </div>
                          <ChevronRight className="w-3.5 h-3.5 text-[#CBD5E1] shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Middle: Quick Directory Links with Live Count Badges */}
      <nav aria-label="Workspace directory" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        <div className="px-2.5 pb-1.5 text-[10px] font-mono font-bold uppercase tracking-widest text-[#94A3B8]">
          Quick Directory
        </div>
        {DIRECTORY_LINKS.map((item) => {
          const Icon = item.icon;
          const badge =
            item.badgeKey === 'roads'
              ? totalMapped
              : item.badgeKey === 'complaints'
              ? activeSlaCount
              : null;

          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `group flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors ${
                  isActive
                    ? 'bg-[#0F2342] text-white shadow-2xs'
                    : 'text-[#1E293B] hover:bg-[#FAF9F6] hover:text-[#0F2342]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-[#B48A3E]' : 'text-[#64748B] group-hover:text-[#B48A3E]'
                      }`}
                    />
                    <span className="truncate">{item.name}</span>
                  </span>
                  {badge !== null && (
                    <span
                      className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full tabular-nums shrink-0 ${
                        item.badgeKey === 'complaints' && badge > 0
                          ? isActive
                            ? 'bg-[#B91C1C] text-white'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                          : isActive
                          ? 'bg-white/15 text-[#B48A3E]'
                          : 'bg-[#FAF9F6] text-[#64748B] border border-[#E2E8F0]'
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          );
        })}

        <div className="pt-4 mt-3 border-t border-[#E2E8F0]/80 px-2.5">
          <Link
            to="/ledger?class=NH"
            onClick={() => setMobileOpen(false)}
            className="text-[11px] font-mono text-[#64748B] hover:text-[#B48A3E] flex items-center justify-between py-1 transition-colors"
          >
            <span>NH Escalation Filter</span>
            <span>→</span>
          </Link>
        </div>
      </nav>

      {/* Bottom Section: Anchored Footer Widgets */}
      <div className="p-3.5 border-t border-[#E2E8F0] bg-[#FAF9F6]/70 space-y-3 shrink-0">
        {/* 1. Audit Coverage Progress Widget */}
        <div className="bg-white p-3.5 rounded-lg border border-[#E2E8F0] space-y-2 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#0F2342]">
              Audit Coverage
            </span>
            <span className="text-[10px] font-mono font-bold text-[#107548] tabular-nums">
              {coverage.pct}%
            </span>
          </div>
          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                coverage.pct >= 75
                  ? 'bg-[#107548]'
                  : coverage.pct >= 50
                  ? 'bg-[#B48A3E]'
                  : 'bg-[#B91C1C]'
              }`}
              style={{ width: `${coverage.pct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#64748B] font-mono tabular-nums">
            <span>
              {coverage.meeting}/{coverage.total} ≥ 50 RHI
            </span>
            <span>FY 2025-2026</span>
          </div>
        </div>

        {/* 2. Demo Role Switcher Card */}
        <div className="bg-white p-3.5 rounded-lg border border-[#E2E8F0] space-y-1.5 shadow-2xs">
          <label
            htmlFor={isDrawer ? 'demo-role-mobile' : 'demo-role-desktop'}
            className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5"
          >
            <UserCheck className="w-3.5 h-3.5 text-[#B48A3E]" />
            <span>Demo Perspective</span>
          </label>
          <select
            id={isDrawer ? 'demo-role-mobile' : 'demo-role-desktop'}
            value={activeRole}
            onChange={(e) => setActiveRole(e.target.value)}
            className="w-full bg-[#FAF9F6] border border-[#CBD5E1] rounded-md px-2.5 py-1.5 text-xs font-semibold text-[#0F2342] focus:outline-none focus:border-[#0F2342] cursor-pointer"
          >
            {DEMO_ROLES.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile / Tablet Compact Rail Trigger Strip (Header.jsx remains untouched) */}
      <div className="lg:hidden bg-white border-b border-[#E2E8F0] px-4 py-2 flex items-center justify-between gap-3 sticky top-16 z-30 print-hide">
        <button
          ref={mobileToggleRef}
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-expanded={mobileOpen}
          aria-controls="workspace-mobile-drawer"
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-[#CBD5E1] bg-[#FAF9F6] hover:border-[#0F2342] text-xs font-semibold text-[#0F2342] transition-colors"
        >
          <Menu className="w-4 h-4 text-[#B48A3E]" />
          <span>Workspace</span>
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[11px] font-mono text-[#64748B] truncate">
            {regionLabel}
          </span>
          <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-[#FDF8EE] text-[#B48A3E] border border-[#B48A3E]/30 shrink-0">
            {activeRole.split(' ')[0]}
          </span>
        </div>
      </div>

      {/* Desktop Left Workspace Rail (sticky under h-16 Header) */}
      <aside
        aria-label="Workspace rail"
        className="hidden lg:block w-[268px] xl:w-[284px] shrink-0 border-r border-[#E2E8F0] bg-white sticky top-16 h-[calc(100vh-4rem)] z-20 print-hide"
      >
        {renderRailContent(false)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div
          id="workspace-mobile-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Workspace navigation drawer"
          className="lg:hidden fixed inset-0 z-50 flex print-hide"
        >
          <div
            className="fixed inset-0 bg-[#0F2342]/45 backdrop-blur-[1px]"
            onClick={() => {
              setMobileOpen(false);
              mobileToggleRef.current?.focus();
            }}
          />
          <aside className="relative z-10 w-[280px] max-w-[85vw] h-full shadow-2xl border-r border-[#E2E8F0] drawer-scroll animate-fade-in">
            {renderRailContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
