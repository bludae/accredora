import React from 'react';
import { cn } from '@/lib/utils';

/** ACCREDORA mark: a report page with a folded corner and a verified tick. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('h-8 w-8', className)} aria-hidden>
      <rect width="32" height="32" rx="9" fill="#6257d9" />
      <path d="M10 7.5h8.5l4.5 4.5v12.5a1.5 1.5 0 0 1-1.5 1.5h-11.5A1.5 1.5 0 0 1 8.5 24.5v-15.5A1.5 1.5 0 0 1 10 7.5z" fill="#fff" />
      <path d="M18.5 7.5V11a1 1 0 0 0 1 1H23" fill="#c9c4f3" />
      <path d="M12 15.5h7M12 18.5h4.5" stroke="#c9c4f3" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="21.5" cy="22" r="4.5" fill="#16826f" stroke="#fff" strokeWidth="1.5" />
      <path d="M19.6 22.1l1.3 1.3 2.4-2.6" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ compact = false, inverted = false }: { compact?: boolean; inverted?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="leading-none">
        <span className={cn('block font-display text-[17px] font-bold tracking-tight', inverted ? 'text-white' : 'text-slate-900')}>
          ACCREDORA
        </span>
        {!compact && (
          <span className={cn('mt-1 block text-[11px] font-medium', inverted ? 'text-slate-400' : 'text-slate-500')}>
            NAAC report desk
          </span>
        )}
      </span>
    </span>
  );
}
