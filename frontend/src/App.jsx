import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { RoadWatchProvider, useRoadWatch } from './context/RoadWatchContext';
import Header from './components/Header';
import WorkspaceSidebar from './components/WorkspaceSidebar';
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
  const { assistantOpen, setAssistantOpen } = useRoadWatch();

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#1E293B] flex flex-col font-sans selection:bg-[#B48A3E]/20 selection:text-[#0F2342]">
      <Header />
      <div className="flex-1 flex flex-col lg:flex-row min-w-0">
        <WorkspaceSidebar />
        <main className="flex-1 min-w-0">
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
        </main>
      </div>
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
    <RoadWatchProvider>
      <BrowserRouter>
        <ScrollToTop />
        <AppShell />
      </BrowserRouter>
    </RoadWatchProvider>
  );
}
