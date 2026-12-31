/**
 * Pure client-side helpers for stable URL slugs, formatting, and SLA labels.
 * Reused across PortalHomePage, deep-link profile pages, and navigation links.
 */

export function slugify(text) {
  if (!text) return 'unknown';
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'unknown';
}

export function roadPath(roadOrId) {
  const id = typeof roadOrId === 'object' && roadOrId !== null ? roadOrId.id : roadOrId;
  return `/roads/${encodeURIComponent(String(id))}`;
}

export function contractorPath(contractorName) {
  return `/contractors/${encodeURIComponent(slugify(contractorName))}`;
}

export function casePath(trackingId) {
  return `/cases/${encodeURIComponent(String(trackingId || ''))}`;
}

export const DEMO_ROLES = [
  'Public / Citizen',
  'Field Engineer',
  'Contractor',
  'Executive Auditor',
];

export const CIVIC_TOOLTIPS = {
  RHI: {
    label: 'RHI — Road Health Index',
    explanation:
      'Road Health Index (0–100): composite condition score updated automatically when defects are filed or repaired.',
  },
  DLP: {
    label: 'DLP — Defect Liability Period',
    explanation:
      'Defect Liability Period: statutory warranty window during which the contractor must fix defects at zero public cost.',
  },
  SLA: {
    label: 'SLA — Service Level Agreement',
    explanation:
      'Service Level Agreement: statutory 48-hour escalation deadline for critical defects (7d High, 15d Medium, 30d Low).',
  },
};

