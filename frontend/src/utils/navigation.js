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
  'In Progress': 'bg-sky-50 text-sky-800 border-sky-200',
  Resolved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};
