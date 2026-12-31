import React, { useState, useRef, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { HelpCircle, X } from 'lucide-react';
import { CONTRACTOR_GRADE_FORMULA, GRADE_BADGES } from '../utils/navigation';
import { popoverVariants } from '../utils/motion';

/**
 * Interactive `?` / "How Grade is Calculated" Civic Audit popover matching
 * backend/contractors.py::compute_accountability_score & score_to_grade verbatim.
 */
export default function GradeFormulaPopover({ align = 'left' }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white hover:bg-[#FDF8EE] border border-[#CBD5E1] hover:border-[#B48A3E] text-[#0F2342] text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
      >
        <HelpCircle className="w-3.5 h-3.5 text-[#B48A3E]" />
        <span>How Grade is Calculated</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            key="grade-formula-popover"
            role="dialog"
            aria-label="Contractor accountability grade formula"
            variants={popoverVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className={`absolute z-40 mt-2 w-[320px] sm:w-[390px] max-w-[calc(100vw-2rem)] bg-white rounded-xl border border-[#CBD5E1] shadow-xl p-4 space-y-3 text-left origin-top ${
              align === 'right' ? 'left-0 sm:left-auto sm:right-0' : 'left-0'
            }`}
          >
            <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#B48A3E] block">
                  Scoring Methodology
                </span>
                <h3 className="text-sm font-serif font-bold text-[#0F2342]">
                  Accountability Score &amp; Grade
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close formula info"
                className="p-1 rounded text-[#64748B] hover:text-[#0F2342] hover:bg-slate-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-2.5 rounded-lg bg-[#FAF9F6] border border-[#E2E8F0] font-mono text-[11px] text-[#0F2342] leading-relaxed break-words">
              {CONTRACTOR_GRADE_FORMULA.equation}
            </div>

            <div className="space-y-1 text-[11px] text-[#64748B]">
              <div className="flex justify-between gap-2">
                <span>Overdue SLA Complaint</span>
                <span className="font-mono text-[#0F2342] tabular-nums">−6 pts each (cap 30)</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Active DLP Warranty Breach</span>
                <span className="font-mono text-[#0F2342] tabular-nums">−12 pts each (cap 36)</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Unresolved Critical Defect</span>
                <span className="font-mono text-[#0F2342] tabular-nums">−3 pts each (cap 15)</span>
              </div>
            </div>

            <div className="pt-2 border-t border-[#E2E8F0] grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {CONTRACTOR_GRADE_FORMULA.thresholds.map((t) => (
                <div
                  key={t.grade}
                  className={`rounded-md border px-2 py-1.5 text-center ${GRADE_BADGES[t.grade]}`}
                >
                  <div className="font-mono text-xs font-bold tabular-nums">
                    {t.grade}: {t.range}
                  </div>
                  <div className="text-[9px] leading-tight mt-0.5 opacity-85">{t.note}</div>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
