import React from 'react';
import { NavLink } from 'react-router-dom';
import { cn } from '../../lib/utils';

export interface PickupOpsTabsProps {
  pickupCount: number;
  aiInboxCount: number;
}

/**
 * Tab navigasi sekunder di bawah header untuk berpindah antara Antrean Pick-Up
 * dan AI Intent & Chat WA sesuai layout Admin & Kasir Inbox di Figma.
 */
export function PickupOpsTabs({ pickupCount, aiInboxCount }: PickupOpsTabsProps): JSX.Element {
  return (
    <div className="no-print bg-white border-b border-slate-200 -mx-4 px-4 lg:-mx-8 lg:px-8 -mt-4 lg:-mt-7 mb-5 flex items-center gap-1 overflow-x-auto">
      <NavLink
        to="/antrean-pickup"
        className={({ isActive }) =>
          cn(
            'h-11 px-3.5 inline-flex items-center gap-2 text-sm border-b-2 transition-colors whitespace-nowrap',
            isActive
              ? 'border-brand-600 text-brand-600 font-semibold'
              : 'border-transparent text-slate-600 font-medium hover:text-slate-900'
          )
        }
      >
        {({ isActive }) => (
          <>
            <span>Antrean Pick-Up</span>
            <span
              className={cn(
                'inline-flex items-center justify-center px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums',
                isActive ? 'bg-brand-100 text-brand-800' : 'bg-slate-100 text-slate-700'
              )}
            >
              {pickupCount}
            </span>
          </>
        )}
      </NavLink>

      <NavLink
        to="/ai-intent"
        className={({ isActive }) =>
          cn(
            'h-11 px-3.5 inline-flex items-center gap-2 text-sm border-b-2 transition-colors whitespace-nowrap',
            isActive
              ? 'border-brand-600 text-brand-600 font-semibold'
              : 'border-transparent text-slate-600 font-medium hover:text-slate-900'
          )
        }
      >
        {({ isActive }) => (
          <>
            <span>AI Intent &amp; Chat WA</span>
            <span
              className={cn(
                'inline-flex items-center justify-center px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums',
                isActive ? 'bg-brand-100 text-brand-800' : 'bg-slate-100 text-slate-700'
              )}
            >
              {aiInboxCount}
            </span>
          </>
        )}
      </NavLink>
    </div>
  );
}

export default PickupOpsTabs;
