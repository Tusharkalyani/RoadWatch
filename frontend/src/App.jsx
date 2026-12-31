import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { MotionConfig, motion } from 'framer-motion';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { RoadWatchProvider, useRoadWatch } from './context/RoadWatchContext';
import { mapPageTransition, pageTransition } from './utils/motion';
import Header from './components/Header';
import WorkspaceUtilityBar from './components/WorkspaceUtilityBar';
import AuditAssistantDrawer from './components/AuditAssistantDrawer';
import ActionToast from './components/ActionToast';
import PortalHomePage from './pages/PortalHomePage';
import OverviewPage from './pages/OverviewPage';
import MapPage from './pages/MapPage';
import InspectPage from './pages/InspectPage';
import LedgerPage from './pages/LedgerPage';
import RoadProfilePage from './pages/RoadProfilePage';
import ContractorProfilePage from './pages/ContractorProfilePage';
import CaseDetailPage from './pages/CaseDetailPage';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

function AppShell() {
  const { assistantOpen, setAssistantOpen, error, syncing, refreshData } = useRoadWatch();
  const { pathname } = useLocation();
  const isMapRoute = pathname === '/map';

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1E293B] flex flex-col font-sans selection:bg-[#B48A3E]/20 selection:text-[#0F2342]">
      <Header />
      <WorkspaceUtilityBar />
      <main className="flex-1 min-w-0 w-full">
        {error && (
          <div
            role="alert"
            className="bg-rose-50 border-b border-rose-200 px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900 print-hide"
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <AlertTriangle className="w-4 h-4 text-[#B91C1C] shrink-0" />
              <span>{error}</span>
            </span>
            <button
              type="button"
              onClick={refreshData}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-white border border-rose-300 hover:border-[#0F2342] text-[#0F2342] font-semibold text-[11px] transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3 h-3 text-[#B48A3E] ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Retrying…' : 'Retry Connection'}</span>
            </button>
          </div>
        )}
        <motion.div
          key={pathname}
          variants={isMapRoute ? mapPageTransition : pageTransition}
          initial="initial"
          animate="animate"
          className={isMapRoute ? 'w-full' : 'w-full'}
        >
          <Routes>
            <Route path="/" element={<PortalHomePage />} />
            <Route path="/overview" element={<OverviewPage />} />
            <Route path="/map" element={<MapPage />} />
            <Route path="/inspect" element={<InspectPage />} />
            <Route path="/ledger" element={<LedgerPage />} />
            <Route path="/roads/:roadId" element={<RoadProfilePage />} />
            <Route path="/contractors/:contractorSlug" element={<ContractorProfilePage />} />
            <Route path="/cases/:ticketId" element={<CaseDetailPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </motion.div>
      </main>
      <AuditAssistantDrawer
        open={assistantOpen}
        onClose={() => setAssistantOpen(false)}
      />
      <ActionToast />
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <RoadWatchProvider>
        <BrowserRouter>
          <ScrollToTop />
          <AppShell />
        </BrowserRouter>
      </RoadWatchProvider>
    </MotionConfig>
  );
}
