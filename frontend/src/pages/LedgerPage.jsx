import React, { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Search,
  RefreshCw,
  Clock,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  ArrowUpDown,
  Download,
  ExternalLink,
  ShieldAlert,
  AlertTriangle,
  LayoutList,
  Rows3,
  X,
} from 'lucide-react';
import { useRoadWatch } from '../context/RoadWatchContext';
import EvidenceModal from '../components/EvidenceModal';
import Breadcrumbs from '../components/Breadcrumbs';
import DetectionBadges from '../components/DetectionBadges';
import GradeFormulaPopover from '../components/GradeFormulaPopover';
import InfoTip from '../components/InfoTip';
import { stepSwapVariants, tabIndicatorTransition } from '../utils/motion';
import {
  ContractorFullDetailPanel,
  EscalationFullDetailPanel,
  RoadFullDetailPanel,
} from '../components/LedgerDetailPanels';
import {
  CIVIC_TOOLTIPS,
  COMPLAINT_STATUS_OPTIONS,
  DLP_STATUS_BADGES,
  GRADE_BADGES,
  SEVERITY_BADGES,
  STATUS_BADGES,
  casePath,
  contractorPath,
  downloadCsv,
  formatAiConfidence,
  formatCrores,
  formatLakhs,
  getBudgetUtilizationPct,
  getHealthTone,
  getRoadBadgeStyle,
  getSlaInfo,
  isActiveStatus,
  roadPath,
  slugify,
} from '../utils/navigation';

const VALID_TABS = ['escalations', 'roads', 'contractors'];
const CLASS_ORDER = { NH: 0, SH: 1, MDR: 2 };
const SEVERITY_RANK = { Critical: 0, High: 1, Medium: 2, Low: 3 };

function SortIndicator({ active, dir }) {
  if (!active) return <ArrowUpDown className="w-3 h-3 text-slate-300 inline ml-1 shrink-0" />;
  return dir === 'asc' ? (
    <ChevronUp className="w-3 h-3 text-[#B48A3E] inline ml-1 shrink-0" />
  ) : (
    <ChevronDown className="w-3 h-3 text-[#B48A3E] inline ml-1 shrink-0" />
  );
}

