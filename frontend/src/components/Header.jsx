import React, { useState, useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ShieldCheck, Menu, X } from 'lucide-react';
import { useRoadWatch } from '../context/RoadWatchContext';
import { isActiveStatus } from '../utils/navigation';
import { mobileMenuVariants, tabIndicatorTransition } from '../utils/motion';

export default function Header() {
  const { roads, complaints, stats } = useRoadWatch();
  const { pathname } = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  const stretchCount = stats?.total_stretches ?? stats?.total_roads ?? roads.length;
  const activeSlaCount =
    stats?.active_sla_complaints ??
    stats?.open_complaints ??
    complaints.filter((c) => isActiveStatus(c.status)).length;

  const navItems = [
    { name: 'Portal', path: '/', end: true },
    { name: 'Executive Overview', path: '/overview' },
    { name: 'GIS Map', path: '/map', badge: stretchCount, badgeTone: 'neutral' },
    { name: 'AI Inspector', path: '/inspect' },
    {
      name: 'Accountability Ledger',
      path: '/ledger',
      badge: activeSlaCount,
      badgeTone: activeSlaCount > 0 ? 'alert' : 'neutral',
    },
  ];

  return (
    <header className="bg-[#0F2342] border-b border-[#1E3A5F] text-white sticky top-0 z-50 h-16 shadow-sm">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-full">
        <div className="flex items-center justify-between h-16 gap-4">
          {/* Formal Civic Brand */}
          <NavLink to="/" className="flex items-center gap-3 group shrink-0">
            <div className="w-9 h-9 rounded-md bg-[#162D4F] border border-[#B48A3E]/40 flex items-center justify-center text-[#B48A3E] shadow-sm group-hover:border-[#B48A3E] transition-colors">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-serif tracking-wider font-bold text-base text-white">
                  ROADWATCH
                </span>
                <span className="text-[9px] font-sans font-bold uppercase tracking-widest px-1.5 py-0.5 rounded bg-[#B48A3E]/20 text-[#B48A3E] border border-[#B48A3E]/30">
                  Civic Audit
                </span>
              </div>
              <p className="hidden sm:block text-[10px] tracking-wide text-[#94A3B8] uppercase font-sans">
                Infrastructure Governance Platform
              </p>
            </div>
          </NavLink>

          {/* Single Source of Primary Navigation (All 5 Destinations) */}
          <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-1 xl:gap-2 h-full">
            {navItems.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.end}
                className={({ isActive }) =>
                  `relative h-full inline-flex items-center gap-2 px-3 text-xs uppercase tracking-wider transition-colors font-sans whitespace-nowrap ${
                    isActive
                      ? 'text-white font-bold bg-white/[0.06]'
                      : 'text-[#CBD5E1] hover:text-white font-medium'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span className={isActive ? 'text-[#FDE68A]' : ''}>{item.name}</span>
                    {typeof item.badge === 'number' && (
                      <span
                        className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full tabular-nums leading-none ${
                          item.badgeTone === 'alert'
                            ? 'bg-[#B91C1C] text-white'
                            : isActive
                            ? 'bg-[#B48A3E]/25 text-[#FDE68A] border border-[#B48A3E]/40'
                            : 'bg-white/10 text-slate-200 border border-white/15'
                        }`}
                      >
                        {item.badge.toLocaleString('en-IN')}
                      </span>
                    )}
                    {isActive && (
                      <motion.span
                        layoutId="top-nav-indicator"
                        transition={tabIndicatorTransition}
                        className="absolute bottom-0 inset-x-0 h-[2px] bg-[#B48A3E]"
                      />
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          {/* Mobile / Tablet Hamburger Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="lg:hidden inline-flex items-center justify-center p-2 rounded-md text-[#CBD5E1] hover:text-white hover:bg-white/10 border border-white/15 transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.nav
            key="mobile-nav-drawer"
            variants={mobileMenuVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            aria-label="Mobile navigation"
            className="lg:hidden bg-[#0F2342] border-t border-[#1E3A5F] shadow-xl px-4 py-3 space-y-1"
          >
            {navItems.map((item) => (
              <NavLink
                key={`mob-${item.path}`}
                to={item.path}
                end={item.end}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs uppercase tracking-wider font-sans transition-colors ${
                    isActive
                      ? 'bg-white/10 text-[#FDE68A] font-bold border-l-2 border-[#B48A3E]'
                      : 'text-[#CBD5E1] hover:text-white hover:bg-white/5 font-medium'
                  }`
                }
              >
                <span>{item.name}</span>
                {typeof item.badge === 'number' && (
                  <span
                    className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full tabular-nums ${
                      item.badgeTone === 'alert'
                        ? 'bg-[#B91C1C] text-white'
                        : 'bg-white/10 text-slate-200 border border-white/15'
                    }`}
                  >
                    {item.badge.toLocaleString('en-IN')}
                  </span>
                )}
              </NavLink>
            ))}
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
