import React from 'react';
import { Link } from 'react-router-dom';

/**
 * Subtle civic audit breadcrumb trail rendered at the top of sub-pages.
 * items: Array<{ label: string, to?: string }>
 */
export default function Breadcrumbs({ items = [], className = '' }) {
  if (!items.length) return null;

  return (
    <nav aria-label="Breadcrumb" className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono text-[#64748B] ${className}`}>
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <React.Fragment key={`${item.label}-${idx}`}>
            {idx > 0 && <span className="text-[#CBD5E1] select-none">/</span>}
            {isLast || !item.to ? (
              <span className={isLast ? 'text-[#0F2342] font-semibold truncate max-w-[260px]' : 'truncate max-w-[200px]'} title={item.label}>
                {item.label}
              </span>
            ) : (
              <Link
                to={item.to}
                className="hover:text-[#B48A3E] hover:underline transition-colors truncate max-w-[200px]"
                title={item.label}
              >
                {item.label}
              </Link>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
}
