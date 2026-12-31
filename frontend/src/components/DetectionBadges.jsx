import React from 'react';
import { AlertTriangle, Cpu, UserCheck, Edit3 } from 'lucide-react';
import { DETECTION_SOURCE_BADGES } from '../utils/navigation';

/**
 * Reusable Civic Audit badges showing detection provenance (`AI-Detected`,
 * `AI-Assisted (User Edited)`, `User-Reported`), `Needs Review` flag for
 * low-confidence (< 45%) detections, and optional `Sample` seed indicator.
 */
export default function DetectionBadges({
  source,
  needsHumanReview = false,
  isSampleData = false,
  showSample = false,
  compact = false,
}) {
  const effectiveSource = source || 'AI-Detected';
  const badgeClass =
    DETECTION_SOURCE_BADGES[effectiveSource] || DETECTION_SOURCE_BADGES['AI-Detected'];

  const sizeClass = compact
    ? 'text-[9px] px-1.5 py-0.5 gap-1'
    : 'text-[10px] px-2 py-0.5 gap-1';

  const Icon =
    effectiveSource === 'User-Reported'
      ? UserCheck
      : effectiveSource === 'AI-Assisted (User Edited)'
      ? Edit3
      : Cpu;

  return (
    <>
      <span
        className={`inline-flex items-center font-mono font-semibold rounded border whitespace-nowrap ${sizeClass} ${badgeClass}`}
        title={`Detection Source: ${effectiveSource}`}
      >
        <Icon className="w-2.5 h-2.5 shrink-0" />
        <span>{compact && effectiveSource === 'AI-Assisted (User Edited)' ? 'AI-Assisted' : effectiveSource}</span>
      </span>
      {needsHumanReview && (
        <span
          className={`inline-flex items-center font-mono font-bold rounded border whitespace-nowrap bg-amber-50 text-amber-800 border-amber-300 ${sizeClass}`}
          title="Low-confidence AI detection (< 45%) flagged for human review; severity capped"
        >
          <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
          <span>Needs Review</span>
        </span>
      )}
      {showSample && isSampleData && (
        <span
          className={`inline-flex items-center font-mono font-medium rounded border whitespace-nowrap bg-[#FAF9F6] text-[#64748B] border-[#CBD5E1] ${sizeClass}`}
          title="Synthetic demonstration record from sample seed data"
        >
          Sample
        </span>
      )}
    </>
  );
}
