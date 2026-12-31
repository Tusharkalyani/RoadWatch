import React, { useState, useRef, useEffect, useId } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { HelpCircle } from 'lucide-react';
import { popoverVariants } from '../utils/motion';

/**
 * Reusable tap-and-hover accessible explainer for civic audit acronyms (RHI, DLP, SLA).
 * Works on desktop hover, keyboard focus, and mobile tap/click with outside-click & Escape close.
 */
export default function InfoTip({
  label,
  explanation,
  align = 'center',
  className = '',
  iconClassName = '',
}) {
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const containerRef = useRef(null);
  const tipId = useId();
  const isOpen = pinned || hovered;

  useEffect(() => {
    if (!pinned) return undefined;
    const onOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setPinned(false);
        setHovered(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setPinned(false);
        setHovered(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [pinned]);

  const positionClass =
    align === 'right'
      ? 'right-0'
      : align === 'left'
      ? 'left-0'
      : 'left-1/2 -translate-x-1/2';

  return (
    <span
      ref={containerRef}
      className={`relative inline-flex items-center align-middle ${className}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        type="button"
        aria-label={`Explain ${label}`}
        aria-expanded={isOpen}
        aria-describedby={isOpen ? tipId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setPinned((prev) => !prev);
        }}
        onFocus={() => setHovered(true)}
        onBlur={() => {
          if (!pinned) setHovered(false);
        }}
        className={`inline-flex items-center justify-center rounded-full text-[#94A3B8] hover:text-[#B48A3E] focus:text-[#B48A3E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B48A3E]/50 transition-colors cursor-pointer ${iconClassName}`}
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.span
            key={tipId}
            id={tipId}
            role="tooltip"
            variants={popoverVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className={`absolute top-full mt-2 z-50 w-64 max-w-[82vw] rounded-lg bg-white border border-[#CBD5E1] shadow-lg p-3 text-left font-sans normal-case tracking-normal font-normal text-[#1E293B] origin-top ${positionClass}`}
          >
            <span className="block text-[10px] font-mono font-bold uppercase tracking-wider text-[#B48A3E] mb-1">
              {label}
            </span>
            <span className="block text-[11px] leading-relaxed text-[#475569]">
              {explanation}
            </span>
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}