export function formatLakhs(val) {
  const num = Number(val) || 0;
  if (num >= 100) {
    const crores = num / 100;
    return `₹${crores.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} Cr`;
  }
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} L`;
}

export function formatDurationHours(totalHours) {
  const abs = Math.max(0, Math.round(Math.abs(Number(totalHours) || 0)));
  const days = Math.floor(abs / 24);
  const hours = abs % 24;
  if (days === 0) return `${hours}h`;
  return `${days}d ${hours}h`;
}

export function getBudgetUtilizationPct(spentLakhs, sanctionedLakhs) {
  const spent = Number(spentLakhs) || 0;
  const sanctioned = Number(sanctionedLakhs) || 0;
  if (sanctioned <= 0) return 0;
  return Number(((spent / sanctioned) * 100).toFixed(1));
}

export function getSlaInfo(deadlineStr) {
  if (!deadlineStr) {
    return { text: 'N/A', shortDuration: 'N/A', rawHours: null, diffHours: null, overdue: false };
  }
  const deadline = new Date(deadlineStr);
  const now = new Date();
  const diffHours = Math.round((deadline - now) / (1000 * 60 * 60));
  if (Number.isNaN(diffHours)) {
    return { text: 'N/A', shortDuration: 'N/A', rawHours: null, diffHours: null, overdue: false };
  }
  const absHours = Math.abs(diffHours);
  const shortDuration = formatDurationHours(absHours);
  if (diffHours < 0) {
    return {
      text: `${shortDuration} overdue`,
      shortDuration,
      rawHours: absHours,
      diffHours,
      overdue: true,
    };
  }
  if (diffHours < 48) {
    return {
      text: `${absHours}h remaining`,
      shortDuration: `${absHours}h`,
      rawHours: absHours,
      diffHours,
      overdue: false,
    };
  }
  return {
    text: `${shortDuration} remaining`,
    shortDuration,
    rawHours: absHours,
    diffHours,
    overdue: false,
  };
}

export function getHealthBand(score) {
  const val = Number(score) || 0;
  if (val >= 75) return 'healthy';
  if (val >= 50) return 'moderate';
  return 'critical';
}

export function getRoadBadgeStyle(roadType) {
  if (roadType === 'NH') return 'bg-[#0F2342] text-white';
  if (roadType === 'SH') return 'bg-slate-100 text-[#0F2342] border border-[#CBD5E1]';
  return 'bg-[#FDF8EE] text-[#B48A3E] border border-[#B48A3E]/30';
}

export function getHealthTone(score) {
  if (score >= 70) {
    return {
      label: 'Optimal Condition',
      shortLabel: 'Optimal',
      bar: 'bg-[#107548]',
      text: 'text-[#107548]',
      badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  if (score >= 40) {
    return {
      label: 'Moderate Wear',
      shortLabel: 'Moderate',
      bar: 'bg-[#C27803]',
      text: 'text-[#C27803]',
      badge: 'bg-amber-50 text-amber-700 border-amber-200',
    };
  }
  return {
    label: 'Severe Distress',
    shortLabel: 'Critical Deficit',
    bar: 'bg-[#B91C1C]',
    text: 'text-[#B91C1C]',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
  };
}

export const SEVERITY_BADGES = {
  Critical: 'bg-rose-50 text-rose-700 border-rose-200',
  High: 'bg-orange-50 text-orange-700 border-orange-200',
  Medium: 'bg-amber-50 text-amber-700 border-amber-200',
  Low: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

export const STATUS_BADGES = {
  Open: 'bg-amber-50 text-amber-800 border-amber-200',
  Acknowledged: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  'In Progress': 'bg-sky-50 text-sky-800 border-sky-200',
  'Pending Verification': 'bg-[#FDF8EE] text-[#B48A3E] border-[#B48A3E]/40',
  Resolved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Reopened: 'bg-rose-50 text-rose-800 border-rose-200',
};

export const COMPLAINT_STATUS_OPTIONS = [
  'Open',
  'Acknowledged',
  'In Progress',
  'Pending Verification',
  'Resolved',
  'Reopened',
];

export const RESOLVED_STATUSES = ['Resolved', 'Repaired', 'Closed'];

export function isResolvedStatus(status) {
  return RESOLVED_STATUSES.includes(String(status || '').trim());
}

export function isActiveStatus(status) {
  return !isResolvedStatus(status);
}

export const SEVERITY_PENALTIES = {
  Critical: 12,
  High: 7,
  Medium: 3,
  Low: 1,
};

export const MAX_DEFECT_PENALTY = 60;

export function computeActiveDeduction(complaintsList = []) {
  let total = 0;
  for (const c of complaintsList) {
    if (!isActiveStatus(c?.status)) continue;
    total += SEVERITY_PENALTIES[c?.severity] ?? 3;
  }
  return Math.min(MAX_DEFECT_PENALTY, Number(total.toFixed(1)));
}

export function parseDlpDate(value) {
  if (!value) return null;
  const text = String(value).trim();
  if (!text) return null;
  let m = text.match(/^(\d{2})[./-](\d{2})[./-](\d{4})$/);
  if (m) {
    const dt = new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  m = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function computeOptimisticDlpStatus(dlpExpiryDate, activeCount) {
  const expiry = parseDlpDate(dlpExpiryDate);
  if (!expiry) return 'N/A';
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (expiry.getTime() >= todayUtc) {
    return activeCount > 0 ? 'Breach' : 'Active';
  }
  return 'Expired';
}

export const GRADE_BADGES = {
  A: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  B: 'bg-slate-100 text-[#0F2342] border-slate-300',
  C: 'bg-amber-50 text-amber-800 border-amber-200',
  D: 'bg-rose-50 text-rose-800 border-rose-200',
};

export const DLP_STATUS_BADGES = {
  Active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Breach: 'bg-rose-50 text-rose-800 border-rose-200',
  Expired: 'bg-slate-100 text-[#64748B] border-[#CBD5E1]',
  'N/A': 'bg-slate-50 text-[#94A3B8] border-[#E2E8F0]',
};

export const DETECTION_SOURCE_BADGES = {
  'AI-Detected': 'bg-[#0F2342]/10 text-[#0F2342] border-[#0F2342]/20',
  'AI-Assisted (User Edited)': 'bg-sky-50 text-sky-800 border-sky-200',
  'User-Reported': 'bg-slate-100 text-slate-700 border-slate-300',
};

export const TRAINED_AI_CANONICAL_CLASSES = ['Pothole', 'Crack', 'Missing Signage'];
export const USER_REPORTABLE_CLASSES = [
  'Pothole',
  'Crack',
  'Missing Signage',
  'Road Cave-in',
  'Waterlogging',
];

export const CONTRACTOR_GRADE_FORMULA = {
  equation:
    'Score = clamp(0–100, Avg RHI − min(30, Overdue SLAs × 6) − min(36, DLP Breaches × 12) − min(15, Critical Defects × 3))',
  thresholds: [
    { grade: 'A', range: '≥ 80', note: 'Strong compliance' },
    { grade: 'B', range: '65–79', note: 'Acceptable baseline' },
    { grade: 'C', range: '50–64', note: 'Watchlist / At risk' },
    { grade: 'D', range: '< 50', note: 'Escalation priority' },
  ],
};

export function isDemoContact(value) {
  if (!value) return false;
  const s = String(value).toLowerCase();
  return s.includes('demo') || s.includes('example') || s.includes('0000-000') || s.includes('00000');
}

export function formatAiConfidence(complaint) {
  if (!complaint) return 'N/A';
  if (complaint.detection_source === 'User-Reported' || complaint.ai_confidence === null) {
    return 'N/A (User-Reported)';
  }
  const val = complaint.ai_confidence ?? complaint.confidence;
  if (val === null || val === undefined || Number(val) <= 0) return 'N/A';
  return `${(Number(val) * 100).toFixed(1)}%`;
}

export function formatCrores(val) {
  const num = Number(val) || 0;
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} Cr`;
}

export function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsv(filename, headers, rows) {
  const lines = [
    headers.map(csvEscape).join(','),
    ...rows.map((row) => row.map(csvEscape).join(',')),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