export default function LedgerPage() {
  const navigate = useNavigate();
  const {
    currentRegion,
    setCurrentRegion,
    roads,
    complaints,
    contractors,
    loading,
    syncing,
    refreshData,
    selectedComplaint,
    setSelectedComplaint,
    setSelectedRoad,
  } = useRoadWatch();

  const [searchParams, setSearchParams] = useSearchParams();

  // Derive active tab from URL (?tab=escalations|roads|contractors)
  const rawTab = (searchParams.get('tab') || 'escalations').toLowerCase();
  const activeTab = VALID_TABS.includes(rawTab) ? rawTab : 'escalations';

  // Shared URL-synced search query, class filter & view mode (?view=full)
  const urlQuery = searchParams.get('q') || '';
  const urlClass = (searchParams.get('class') || 'All').toUpperCase();
  const classFilter = urlClass === 'ALL' ? 'All' : urlClass;
  const fullDetailsMode = (searchParams.get('view') || '').toLowerCase() === 'full';

  const [searchQuery, setSearchQuery] = useState(urlQuery);
  const [expandedRowKeys, setExpandedRowKeys] = useState(() => new Set());

  useEffect(() => {
    setSearchQuery(urlQuery);
  }, [urlQuery]);

  // Clear per-row expand toggles when switching tabs or region
  useEffect(() => {
    setExpandedRowKeys(new Set());
  }, [activeTab, currentRegion]);

  const handleToggleFullDetails = (enableFull) => {
    const next = new URLSearchParams(searchParams);
    if (enableFull) {
      next.set('view', 'full');
    } else {
      next.delete('view');
    }
    setSearchParams(next, { replace: true });
    setExpandedRowKeys(new Set());
  };

  const toggleRowExpanded = (rowKey, e) => {
    if (e) e.stopPropagation();
    setExpandedRowKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) {
        next.delete(rowKey);
      } else {
        next.add(rowKey);
      }
      return next;
    });
  };

  const isRowExpanded = (rowKey) => fullDetailsMode || expandedRowKeys.has(rowKey);

  // Tab 1: SLA Escalations filters & sort
  const [regionFilter, setRegionFilter] = useState('All');
  const [severityFilter, setSeverityFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [escSort, setEscSort] = useState('overdue_desc');

  // Tab 2: All Roads filters, sort & pagination
  const [roadQuickFilter, setRoadQuickFilter] = useState('all'); // 'all' | 'critical' | 'dlp_breach' | 'has_sla'
  const [roadSort, setRoadSort] = useState({ key: 'rhi', dir: 'asc' }); // default: Lowest RHI First
  const [pageSize, setPageSize] = useState(25);
  const [currentPage, setCurrentPage] = useState(1);

  // Tab 3: Contractors filters & sort
  const [contractorQuickFilter, setContractorQuickFilter] = useState('all'); // 'all' | 'dlp_breach' | 'overdue' | 'at_risk'
  const [contractorSort, setContractorSort] = useState({ key: 'score', dir: 'asc' }); // default: Highest risk first

  // Map road_id -> Road for cross-referencing contractors inside Tab 1
  const roadById = useMemo(() => {
    const map = new Map();
    roads.forEach((r) => map.set(r.id, r));
    return map;
  }, [roads]);

  // Group roads & unresolved complaints by contractor slug for instant inline full dossiers
  const roadsByContractorSlug = useMemo(() => {
    const map = new Map();
    roads.forEach((r) => {
      const key = (r.contractor_slug || slugify(r.contractor_name)).toLowerCase();
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(r);
    });
    map.forEach((list) => {
      list.sort((a, b) => (Number(a.road_health_score) || 0) - (Number(b.road_health_score) || 0));
    });
    return map;
  }, [roads]);

  const openComplaintsByContractorSlug = useMemo(() => {
    const map = new Map();
    complaints.forEach((c) => {
      if (!isActiveStatus(c.status)) return;
      const road = roadById.get(c.road_id);
      if (!road) return;
      const key = (road.contractor_slug || slugify(road.contractor_name)).toLowerCase();
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(c);
    });
    return map;
  }, [complaints, roadById]);

  // Dynamic road class list from active dataset
  const availableRoadClasses = useMemo(() => {
    const set = new Set();
    roads.forEach((r) => {
      if (r.road_type) set.add(String(r.road_type).toUpperCase());
    });
    complaints.forEach((c) => {
      if (c.road_type) set.add(String(c.road_type).toUpperCase());
    });
    return Array.from(set).sort(
      (a, b) => (CLASS_ORDER[a] ?? 99) - (CLASS_ORDER[b] ?? 99) || a.localeCompare(b)
    );
  }, [roads, complaints]);

  // Reset pagination when roads filters/sort/region change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, classFilter, roadQuickFilter, roadSort, pageSize, currentRegion]);

  // Update URL tab (pushes history entry so browser Back/Forward works cleanly)
  const handleTabChange = (tab) => {
    if (tab === activeTab) return;
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next);
  };

  const handleClassChange = (val) => {
    const next = new URLSearchParams(searchParams);
    if (!val || val === 'All') {
      next.delete('class');
    } else {
      next.set('class', val.toUpperCase());
    }
    setSearchParams(next, { replace: true });
  };

  const handleSearchChange = (val) => {
    setSearchQuery(val);
    const next = new URLSearchParams(searchParams);
    if (!val.trim()) {
      next.delete('q');
    } else {
      next.set('q', val);
    }
    setSearchParams(next, { replace: true });
  };

  // --- Tab 1: Filtered & Sorted SLA Escalations ---
  const escalationCounts = useMemo(() => {
    let active = 0;
    let resolved = 0;
    complaints.forEach((c) => {
      if (isActiveStatus(c.status)) active += 1;
      else resolved += 1;
    });
    return { active, resolved, total: complaints.length };
  }, [complaints]);

  const filteredEscalations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = complaints.filter((c) => {
      if (regionFilter !== 'All' && c.region !== regionFilter) return false;
      if (classFilter !== 'All' && (c.road_type || '').toUpperCase() !== classFilter) return false;
      if (severityFilter !== 'All' && c.severity !== severityFilter) return false;
      if (statusFilter === 'Active' && !isActiveStatus(c.status)) return false;
      else if (statusFilter === 'Resolved' && isActiveStatus(c.status)) return false;
      else if (statusFilter !== 'All' && statusFilter !== 'Active' && statusFilter !== 'Resolved' && c.status !== statusFilter) return false;
      if (q) {
        const linkedRoad = roadById.get(c.road_id);
        const matchTrack = c.tracking_id?.toLowerCase().includes(q);
        const matchRoad = c.road_name?.toLowerCase().includes(q);
        const matchType = c.damage_type?.toLowerCase().includes(q);
        const matchAuth = c.routed_authority?.toLowerCase().includes(q);
        const matchContractor = linkedRoad?.contractor_name?.toLowerCase().includes(q);
        if (!matchTrack && !matchRoad && !matchType && !matchAuth && !matchContractor) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (escSort === 'overdue_desc') {
        const aInfo = getSlaInfo(a.sla_deadline);
        const bInfo = getSlaInfo(b.sla_deadline);
        const aResolved = isActiveStatus(a.status) ? 0 : 1;
        const bResolved = isActiveStatus(b.status) ? 0 : 1;
        if (aResolved !== bResolved) return aResolved - bResolved;
        const aDiff = aInfo.diffHours ?? Number.MAX_SAFE_INTEGER;
        const bDiff = bInfo.diffHours ?? Number.MAX_SAFE_INTEGER;
        return aDiff - bDiff;
      }
      if (escSort === 'severity_desc') {
        const rDiff = (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9);
        if (rDiff !== 0) return rDiff;
      }
      if (escSort === 'deadline_asc') {
        const aTs = a.sla_deadline ? new Date(a.sla_deadline).getTime() : Number.MAX_SAFE_INTEGER;
        const bTs = b.sla_deadline ? new Date(b.sla_deadline).getTime() : Number.MAX_SAFE_INTEGER;
        return aTs - bTs;
      }
      // newest_desc
      const aCreated = a.created_at ? new Date(a.created_at).getTime() : 0;
      const bCreated = b.created_at ? new Date(b.created_at).getTime() : 0;
      return bCreated - aCreated;
    });
  }, [complaints, regionFilter, classFilter, severityFilter, statusFilter, searchQuery, escSort, roadById]);

  // --- Tab 2: Filtered, Sorted & Paginated Roads ---
  const roadCounts = useMemo(() => {
    let critical = 0;
    let dlpBreach = 0;
    let hasSla = 0;
    roads.forEach((r) => {
      if ((Number(r.road_health_score) || 0) < 50) critical += 1;
      if (r.dlp_status === 'Breach') dlpBreach += 1;
      const activeCnt = r.active_complaints_count ?? r.open_complaints_count ?? 0;
      if (activeCnt > 0) hasSla += 1;
    });
    return { critical, dlpBreach, hasSla };
  }, [roads]);

  const filteredRoads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = roads.filter((r) => {
      if (classFilter !== 'All' && (r.road_type || '').toUpperCase() !== classFilter) return false;
      const rhi = Number(r.road_health_score) || 0;
      const activeCnt = r.active_complaints_count ?? r.open_complaints_count ?? 0;
      if (roadQuickFilter === 'critical' && rhi >= 50) return false;
      if (roadQuickFilter === 'dlp_breach' && r.dlp_status !== 'Breach') return false;
      if (roadQuickFilter === 'has_sla' && activeCnt <= 0) return false;

      if (q) {
        const matchName = r.name?.toLowerCase().includes(q);
        const matchWay = r.osm_way_id?.toLowerCase().includes(q);
        const matchDiv = r.bbmp_division?.toLowerCase().includes(q);
        const matchContractor = r.contractor_name?.toLowerCase().includes(q);
        const matchRef = r.road_ref?.toLowerCase().includes(q);
        if (!matchName && !matchWay && !matchDiv && !matchContractor && !matchRef) return false;
      }
      return true;
    });

    const dirMul = roadSort.dir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      switch (roadSort.key) {
        case 'name':
          return dirMul * (a.name || '').localeCompare(b.name || '');
        case 'length':
          return dirMul * ((Number(a.length_km) || 0) - (Number(b.length_km) || 0));
        case 'dlp': {
          const rank = { Breach: 0, Active: 1, Expired: 2, 'N/A': 3 };
          return dirMul * ((rank[a.dlp_status] ?? 3) - (rank[b.dlp_status] ?? 3));
        }
        case 'contractor':
          return dirMul * (a.contractor_name || '').localeCompare(b.contractor_name || '');
        case 'budget':
          return dirMul * ((Number(a.budget_sanctioned) || 0) - (Number(b.budget_sanctioned) || 0));
        case 'complaints': {
          const aCnt = a.active_complaints_count ?? a.open_complaints_count ?? 0;
          const bCnt = b.active_complaints_count ?? b.open_complaints_count ?? 0;
          return dirMul * (aCnt - bCnt);
        }
        case 'rhi':
        default: {
          const diff = (Number(a.road_health_score) || 0) - (Number(b.road_health_score) || 0);
          return diff !== 0 ? dirMul * diff : (a.name || '').localeCompare(b.name || '');
        }
      }
    });
  }, [roads, classFilter, roadQuickFilter, searchQuery, roadSort]);

  const effectivePageSize = pageSize === 0 ? Math.max(1, filteredRoads.length) : pageSize;
  const totalRoadPages = pageSize === 0 ? 1 : Math.max(1, Math.ceil(filteredRoads.length / effectivePageSize));
  const safePage = Math.min(currentPage, totalRoadPages);
  const paginatedRoads = useMemo(() => {
    if (pageSize === 0) return filteredRoads;
    const start = (safePage - 1) * pageSize;
    return filteredRoads.slice(start, start + pageSize);
  }, [filteredRoads, safePage, pageSize]);

  const pageStartIdx = filteredRoads.length === 0 ? 0 : pageSize === 0 ? 1 : (safePage - 1) * pageSize + 1;
  const pageEndIdx = pageSize === 0 ? filteredRoads.length : Math.min(filteredRoads.length, safePage * pageSize);

  const toggleRoadSort = (key, defaultDir = 'asc') => {
    setRoadSort((prev) => {
      if (prev.key === key) {
        return { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' };
      }
      return { key, dir: defaultDir };
    });
  };

  // --- Tab 3: Filtered & Sorted Contractors ---
  const contractorSummary = useMemo(() => {
    const totalContractors = contractors.length;
    const totalSanctionedLakhs = contractors.reduce(
      (sum, c) => sum + (Number(c.total_sanctioned_lakhs ?? (c.total_sanctioned_cr || 0) * 100) || 0),
      0
    );
    const totalSpentLakhs = contractors.reduce(
      (sum, c) => sum + (Number(c.total_spent_lakhs ?? (c.total_spent_cr || 0) * 100) || 0),
      0
    );
    const totalBreaches = contractors.reduce((sum, c) => sum + (Number(c.dlp_breach_count) || 0), 0);
    const avgRhi =
      totalContractors > 0
        ? (
            contractors.reduce((sum, c) => sum + (Number(c.avg_rhi) || 0), 0) /
            totalContractors
          ).toFixed(1)
        : '0.0';
    return {
      totalContractors,
      totalSanctionedCr: totalSanctionedLakhs / 100,
      totalSpentCr: totalSpentLakhs / 100,
      totalBreaches,
      avgRhi,
    };
  }, [contractors]);

  const contractorQuickCounts = useMemo(() => {
    let dlpBreach = 0;
    let overdue = 0;
    let atRisk = 0;
    contractors.forEach((c) => {
      if ((c.dlp_breach_count || 0) > 0) dlpBreach += 1;
      if ((c.overdue_complaints || 0) > 0) overdue += 1;
      if (c.grade === 'C' || c.grade === 'D') atRisk += 1;
    });
    return { dlpBreach, overdue, atRisk };
  }, [contractors]);

  const filteredContractors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = contractors.filter((c) => {
      if (contractorQuickFilter === 'dlp_breach' && (c.dlp_breach_count || 0) <= 0) return false;
      if (contractorQuickFilter === 'overdue' && (c.overdue_complaints || 0) <= 0) return false;
      if (contractorQuickFilter === 'at_risk' && c.grade !== 'C' && c.grade !== 'D') return false;

      if (q) {
        const matchName = c.name?.toLowerCase().includes(q);
        const matchDiv = (c.divisions || []).some((d) => d.toLowerCase().includes(q));
        if (!matchName && !matchDiv) return false;
      }
      return true;
    });

    const dirMul = contractorSort.dir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      switch (contractorSort.key) {
        case 'name':
          return dirMul * (a.name || '').localeCompare(b.name || '');
        case 'stretches':
          return dirMul * ((a.stretch_count || 0) - (b.stretch_count || 0));
        case 'rhi':
          return dirMul * ((a.avg_rhi || 0) - (b.avg_rhi || 0));
        case 'budget':
          return dirMul * ((a.total_sanctioned_cr || 0) - (b.total_sanctioned_cr || 0));
        case 'overdue':
          return dirMul * ((a.overdue_complaints || 0) - (b.overdue_complaints || 0));
        case 'breaches':
          return dirMul * ((a.dlp_breach_count || 0) - (b.dlp_breach_count || 0));
        case 'score':
        default: {
          const diff = (a.accountability_score || 0) - (b.accountability_score || 0);
          return diff !== 0 ? dirMul * diff : (a.name || '').localeCompare(b.name || '');
        }
      }
    });
  }, [contractors, contractorQuickFilter, searchQuery, contractorSort]);

  const toggleContractorSort = (key, defaultDir = 'desc') => {
    setContractorSort((prev) => {
      if (prev.key === key) {
        return { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' };
      }
      return { key, dir: defaultDir };
    });
  };

  // --- CSV Export for Active Tab ---
  const handleExportCsv = () => {
    const regionSlug = currentRegion === 'BLR' ? 'bengaluru' : 'kothri_kalan';
    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    if (activeTab === 'roads') {
      const headers = [
        'Road ID',
        'Way ID',
        'Road Name',
        'Class',
        'Division',
        'Length (km)',
        'RHI Score',
        'DLP Status',
        'DLP Expiry',
        'Contractor',
        'Sanctioned (Lakhs INR)',
        'Spent (Lakhs INR)',
        'Utilization (%)',
        'Active Complaints',
      ];
      const rows = filteredRoads.map((r) => [
        r.id,
        r.osm_way_id || '',
        r.name,
        r.road_type,
        r.bbmp_division || '',
        r.length_km ?? '',
        r.road_health_score,
        r.dlp_status || 'N/A',
        r.dlp_expiry_date || '',
        r.contractor_name,
        r.budget_sanctioned,
        r.budget_spent,
        getBudgetUtilizationPct(r.budget_spent, r.budget_sanctioned),
        r.active_complaints_count ?? r.open_complaints_count ?? 0,
      ]);
      downloadCsv(`roadwatch-${regionSlug}-roads-${dateStr}.csv`, headers, rows);
      return;
    }

    if (activeTab === 'contractors') {
      const headers = [
        'Contractor Name',
        'Slug',
        'Grade',
        'Accountability Score',
        'Divisions',
        'Stretches',
        'Total Length (km)',
        'Avg RHI',
        'Min RHI',
        'Worst Road',
        'Sanctioned (Cr INR)',
        'Spent (Cr INR)',
        'Utilization (%)',
        'Open Complaints',
        'Critical Complaints',
        'Overdue Complaints',
        'Active DLP Stretches',
        'DLP Breaches',
      ];
      const rows = filteredContractors.map((c) => [
        c.name,
        c.slug,
        c.grade,
        c.accountability_score,
        (c.divisions || []).join('; '),
        c.stretch_count,
        c.total_km,
        c.avg_rhi,
        c.min_rhi,
        c.worst_road?.name || '',
        c.total_sanctioned_cr,
        c.total_spent_cr,
        c.utilization_pct,
        c.open_complaints,
        c.critical_complaints,
        c.overdue_complaints,
        c.dlp_active_count,
        c.dlp_breach_count,
      ]);
      downloadCsv(`roadwatch-${regionSlug}-contractors-${dateStr}.csv`, headers, rows);
      return;
    }

    // Default: SLA Escalations
    const headers = [
      'Tracking ID',
      'Filed Date',
      'Region',
      'Road Name',
      'Road Class',
      'Contractor',
      'Damage Type',
      'Severity',
      'AI Confidence (%)',
      'Routed Authority',
      'SLA Deadline',
      'SLA Status',
      'Case Status',
    ];
    const rows = filteredEscalations.map((c) => {
      const info = getSlaInfo(c.sla_deadline);
      const linkedRoad = roadById.get(c.road_id);
      return [
        c.tracking_id,
        c.created_at ? new Date(c.created_at).toISOString().slice(0, 10) : '',
        c.region,
        c.road_name || '',
        c.road_type || '',
        linkedRoad?.contractor_name || '',
        c.damage_type,
        c.severity,
        c.confidence != null ? Math.round(c.confidence * 100) : '',
        c.routed_authority || '',
        c.sla_deadline ? new Date(c.sla_deadline).toISOString().slice(0, 10) : '',
        info.text,
        c.status,
      ];
    });
    downloadCsv(`roadwatch-${regionSlug}-escalations-${dateStr}.csv`, headers, rows);
  };

  const handleFocusRoadOnMap = (road, e) => {
    if (e) e.stopPropagation();
    setSelectedRoad(road);
    navigate('/map');
  };

  const roadSortSelectValue = `${roadSort.key}_${roadSort.dir}`;
  const handleRoadSortSelect = (val) => {
    const [key, dir] = val.split('_');
    setRoadSort({ key, dir });
  };

  const contractorSortSelectValue = `${contractorSort.key}_${contractorSort.dir}`;
  const handleContractorSortSelect = (val) => {
    const [key, dir] = val.split('_');
    setContractorSort({ key, dir });
  };

  const activeExportCount =
    activeTab === 'roads'
      ? filteredRoads.length
      : activeTab === 'contractors'
      ? filteredContractors.length
      : filteredEscalations.length;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <Breadcrumbs
        items={[
          { label: 'Portal', to: '/' },
          { label: 'Accountability Ledger' },
        ]}
      />

      {/* Formal Civic Header with Exactly One Primary Action Button */}
      <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4 pb-6 border-b border-[#E2E8F0]">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="text-[10px] font-sans font-bold uppercase tracking-widest px-2.5 py-0.5 rounded bg-[#0F2342] text-[#B48A3E]">
              Statutory Register
            </span>
            <div
              className="inline-flex items-center rounded border border-[#CBD5E1] bg-white overflow-hidden text-[10px] font-mono font-bold"
              role="group"
              aria-label="Active Jurisdiction"
            >
              <button
                type="button"
                onClick={() => setCurrentRegion('MP')}
                className={`px-2 py-0.5 transition-colors ${
                  currentRegion === 'MP'
                    ? 'bg-[#FDF8EE] text-[#0F2342] border-r border-[#B48A3E]/40'
                    : 'text-[#64748B] hover:text-[#0F2342] border-r border-[#E2E8F0]'
                }`}
              >
                MP
              </button>
              <button
                type="button"
                onClick={() => setCurrentRegion('BLR')}
                className={`px-2 py-0.5 transition-colors ${
                  currentRegion === 'BLR'
                    ? 'bg-[#FDF8EE] text-[#0F2342]'
                    : 'text-[#64748B] hover:text-[#0F2342]'
                }`}
              >
                BLR
              </button>
            </div>
            <span className="text-xs text-[#64748B] font-mono">
              {currentRegion === 'BLR' ? 'Bengaluru Urban (BBMP)' : 'Kothri Kalan / Sehore (MP)'}
            </span>
          </div>
          <h1 className="text-3xl font-serif font-bold text-[#0F2342] tracking-tight">
            Accountability Ledger
          </h1>
          <p className="text-xs text-[#64748B] mt-1 max-w-2xl leading-relaxed">
            Unified public registry of statutory SLA escalations, mapped road corridors, and backend-scored contractor accountability across NHAI, State PWD, and BBMP.
          </p>
          <div className="mt-2.5 inline-flex flex-wrap items-center gap-2 text-[11px] text-[#64748B] bg-[#FAF9F6] border border-[#E2E8F0] rounded-lg px-2.5 py-1.5">
            <span className="font-mono font-bold text-[10px] text-[#0F2342] uppercase tracking-wide">
              Sample Audit Dataset · OSM / Synthetic Demo Records
            </span>
            <span className="hidden sm:inline">•</span>
            <span>Bengaluru road geometry from master CSV / OSM; demo complaints, dates &amp; office contacts are synthetic.</span>
          </div>
        </div>

        {/* Strict Single Primary Action Button on Page */}
        <button
          type="button"
          onClick={refreshData}
          disabled={syncing}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F2342] text-white text-xs font-bold uppercase tracking-wider hover:bg-[#162D4F] transition-colors shadow-sm shrink-0 disabled:opacity-75"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#B48A3E] ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? 'Syncing…' : 'Sync Audit Ledger'}</span>
        </button>
      </div>

      {/* URL-Synced 3-Tab Navigation Bar */}
      <div
        className="flex items-center gap-1 border-b border-[#E2E8F0] overflow-x-auto"
        role="tablist"
        aria-label="Accountability Ledger Views"
      >
        {[
          { id: 'escalations', label: 'SLA Escalations', count: escalationCounts.active },
          { id: 'roads', label: 'All Roads', count: roads.length },
          { id: 'contractors', label: 'Contractors', count: contractors.length },
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleTabChange(tab.id)}
              className={`relative inline-flex items-center gap-2 px-4 py-3 text-xs font-bold tracking-wide transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'text-[#0F2342] bg-white/80'
                  : 'text-[#64748B] hover:text-[#0F2342] hover:bg-slate-50/70'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold tabular-nums border transition-colors ${
                  isActive
                    ? 'bg-[#0F2342] text-[#B48A3E] border-[#0F2342]'
                    : 'bg-[#FAF9F6] text-[#64748B] border-[#E2E8F0]'
                }`}
              >
                {tab.count}
              </span>
              {isActive && (
                <motion.span
                  layoutId="ledger-tab-indicator"
                  transition={tabIndicatorTransition}
                  className="absolute bottom-0 inset-x-0 h-[2px] bg-[#B48A3E]"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Tab 3 Summary Strip (Compact 4-Stat Bar + Grade Formula Explainer) */}
      {activeTab === 'contractors' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <span className="text-[11px] text-[#64748B]">
              Scores computed live on the backend from portfolio RHI, overdue SLAs, DLP breaches, and critical defects.
            </span>
            <GradeFormulaPopover align="right" />
          </div>
          <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-2xs overflow-hidden">
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[#E2E8F0]">
            <div className="p-4 sm:px-5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                Total Audited Contractors
              </span>
              <div className="text-2xl font-serif font-bold text-[#0F2342] tabular-nums mt-0.5">
                {contractorSummary.totalContractors}
              </div>
            </div>
            <div className="p-4 sm:px-5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                Total Portfolio Value
              </span>
              <div className="flex flex-wrap items-baseline gap-x-1.5 mt-0.5">
                <span className="text-xl sm:text-2xl font-serif font-bold text-[#0F2342] tabular-nums whitespace-nowrap">
                  {formatCrores(contractorSummary.totalSpentCr)}
                </span>
                <span className="text-[11px] font-mono text-[#64748B] tabular-nums whitespace-nowrap">
                  / {formatCrores(contractorSummary.totalSanctionedCr)}
                </span>
              </div>
            </div>
            <div className="p-4 sm:px-5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                Active DLP Breaches
              </span>
              <div
                className={`text-2xl font-serif font-bold tabular-nums mt-0.5 ${
                  contractorSummary.totalBreaches > 0 ? 'text-[#B91C1C]' : 'text-[#107548]'
                }`}
              >
                {contractorSummary.totalBreaches}
              </div>
            </div>
            <div className="p-4 sm:px-5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                Avg Contractor RHI
              </span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-2xl font-serif font-bold text-[#0F2342] tabular-nums">
                  {contractorSummary.avgRhi}
                </span>
                <span className="text-xs font-mono text-[#64748B]">/ 100</span>
              </div>
            </div>
          </div>
        </div>
        </div>
      )}

      {/* Unified Filter & Toolbar Card */}
      <div className="bg-white p-4 rounded-xl border border-[#E2E8F0] space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-3">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder={
                activeTab === 'roads'
                  ? 'Search road name, Way ID, division, or contractor...'
                  : activeTab === 'contractors'
                  ? 'Search contractor name or division...'
                  : 'Search tracking ID, road stretch, authority, contractor...'
              }
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              className="w-full bg-[#FAF9F6] border border-[#CBD5E1] rounded-lg pl-9 pr-8 py-2 text-xs text-[#0F2342] placeholder-[#94A3B8] focus:outline-none focus:border-[#0F2342]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => handleSearchChange('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-2 text-[#94A3B8] hover:text-[#0F2342]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Tab-specific dropdown filters & sort */}
          {activeTab === 'escalations' && (
            <>
              <select
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                aria-label="Filter by region"
                className="bg-[#FAF9F6] border border-[#CBD5E1] rounded-lg px-3 py-2 text-xs text-[#0F2342] focus:outline-none focus:border-[#0F2342]"
              >
                <option value="All">All Jurisdictions</option>
                <option value="BLR">Bengaluru (BLR)</option>
                <option value="MP">Kothri Kalan (MP)</option>
              </select>

              <select
                value={classFilter}
                onChange={(e) => handleClassChange(e.target.value)}
                aria-label="Filter by road class"
                className="bg-[#FAF9F6] border border-[#CBD5E1] rounded-lg px-3 py-2 text-xs text-[#0F2342] focus:outline-none focus:border-[#0F2342]"
              >
                <option value="All">All Classes</option>
                {availableRoadClasses.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>

              <select
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
                aria-label="Filter by severity"
                className="bg-[#FAF9F6] border border-[#CBD5E1] rounded-lg px-3 py-2 text-xs text-[#0F2342] focus:outline-none focus:border-[#0F2342]"
              >
                <option value="All">All Severities</option>
                <option value="Critical">Critical (48h)</option>
                <option value="High">High (7d)</option>
                <option value="Medium">Medium (15d)</option>
                <option value="Low">Low (30d)</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by status"
                className="bg-[#FAF9F6] border border-[#CBD5E1] rounded-lg px-3 py-2 text-xs text-[#0F2342] focus:outline-none focus:border-[#0F2342]"
              >
                <option value="All">All Stages</option>
                <option value="Active">Active (Unresolved)</option>
                {COMPLAINT_STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>

              <select
                value={escSort}
                onChange={(e) => setEscSort(e.target.value)}
                aria-label="Sort escalations"
                className="bg-[#FAF9F6] border border-[#CBD5E1] rounded-lg px-3 py-2 text-xs text-[#0F2342] font-medium focus:outline-none focus:border-[#0F2342]"
              >
                <option value="overdue_desc">Sort: Most Overdue</option>
                <option value="severity_desc">Sort: Highest Severity</option>
                <option value="deadline_asc">Sort: Deadline Soonest</option>
                <option value="newest_desc">Sort: Newest Filed</option>
              </select>
            </>
          )}

          {activeTab === 'roads' && (
            <select
              value={roadSortSelectValue}
              onChange={(e) => handleRoadSortSelect(e.target.value)}
              aria-label="Sort roads"
              className="bg-[#FAF9F6] border border-[#CBD5E1] rounded-lg px-3 py-2 text-xs text-[#0F2342] font-medium focus:outline-none focus:border-[#0F2342]"
            >
              <option value="rhi_asc">Sort: Lowest RHI First</option>
              <option value="rhi_desc">Sort: Highest RHI First</option>
              <option value="budget_desc">Sort: Highest Budget</option>
              <option value="complaints_desc">Sort: Most Open SLAs</option>
              <option value="length_desc">Sort: Longest Corridor</option>
              <option value="name_asc">Sort: Name (A–Z)</option>
            </select>
          )}

          {activeTab === 'contractors' && (
            <select
              value={contractorSortSelectValue}
              onChange={(e) => handleContractorSortSelect(e.target.value)}
              aria-label="Sort contractors"
              className="bg-[#FAF9F6] border border-[#CBD5E1] rounded-lg px-3 py-2 text-xs text-[#0F2342] font-medium focus:outline-none focus:border-[#0F2342]"
            >
              <option value="score_asc">Sort: Highest Risk First</option>
              <option value="score_desc">Sort: Highest Score First</option>
              <option value="overdue_desc">Sort: Most Overdue SLAs</option>
              <option value="breaches_desc">Sort: Most DLP Breaches</option>
              <option value="rhi_asc">Sort: Lowest Avg RHI</option>
              <option value="budget_desc">Sort: Highest Budget</option>
              <option value="stretches_desc">Sort: Most Stretches</option>
            </select>
          )}

          {/* Compact | Full Details View Toggle */}
          <div
            className="inline-flex items-center rounded-lg border border-[#CBD5E1] bg-[#FAF9F6] p-0.5 shrink-0"
            role="group"
            aria-label="Detail view mode"
          >
            <button
              type="button"
              onClick={() => handleToggleFullDetails(false)}
              className={`relative inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                !fullDetailsMode
                  ? 'text-[#0F2342]'
                  : 'text-[#64748B] hover:text-[#0F2342]'
              }`}
              title="Compact scannable table rows"
            >
              {!fullDetailsMode && (
                <motion.span
                  layoutId="ledger-view-pill"
                  transition={tabIndicatorTransition}
                  className="absolute inset-0 rounded-md bg-white shadow-2xs border border-[#E2E8F0]"
                />
              )}
              <Rows3 className="relative z-10 w-3.5 h-3.5 text-[#B48A3E]" />
              <span className="relative z-10">Compact</span>
            </button>
            <button
              type="button"
              onClick={() => handleToggleFullDetails(true)}
              className={`relative inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                fullDetailsMode
                  ? 'text-[#0F2342]'
                  : 'text-[#64748B] hover:text-[#0F2342]'
              }`}
              title="Show every detail for every road, contractor, and filing inline"
            >
              {fullDetailsMode && (
                <motion.span
                  layoutId="ledger-view-pill"
                  transition={tabIndicatorTransition}
                  className="absolute inset-0 rounded-md bg-white shadow-2xs border border-[#B48A3E]/60"
                />
              )}
              <LayoutList className="relative z-10 w-3.5 h-3.5 text-[#B48A3E]" />
              <span className="relative z-10">Full Details</span>
            </button>
          </div>

          {/* Subtle Civic Audit CSV Export Button */}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={activeExportCount === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-[#CBD5E1] hover:border-[#B48A3E] text-[#0F2342] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
            title="Download filtered and sorted view as CSV"
          >
            <Download className="w-3.5 h-3.5 text-[#B48A3E]" />
            <span>Export CSV</span>
          </button>
        </div>

        {/* Quick Status Filter Pills for Tab 1 (SLA Escalations) */}
        {activeTab === 'escalations' && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E2E8F0]">
            {[
              { id: 'Active', label: 'Active SLAs', count: escalationCounts.active, tone: 'amber' },
              { id: 'Resolved', label: 'Resolved History', count: escalationCounts.resolved, tone: 'emerald' },
              { id: 'All', label: 'All Filings', count: escalationCounts.total },
            ].map((chip) => {
              const active = statusFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setStatusFilter(chip.id)}
                  className={`relative inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'text-white border-[#0F2342]'
                      : 'bg-[#FAF9F6] text-[#1E293B] border-[#CBD5E1] hover:border-[#B48A3E]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="ledger-esc-status-pill"
                      transition={tabIndicatorTransition}
                      className="absolute inset-0 rounded-full bg-[#0F2342]"
                    />
                  )}
                  <span className="relative z-10">{chip.label}</span>
                  <span
                    className={`relative z-10 font-mono text-[10px] tabular-nums ${
                      active
                        ? 'text-[#B48A3E]'
                        : chip.tone === 'emerald'
                        ? 'text-[#107548] font-bold'
                        : chip.tone === 'amber' && chip.count > 0
                        ? 'text-[#B91C1C] font-bold'
                        : 'text-[#64748B]'
                    }`}
                  >
                    {chip.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Quick Filter Chips for Tab 2 (All Roads) */}
        {activeTab === 'roads' && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E2E8F0]">
            {[
              { id: 'all', label: 'All', count: roads.length },
              { id: 'critical', label: 'Critical RHI (< 50)', count: roadCounts.critical, tone: 'rose' },
              { id: 'dlp_breach', label: 'DLP Breaches', count: roadCounts.dlpBreach, tone: 'rose' },
              { id: 'has_sla', label: 'Has Open SLA', count: roadCounts.hasSla, tone: 'amber' },
            ].map((chip) => {
              const active = roadQuickFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setRoadQuickFilter(chip.id)}
                  className={`relative inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'text-white border-[#0F2342]'
                      : 'bg-[#FAF9F6] text-[#1E293B] border-[#CBD5E1] hover:border-[#B48A3E]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="ledger-road-quick-pill"
                      transition={tabIndicatorTransition}
                      className="absolute inset-0 rounded-full bg-[#0F2342]"
                    />
                  )}
                  <span className="relative z-10">{chip.label}</span>
                  <span
                    className={`relative z-10 font-mono text-[10px] tabular-nums ${
                      active
                        ? 'text-[#B48A3E]'
                        : chip.tone === 'rose' && chip.count > 0
                        ? 'text-rose-700 font-bold'
                        : 'text-[#64748B]'
                    }`}
                  >
                    {chip.count}
                  </span>
                </button>
              );
            })}

            <span className="h-4 w-px bg-[#E2E8F0] mx-1 hidden sm:inline-block" />

            <button
              type="button"
              onClick={() => handleClassChange('All')}
              className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border transition-colors whitespace-nowrap ${
                classFilter === 'All'
                  ? 'bg-[#FDF8EE] text-[#0F2342] border-[#B48A3E]'
                  : 'bg-white text-[#64748B] border-[#CBD5E1] hover:border-[#B48A3E]'
              }`}
            >
              All Classes
            </button>
            {availableRoadClasses.map((cls) => {
              const active = classFilter === cls;
              return (
                <button
                  key={cls}
                  type="button"
                  onClick={() => handleClassChange(active ? 'All' : cls)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#FDF8EE] text-[#0F2342] border-[#B48A3E]'
                      : 'bg-white text-[#64748B] border-[#CBD5E1] hover:border-[#B48A3E]'
                  }`}
                >
                  {cls}
                </button>
              );
            })}
          </div>
        )}

        {/* Quick Filter Chips for Tab 3 (Contractors) */}
        {activeTab === 'contractors' && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E2E8F0]">
            {[
              { id: 'all', label: 'All', count: contractors.length },
              { id: 'dlp_breach', label: 'Has DLP Breaches', count: contractorQuickCounts.dlpBreach, tone: 'rose' },
              { id: 'overdue', label: 'Has Overdue SLAs', count: contractorQuickCounts.overdue, tone: 'rose' },
              { id: 'at_risk', label: 'Grade C / D (At Risk)', count: contractorQuickCounts.atRisk, tone: 'amber' },
            ].map((chip) => {
              const active = contractorQuickFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setContractorQuickFilter(chip.id)}
                  className={`relative inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'text-white border-[#0F2342]'
                      : 'bg-[#FAF9F6] text-[#1E293B] border-[#CBD5E1] hover:border-[#B48A3E]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="ledger-con-quick-pill"
                      transition={tabIndicatorTransition}
                      className="absolute inset-0 rounded-full bg-[#0F2342]"
                    />
                  )}
                  <span className="relative z-10">{chip.label}</span>
                  <span
                    className={`relative z-10 font-mono text-[10px] tabular-nums ${
                      active
                        ? 'text-[#B48A3E]'
                        : chip.tone === 'rose' && chip.count > 0
                        ? 'text-rose-700 font-bold'
                        : 'text-[#64748B]'
                    }`}
                  >
                    {chip.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Audit Record Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B] px-1 font-mono tabular-nums">
        <div className="flex flex-wrap items-center gap-2">
          {activeTab === 'escalations' && (
            <span>
              Showing {filteredEscalations.length} of {escalationCounts.total} filings ({escalationCounts.active} active · {escalationCounts.resolved} resolved)
            </span>
          )}
          {activeTab === 'roads' && (
            <span>
              {filteredRoads.length === 0
                ? 'Showing 0 stretches'
                : `Showing ${pageStartIdx}–${pageEndIdx} of ${filteredRoads.length} stretches`}
              {filteredRoads.length !== roads.length ? ` (filtered from ${roads.length})` : ''}
            </span>
          )}
          {activeTab === 'contractors' && (
            <span>
              Showing {filteredContractors.length} of {contractors.length} audited contractors
            </span>
          )}
          {classFilter !== 'All' && activeTab !== 'contractors' && (
            <button
              type="button"
              onClick={() => handleClassChange('All')}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FDF8EE] text-[#B48A3E] border border-[#B48A3E]/40 text-[10px] font-bold uppercase hover:bg-[#0F2342] hover:text-white hover:border-[#0F2342] transition-colors"
            >
              <span>Class: {classFilter}</span>
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
        <span className="hidden sm:inline font-sans text-[11px]">
          {activeTab === 'escalations'
            ? 'Click any row for evidence modal, or click IDs & names for deep-link dossiers'
            : activeTab === 'roads'
            ? 'Click any stretch to open its profile, or Map ↗ to center on the GIS canvas'
            : 'Click any contractor row to open their full backend scorecard'}
        </span>
      </div>

      {/* ================= TAB 1: SLA ESCALATIONS ================= */}
      {activeTab === 'escalations' && (
        <motion.div
          key="ledger-tab-escalations"
          variants={stepSwapVariants}
          initial="initial"
          animate="animate"
          className="bg-white rounded-xl border border-[#E2E8F0] overflow-hidden shadow-sm"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF9F6] text-[#64748B] font-bold uppercase tracking-wider text-[10px] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-3.5 px-3.5 whitespace-nowrap">Tracking ID</th>
                  <th className="py-3.5 px-3 min-w-[210px]">Road &amp; Contractor</th>
                  <th className="py-3.5 px-3 min-w-[170px]">Damage &amp; Severity</th>
                  <th className="py-3.5 px-3 min-w-[220px] max-w-[300px]">Routed Authority</th>
                  <th className="py-3.5 px-3 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1">
                      <span>SLA Deadline</span>
                      <InfoTip
                        label={CIVIC_TOOLTIPS.SLA.label}
                        explanation={CIVIC_TOOLTIPS.SLA.explanation}
                        align="right"
                      />
                    </span>
                  </th>
                  <th className="py-3.5 px-3.5 text-right whitespace-nowrap">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {loading ? (
                  [1, 2, 3, 4, 5].map((i) => (
                    <tr key={i} className="animate-pulse">
                      <td className="py-3.5 px-3.5"><div className="h-4 w-20 bg-slate-200 rounded mb-1" /><div className="h-3 w-14 bg-slate-100 rounded" /></td>
                      <td className="py-3.5 px-2.5"><div className="h-4 w-32 bg-slate-200 rounded mb-1" /><div className="h-3 w-20 bg-slate-100 rounded" /></td>
                      <td className="py-3.5 px-2.5"><div className="h-4 w-24 bg-slate-200 rounded mb-1" /><div className="h-3 w-16 bg-slate-100 rounded" /></td>
                      <td className="py-3.5 px-2.5"><div className="h-4 w-28 bg-slate-200 rounded mb-1" /><div className="h-3 w-20 bg-slate-100 rounded" /></td>
                      <td className="py-3.5 px-2.5"><div className="h-4 w-16 bg-slate-200 rounded mb-1" /><div className="h-3 w-14 bg-slate-100 rounded" /></td>
                      <td className="py-3.5 px-3.5 text-right"><div className="h-5 w-14 bg-slate-200 rounded-full inline-block" /></td>
                    </tr>
                  ))
                ) : filteredEscalations.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="py-12 text-center text-[#64748B] italic">
                      No statutory filings match the active filter criteria.
                    </td>
                  </tr>
                ) : (
                  filteredEscalations.map((c) => {
                    const sla = getSlaInfo(c.sla_deadline);
                    const linkedRoad = roadById.get(c.road_id);
                    const contractorName = linkedRoad?.contractor_name;
                    const cSlug = linkedRoad?.contractor_slug || (contractorName ? slugify(contractorName) : null);
                    const rowKey = `esc-${c.id || c.tracking_id}`;
                    const expanded = isRowExpanded(rowKey);

                    return (
                      <React.Fragment key={c.id || c.tracking_id}>
                      <tr
                        onClick={() => setSelectedComplaint(c)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedComplaint(c);
                          }
                        }}
                        tabIndex={0}
                        className={`group cursor-pointer hover:bg-slate-50 active:bg-slate-100/80 focus:outline-none focus:bg-[#FDF8EE]/60 transition-colors duration-150 ${
                          expanded ? 'bg-[#FDF8EE]/35' : ''
                        }`}
                      >
                        <td className="py-3.5 px-3.5 align-top whitespace-nowrap">
                          <Link
                            to={casePath(c.tracking_id)}
                            onClick={(e) => e.stopPropagation()}
                            className="font-mono font-bold text-xs text-[#0F2342] hover:text-[#B48A3E] hover:underline transition-colors tabular-nums inline-block"
                          >
                            {c.tracking_id}
                          </Link>
                          <div className="text-[10px] text-[#64748B] font-mono mt-0.5 tabular-nums">
                            {c.created_at ? new Date(c.created_at).toLocaleDateString() : 'Active Record'}
                          </div>
                        </td>

                        <td className="py-3.5 px-2.5 align-top max-w-[205px]">
                          {c.road_id ? (
                            <Link
                              to={roadPath(c.road_id)}
                              onClick={(e) => e.stopPropagation()}
                              className="font-semibold text-xs text-[#0F2342] hover:text-[#B48A3E] hover:underline truncate block transition-colors"
                              title={c.road_name}
                            >
                              {c.road_name || 'Corridor Link'}
                            </Link>
                          ) : (
                            <div className="font-semibold text-xs text-[#0F2342] truncate" title={c.road_name}>
                              {c.road_name || 'Corridor Link'}
                            </div>
                          )}
                          <div className="flex items-center gap-1.5 mt-1 min-w-0">
                            <span
                              className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold shrink-0 whitespace-nowrap ${getRoadBadgeStyle(
                                c.road_type || 'MDR'
                              )}`}
                            >
                              {c.road_type || 'MDR'}
                            </span>
                            {contractorName && cSlug ? (
                              <Link
                                to={contractorPath(contractorName)}
                                onClick={(e) => e.stopPropagation()}
                                className="text-[10px] text-[#64748B] hover:text-[#B48A3E] hover:underline truncate min-w-0"
                                title={contractorName}
                              >
                                {contractorName}
                              </Link>
                            ) : (
                              <span className="text-[10px] text-[#64748B] truncate">
                                {c.region === 'BLR' ? 'Bengaluru (BBMP)' : 'Kothri Kalan (MP)'}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-2.5 align-top">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-xs text-[#0F2342] whitespace-nowrap">
                              {c.damage_type}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold border whitespace-nowrap ${
                                SEVERITY_BADGES[c.severity] || SEVERITY_BADGES.High
                              }`}
                            >
                              {c.severity}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1 mt-1">
                            <DetectionBadges
                              source={c.detection_source}
                              needsHumanReview={c.needs_human_review}
                              isSampleData={c.is_sample_data}
                              showSample
                              compact
                            />
                          </div>
                          <div className="text-[10px] text-[#64748B] font-mono mt-0.5 tabular-nums whitespace-nowrap">
                            {formatAiConfidence(c)}
                          </div>
                        </td>

                        <td className="py-3.5 px-3 align-top min-w-[220px] max-w-[320px]">
                          <div className="font-medium text-xs text-[#1E293B] break-words leading-snug line-clamp-2">
                            {c.routed_authority}
                          </div>
                          <div className="text-[10px] text-[#64748B] break-words leading-snug mt-0.5 line-clamp-2">
                            {c.escalation_path}
                          </div>
                        </td>

                        <td className="py-3.5 px-2.5 align-top whitespace-nowrap">
                          <div className="font-mono text-xs text-[#0F2342] tabular-nums">
                            {c.sla_deadline ? new Date(c.sla_deadline).toLocaleDateString() : 'N/A'}
                          </div>
                          <div className="flex items-center gap-1 mt-0.5 font-mono text-[10px] tabular-nums whitespace-nowrap">
                            <Clock className="w-3 h-3 text-[#B48A3E] shrink-0" />
                            <span
                              className={
                                sla.overdue && isActiveStatus(c.status)
                                  ? 'text-rose-700 font-bold'
                                  : !isActiveStatus(c.status)
                                  ? 'text-[#107548] font-semibold'
                                  : 'text-[#64748B]'
                              }
                            >
                              {!isActiveStatus(c.status) ? 'Closed' : sla.text}
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-3.5 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${
                                STATUS_BADGES[c.status] || STATUS_BADGES.Open
                              }`}
                            >
                              {c.status}
                            </span>
                            {!fullDetailsMode && (
                              <button
                                type="button"
                                onClick={(e) => toggleRowExpanded(rowKey, e)}
                                aria-label={expanded ? 'Collapse filing details' : 'Expand filing details'}
                                title={expanded ? 'Hide inline details' : 'Show all details inline'}
                                className="p-0.5 rounded text-slate-400 hover:text-[#0F2342] hover:bg-slate-100 transition-colors"
                              >
                                {expanded ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-[#B48A3E]" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 rw-nudge" />
                                )}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                      {expanded && (
                        <tr>
                          <td colSpan="6" className="p-0">
                            <EscalationFullDetailPanel complaint={c} linkedRoad={linkedRoad} />
                          </td>
                        </tr>
                      )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </motion.div>
      )}

      {/* ================= TAB 2: ALL ROADS (MASTER CORRIDOR REGISTRY) ================= */}
      {activeTab === 'roads' && (
        <motion.div
          key="ledger-tab-roads"
          variants={stepSwapVariants}
          initial="initial"
          animate="animate"
          className="bg-white rounded-xl border border-[#E2E8F0] overflow-hidden shadow-sm"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF9F6] text-[#64748B] font-bold uppercase tracking-wider text-[10px] border-b border-[#E2E8F0]">
                <tr>
                  <th
                    className="py-3 px-3.5 cursor-pointer select-none hover:text-[#0F2342] min-w-[230px]"
                    onClick={() => toggleRoadSort('name', 'asc')}
                  >
                    Road &amp; Class
                    <SortIndicator active={roadSort.key === 'name'} dir={roadSort.dir} />
                  </th>
                  <th
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#0F2342] min-w-[140px] max-w-[200px]"
                    onClick={() => toggleRoadSort('length', 'desc')}
                  >
                    Division / km
                    <SortIndicator active={roadSort.key === 'length'} dir={roadSort.dir} />
                  </th>
                  <th
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#0F2342] whitespace-nowrap"
                    onClick={() => toggleRoadSort('rhi', 'asc')}
                  >
                    <span className="inline-flex items-center gap-1">
                      <span>RHI</span>
                      <InfoTip
                        label={CIVIC_TOOLTIPS.RHI.label}
                        explanation={CIVIC_TOOLTIPS.RHI.explanation}
                      />
                      <SortIndicator active={roadSort.key === 'rhi'} dir={roadSort.dir} />
                    </span>
                  </th>
                  <th
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#0F2342] whitespace-nowrap"
                    onClick={() => toggleRoadSort('dlp', 'asc')}
                  >
                    <span className="inline-flex items-center gap-1">
                      <span>DLP</span>
                      <InfoTip
                        label={CIVIC_TOOLTIPS.DLP.label}
                        explanation={CIVIC_TOOLTIPS.DLP.explanation}
                      />
                      <SortIndicator active={roadSort.key === 'dlp'} dir={roadSort.dir} />
                    </span>
                  </th>
                  <th
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#0F2342] min-w-[180px]"
                    onClick={() => toggleRoadSort('contractor', 'asc')}
                  >
                    Contractor
                    <SortIndicator active={roadSort.key === 'contractor'} dir={roadSort.dir} />
                  </th>
                  <th
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#0F2342] whitespace-nowrap"
                    onClick={() => toggleRoadSort('budget', 'desc')}
                  >
                    Budget
                    <SortIndicator active={roadSort.key === 'budget'} dir={roadSort.dir} />
                  </th>
                  <th
                    className="py-3 px-2.5 cursor-pointer select-none hover:text-[#0F2342] text-center whitespace-nowrap"
                    onClick={() => toggleRoadSort('complaints', 'desc')}
                  >
                    <span className="inline-flex items-center gap-1">
                      <span>SLA</span>
                      <InfoTip
                        label={CIVIC_TOOLTIPS.SLA.label}
                        explanation={CIVIC_TOOLTIPS.SLA.explanation}
                        align="right"
                      />
                      <SortIndicator active={roadSort.key === 'complaints'} dir={roadSort.dir} />
                    </span>
                  </th>
                  <th className="py-3 px-3.5 text-right whitespace-nowrap">Map</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {loading ? (
                  [1, 2, 3, 4, 5, 6].map((i) => (
                    <tr key={i} className="animate-pulse">
                      <td className="py-3.5 px-5"><div className="h-4 w-44 bg-slate-200 rounded mb-1" /><div className="h-3 w-20 bg-slate-100 rounded" /></td>
                      <td className="py-3.5 px-4"><div className="h-4 w-20 bg-slate-200 rounded" /></td>
                      <td className="py-3.5 px-4"><div className="h-4 w-24 bg-slate-200 rounded" /></td>
                      <td className="py-3.5 px-4"><div className="h-5 w-16 bg-slate-200 rounded" /></td>
                      <td className="py-3.5 px-4"><div className="h-4 w-32 bg-slate-200 rounded" /></td>
                      <td className="py-3.5 px-4"><div className="h-4 w-28 bg-slate-200 rounded" /></td>
                      <td className="py-3.5 px-4 text-center"><div className="h-5 w-8 bg-slate-200 rounded-full inline-block" /></td>
                      <td className="py-3.5 px-5 text-right"><div className="h-5 w-12 bg-slate-200 rounded inline-block" /></td>
                    </tr>
                  ))
                ) : paginatedRoads.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="py-12 text-center text-[#64748B] italic">
                      No road stretches match the active search or filter criteria.
                    </td>
                  </tr>
                ) : (
                  paginatedRoads.map((r) => {
                    const rhi = Number(r.road_health_score) || 0;
                    const tone = getHealthTone(rhi);
                    const dlpStatus = r.dlp_status || 'N/A';
                    const activeCnt = r.active_complaints_count ?? r.open_complaints_count ?? 0;
                    const utilPct = getBudgetUtilizationPct(r.budget_spent, r.budget_sanctioned);
                    const rowKey = `road-${r.id}`;
                    const expanded = isRowExpanded(rowKey);

                    return (
                      <React.Fragment key={r.id}>
                      <tr
                        onClick={() => navigate(roadPath(r.id))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            navigate(roadPath(r.id));
                          }
                        }}
                        tabIndex={0}
                        className={`group cursor-pointer hover:bg-slate-50 active:bg-slate-100/80 focus:outline-none focus:bg-[#FDF8EE]/60 transition-colors duration-150 ${
                          expanded ? 'bg-[#FDF8EE]/35' : ''
                        }`}
                      >
                        {/* Road Name & Class Badge */}
                        <td className="py-3 px-3.5 align-top max-w-[215px]">
                          <div className="flex items-start gap-1.5">
                            <span
                              className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded shrink-0 mt-0.5 whitespace-nowrap ${getRoadBadgeStyle(
                                r.road_type
                              )}`}
                            >
                              {r.road_type}
                            </span>
                            <div className="min-w-0">
                              <div
                                className="font-semibold text-xs text-[#0F2342] group-hover:text-[#B48A3E] truncate transition-colors"
                                title={r.name}
                              >
                                {r.name}
                              </div>
                              <div className="text-[10px] text-[#64748B] font-mono mt-0.5 tabular-nums truncate">
                                {r.osm_way_id || `ID #${r.id}`}
                                {r.road_ref ? ` · ${r.road_ref}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Division & Length (wraps cleanly up to 2 lines, zero hover-only truncation) */}
                        <td className="py-3 px-3 align-top min-w-[140px] max-w-[200px]">
                          <div className="text-xs text-[#1E293B] font-medium leading-snug break-words line-clamp-2">
                            {r.bbmp_division || '—'}
                          </div>
                          <div className="text-[10px] font-mono text-[#64748B] mt-0.5 tabular-nums whitespace-nowrap">
                            {r.length_km ? `${Number(r.length_km).toFixed(2)} km` : '—'}
                          </div>
                        </td>

                        {/* RHI Score */}
                        <td className="py-3 px-2.5 align-top w-[92px]">
                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1">
                            <span className={`font-bold ${tone.text}`}>{rhi.toFixed(1)}</span>
                            <span className="text-[10px] text-[#94A3B8]">/100</span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ease-out ${tone.bar}`}
                              style={{ width: `${Math.min(100, Math.max(0, rhi))}%` }}
                            />
                          </div>
                        </td>

                        {/* DLP Warranty Status */}
                        <td className="py-3 px-2.5 align-top whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border whitespace-nowrap ${
                              DLP_STATUS_BADGES[dlpStatus] || DLP_STATUS_BADGES['N/A']
                            }`}
                          >
                            {dlpStatus === 'Breach' && <ShieldAlert className="w-3 h-3" />}
                            <span>{dlpStatus === 'Breach' ? 'DLP Breach' : dlpStatus}</span>
                          </span>
                          {r.dlp_expiry_date && (
                            <div className="text-[10px] text-[#64748B] font-mono mt-0.5 tabular-nums">
                              {r.dlp_expiry_date}
                            </div>
                          )}
                        </td>

                        {/* Assigned Contractor */}
                        <td className="py-3 px-3 align-top min-w-[160px] max-w-[230px]">
                          <Link
                            to={contractorPath(r.contractor_name)}
                            onClick={(e) => e.stopPropagation()}
                            className="text-xs font-medium text-[#0F2342] hover:text-[#B48A3E] hover:underline leading-snug line-clamp-2 block transition-colors"
                          >
                            {r.contractor_name}
                          </Link>
                        </td>

                        {/* Budget */}
                        <td className="py-3 px-2.5 align-top whitespace-nowrap font-mono tabular-nums">
                          <div className="text-xs font-semibold text-[#0F2342] whitespace-nowrap">
                            {formatLakhs(r.budget_spent)}
                          </div>
                          <div className="text-[10px] text-[#64748B] mt-0.5 whitespace-nowrap">
                            / {formatLakhs(r.budget_sanctioned)} ·{' '}
                            <span className="text-[#B48A3E] font-semibold">{utilPct}%</span>
                          </div>
                        </td>

                        {/* Active Complaints */}
                        <td className="py-3 px-2 align-top text-center whitespace-nowrap">
                          {activeCnt > 0 ? (
                            <span className="inline-flex items-center justify-center min-w-[22px] px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-rose-50 text-rose-700 border border-rose-200 tabular-nums">
                              {activeCnt}
                            </span>
                          ) : (
                            <span className="text-[11px] font-mono text-[#94A3B8] tabular-nums">0</span>
                          )}
                        </td>

                        {/* Map Action + Expand Toggle */}
                        <td className="py-3 px-3 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => handleFocusRoadOnMap(r, e)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E2E8F0] bg-[#FAF9F6] hover:border-[#B48A3E] hover:text-[#B48A3E] text-[#0F2342] text-[10px] font-mono font-bold transition-colors whitespace-nowrap"
                              title="Open GIS Map centered on this corridor"
                            >
                              <span>Map</span>
                              <ExternalLink className="w-3 h-3" />
                            </button>
                            {!fullDetailsMode && (
                              <button
                                type="button"
                                onClick={(e) => toggleRowExpanded(rowKey, e)}
                                aria-label={expanded ? 'Collapse road details' : 'Expand road details'}
                                title={expanded ? 'Hide full road details' : 'Show all road details inline'}
                                className="p-1 rounded text-slate-400 hover:text-[#0F2342] hover:bg-slate-100 transition-colors"
                              >
                                {expanded ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-[#B48A3E]" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 rw-nudge" />
                                )}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                      {expanded && (
                        <tr>
                          <td colSpan="8" className="p-0">
                            <RoadFullDetailPanel road={r} onFocusMap={handleFocusRoadOnMap} />
                          </td>
                        </tr>
                      )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="px-5 py-3.5 bg-[#FAF9F6] border-t border-[#E2E8F0] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3 font-mono text-[#64748B] tabular-nums">
              <span>
                {filteredRoads.length === 0
                  ? 'Showing 0 stretches'
                  : `Showing ${pageStartIdx}–${pageEndIdx} of ${filteredRoads.length} stretches`}
              </span>
              <div className="inline-flex items-center gap-1.5">
                <span className="font-sans text-[11px]">Rows:</span>
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  aria-label="Rows per page"
                  className="bg-white border border-[#CBD5E1] rounded px-2 py-1 text-[11px] font-mono text-[#0F2342] focus:outline-none focus:border-[#0F2342]"
                >
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={0}>All ({filteredRoads.length})</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage <= 1}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#CBD5E1] text-[#0F2342] font-semibold text-xs hover:border-[#B48A3E] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <span className="font-mono text-[11px] text-[#64748B] px-2 tabular-nums whitespace-nowrap">
                Page {safePage} of {totalRoadPages}
              </span>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalRoadPages, p + 1))}
                disabled={safePage >= totalRoadPages}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#CBD5E1] text-[#0F2342] font-semibold text-xs hover:border-[#B48A3E] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </motion.div>
      )}

      {/* ================= TAB 3: CONTRACTORS (ACCOUNTABILITY SCORECARD) ================= */}
      {activeTab === 'contractors' && (
        <motion.div
          key="ledger-tab-contractors"
          variants={stepSwapVariants}
          initial="initial"
          animate="animate"
          className="bg-white rounded-xl border border-[#E2E8F0] overflow-hidden shadow-sm"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF9F6] text-[#64748B] font-bold uppercase tracking-wider text-[10px] border-b border-[#E2E8F0]">
                <tr>
                  <th
                    className="py-3 px-3.5 cursor-pointer select-none hover:text-[#0F2342] min-w-[220px]"
                    onClick={() => toggleContractorSort('name', 'asc')}
                  >
                    Contractor &amp; Divisions
                    <SortIndicator active={contractorSort.key === 'name'} dir={contractorSort.dir} />
                  </th>
                  <th
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#0F2342] whitespace-nowrap"
                    onClick={() => toggleContractorSort('stretches', 'desc')}
                  >
                    Stretches
                    <SortIndicator active={contractorSort.key === 'stretches'} dir={contractorSort.dir} />
                  </th>
                  <th
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#0F2342] whitespace-nowrap"
                    onClick={() => toggleContractorSort('rhi', 'asc')}
                  >
                    <span className="inline-flex items-center gap-1">
                      <span>Avg RHI</span>
                      <InfoTip
                        label={CIVIC_TOOLTIPS.RHI.label}
                        explanation={CIVIC_TOOLTIPS.RHI.explanation}
                      />
                      <SortIndicator active={contractorSort.key === 'rhi'} dir={contractorSort.dir} />
                    </span>
                  </th>
                  <th
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#0F2342] whitespace-nowrap"
                    onClick={() => toggleContractorSort('budget', 'desc')}
                  >
                    Contract Value
                    <SortIndicator active={contractorSort.key === 'budget'} dir={contractorSort.dir} />
                  </th>
                  <th
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#0F2342] whitespace-nowrap"
                    onClick={() => toggleContractorSort('overdue', 'desc')}
                  >
                    <span className="inline-flex items-center gap-1">
                      <span>SLAs</span>
                      <InfoTip
                        label={CIVIC_TOOLTIPS.SLA.label}
                        explanation={CIVIC_TOOLTIPS.SLA.explanation}
                      />
                      <SortIndicator active={contractorSort.key === 'overdue'} dir={contractorSort.dir} />
                    </span>
                  </th>
                  <th
                    className="py-3 px-2.5 cursor-pointer select-none hover:text-[#0F2342] text-center whitespace-nowrap"
                    onClick={() => toggleContractorSort('breaches', 'desc')}
                  >
                    <span className="inline-flex items-center gap-1">
                      <span>DLP</span>
                      <InfoTip
                        label={CIVIC_TOOLTIPS.DLP.label}
                        explanation={CIVIC_TOOLTIPS.DLP.explanation}
                        align="right"
                      />
                      <SortIndicator active={contractorSort.key === 'breaches'} dir={contractorSort.dir} />
                    </span>
                  </th>
                  <th
                    className="py-3 px-3.5 cursor-pointer select-none hover:text-[#0F2342] text-right whitespace-nowrap"
                    onClick={() => toggleContractorSort('score', 'asc')}
                  >
                    Grade
                    <SortIndicator active={contractorSort.key === 'score'} dir={contractorSort.dir} />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {loading ? (
                  [1, 2, 3, 4, 5].map((i) => (
                    <tr key={i} className="animate-pulse">
                      <td className="py-4 px-5"><div className="h-4 w-48 bg-slate-200 rounded mb-1" /><div className="h-3 w-32 bg-slate-100 rounded" /></td>
                      <td className="py-4 px-4"><div className="h-4 w-16 bg-slate-200 rounded" /></td>
                      <td className="py-4 px-4"><div className="h-4 w-28 bg-slate-200 rounded" /></td>
                      <td className="py-4 px-4"><div className="h-4 w-32 bg-slate-200 rounded" /></td>
                      <td className="py-4 px-4"><div className="h-4 w-20 bg-slate-200 rounded" /></td>
                      <td className="py-4 px-4 text-center"><div className="h-5 w-10 bg-slate-200 rounded inline-block" /></td>
                      <td className="py-4 px-5 text-right"><div className="h-6 w-20 bg-slate-200 rounded-full inline-block" /></td>
                    </tr>
                  ))
                ) : filteredContractors.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="py-12 text-center text-[#64748B] italic">
                      No contractors match the active search or filter criteria.
                    </td>
                  </tr>
                ) : (
                  filteredContractors.map((c) => {
                    const tone = getHealthTone(c.avg_rhi || 0);
                    const divPreview =
                      c.divisions && c.divisions.length > 0
                        ? c.divisions.slice(0, 3).join(', ') +
                          (c.divisions.length > 3 ? ` +${c.divisions.length - 3}` : '')
                        : '—';
                    const rowKey = `con-${c.slug}`;
                    const expanded = isRowExpanded(rowKey);
                    const assignedRoads = roadsByContractorSlug.get(c.slug.toLowerCase()) || [];
                    const openList = openComplaintsByContractorSlug.get(c.slug.toLowerCase()) || [];

                    return (
                      <React.Fragment key={c.slug}>
                      <tr
                        onClick={() => navigate(`/contractors/${encodeURIComponent(c.slug)}`)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            navigate(`/contractors/${encodeURIComponent(c.slug)}`);
                          }
                        }}
                        tabIndex={0}
                        className={`group cursor-pointer hover:bg-slate-50 active:bg-slate-100/80 focus:outline-none focus:bg-[#FDF8EE]/60 transition-colors duration-150 ${
                          expanded ? 'bg-[#FDF8EE]/35' : ''
                        }`}
                      >
                        {/* Contractor Name + Divisions (wraps cleanly up to 2 lines) */}
                        <td className="py-3.5 px-3.5 align-top min-w-[220px] max-w-[300px]">
                          <div className="font-semibold text-xs text-[#0F2342] group-hover:text-[#B48A3E] leading-snug line-clamp-2 transition-colors">
                            {c.name}
                          </div>
                          <div className="text-[10px] text-[#64748B] mt-0.5 leading-snug line-clamp-2 break-words">
                            {divPreview}
                          </div>
                        </td>

                        {/* Stretches & Total km */}
                        <td className="py-3.5 px-2.5 align-top whitespace-nowrap font-mono tabular-nums">
                          <div className="text-xs font-bold text-[#0F2342]">
                            {c.stretch_count} {c.stretch_count === 1 ? 'stretch' : 'stretches'}
                          </div>
                          <div className="text-[10px] text-[#64748B] mt-0.5">
                            {Number(c.total_km || 0).toFixed(2)} km
                          </div>
                        </td>

                        {/* Portfolio Avg RHI */}
                        <td className="py-3.5 px-2.5 align-top w-[112px]">
                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1">
                            <span className={`font-bold ${tone.text}`}>
                              {Number(c.avg_rhi || 0).toFixed(1)}
                            </span>
                            <span className="text-[10px] text-[#94A3B8]">/100</span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ease-out ${tone.bar}`}
                              style={{ width: `${Math.min(100, Math.max(0, c.avg_rhi || 0))}%` }}
                            />
                          </div>
                          {c.min_rhi < 50 && (
                            <div
                              className="inline-flex items-center gap-1 mt-1 text-[10px] font-mono font-bold text-rose-700 whitespace-nowrap"
                              title={c.worst_road?.name}
                            >
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span>Min {Number(c.min_rhi).toFixed(1)}</span>
                            </div>
                          )}
                        </td>

                        {/* Total Contract Value */}
                        <td className="py-3.5 px-2.5 align-top whitespace-nowrap font-mono tabular-nums">
                          <div className="text-xs font-semibold text-[#0F2342] whitespace-nowrap">
                            {formatCrores(c.total_spent_cr)}
                          </div>
                          <div className="text-[10px] text-[#64748B] mt-0.5 whitespace-nowrap">
                            / {formatCrores(c.total_sanctioned_cr)} ·{' '}
                            <span className="text-[#B48A3E] font-semibold">{c.utilization_pct}%</span>
                          </div>
                        </td>

                        {/* Open & Overdue SLAs */}
                        <td className="py-3.5 px-2.5 align-top whitespace-nowrap font-mono tabular-nums">
                          <div className="text-xs font-bold text-[#0F2342]">
                            {c.open_complaints}{' '}
                            <span className="font-normal text-[#64748B] font-sans">open</span>
                          </div>
                          <div className="flex items-center gap-1 mt-0.5">
                            <span
                              className={`text-[10px] font-bold ${
                                c.overdue_complaints > 0 ? 'text-rose-700' : 'text-[#94A3B8]'
                              }`}
                            >
                              {c.overdue_complaints} overdue
                            </span>
                            {c.critical_complaints > 0 && (
                              <span className="px-1 py-0.2 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[9px] font-bold whitespace-nowrap">
                                {c.critical_complaints}c
                              </span>
                            )}
                          </div>
                        </td>

                        {/* DLP Breaches */}
                        <td className="py-3.5 px-2 align-top text-center whitespace-nowrap">
                          {c.dlp_breach_count > 0 ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap tabular-nums">
                              <ShieldAlert className="w-3 h-3" />
                              {c.dlp_breach_count}
                            </span>
                          ) : (
                            <div className="font-mono tabular-nums">
                              <span className="text-xs text-[#94A3B8]">0</span>
                              {c.dlp_active_count > 0 && (
                                <div className="text-[10px] text-[#107548]">
                                  {c.dlp_active_count} act.
                                </div>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Accountability Grade + Expand Toggle */}
                        <td className="py-3.5 px-3.5 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-bold border whitespace-nowrap tabular-nums ${
                                GRADE_BADGES[c.grade] || GRADE_BADGES.B
                              }`}
                            >
                              <span>{c.grade}</span>
                              <span className="opacity-75">·</span>
                              <span>{Number(c.accountability_score || 0).toFixed(1)}</span>
                            </span>
                            {!fullDetailsMode && (
                              <button
                                type="button"
                                onClick={(e) => toggleRowExpanded(rowKey, e)}
                                aria-label={expanded ? 'Collapse contractor details' : 'Expand contractor details'}
                                title={expanded ? 'Hide full contractor details' : 'Show all contractor details inline'}
                                className="p-0.5 rounded text-slate-400 hover:text-[#0F2342] hover:bg-slate-100 transition-colors"
                              >
                                {expanded ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-[#B48A3E]" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 rw-nudge" />
                                )}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                      {expanded && (
                        <tr>
                          <td colSpan="7" className="p-0">
                            <ContractorFullDetailPanel
                              contractor={c}
                              assignedRoads={assignedRoads}
                              openComplaints={openList}
                              onFocusMap={handleFocusRoadOnMap}
                            />
                          </td>
                        </tr>
                      )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </motion.div>
      )}

      {/* Clean Centered Evidence & Audit Modal */}
      <EvidenceModal
        complaint={selectedComplaint}
        onClose={() => setSelectedComplaint(null)}
        onStatusUpdated={refreshData}
      />
    </div>
  );
}
