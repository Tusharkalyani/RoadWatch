import React from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, AlertTriangle, Info, X, ArrowRight } from 'lucide-react';
import { useRoadWatch } from '../context/RoadWatchContext';
import { toastVariants } from '../utils/motion';

const TONE_STYLES = {
  success: {
    border: 'border-l-[#107548] border-[#E2E8F0]',
    iconWrap: 'bg-emerald-50 text-[#107548] border-emerald-200',
    Icon: CheckCircle2,
  },
  error: {
    border: 'border-l-[#B91C1C] border-rose-200',
    iconWrap: 'bg-rose-50 text-[#B91C1C] border-rose-200',
    Icon: AlertTriangle,
  },
  info: {
    border: 'border-l-[#0F2342] border-[#E2E8F0]',
    iconWrap: 'bg-[#FDF8EE] text-[#B48A3E] border-[#B48A3E]/30',
    Icon: Info,
  },
};

export default function ActionToast() {
  const { toasts, dismissToast } = useRoadWatch();

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-[min(400px,calc(100vw-2rem))] pointer-events-none print-hide"
    >
      <AnimatePresence initial={false}>
        {(toasts || []).map((toast) => {
          const style = TONE_STYLES[toast.tone] || TONE_STYLES.info;
          const { Icon } = style;
          return (
            <motion.div
              key={toast.id}
              layout
              variants={toastVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              role="status"
              className={`pointer-events-auto bg-white border border-l-4 rounded-lg shadow-[0_12px_30px_-8px_rgba(15,35,66,0.22)] px-3.5 py-2.5 flex items-start gap-2.5 ${style.border}`}
            >
              <div
                className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${style.iconWrap}`}
              >
                <Icon className="w-3.5 h-3.5" />
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-xs font-medium text-[#0F2342] leading-snug">
                  {toast.message}
                </div>
                {toast.detail && (
                  <div className="text-[11px] font-mono text-[#64748B] leading-tight">
                    {toast.detail}
                  </div>
                )}
                {toast.actionLabel && toast.actionTo && (
                  <Link
                    to={toast.actionTo}
                    onClick={() => dismissToast(toast.id)}
                    className="group inline-flex items-center gap-1 text-[11px] font-semibold text-[#B48A3E] hover:text-[#0F2342] hover:underline"
                  >
                    <span>{toast.actionLabel}</span>
                    <ArrowRight className="w-3 h-3 rw-nudge" />
                  </Link>
                )}
              </div>

              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="p-0.5 rounded text-[#94A3B8] hover:text-[#0F2342] hover:bg-slate-100 transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
