import React from 'react';
import { NavLink } from 'react-router-dom';
import { motion } from 'motion/react';
import { cn } from '../../lib/utils';

export interface PickupOpsTabsProps {
  pickupCount: number;
  aiInboxCount: number;
}

const TABS = [
  { to: '/antrean-pickup', label: 'Antrean Pick-Up', countKey: 'pickupCount' },
  { to: '/ai-intent', label: 'AI Intent & Chat WA', countKey: 'aiInboxCount' },
] as const;

/**
 * Tab sekunder antara Antrean Pick-Up dan AI Intent & Chat WA. Garis penanda berpindah
 * antar-halaman lewat layoutId yang hanya dipakai pasangan tab ini.
 */
export function PickupOpsTabs(props: PickupOpsTabsProps): JSX.Element {
  return (
    <nav aria-label="Antrean masuk" className="no-print -mx-4 mb-6 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:px-0 [&::-webkit-scrollbar]:hidden">
      <ul className="flex gap-6 border-b border-ink/[0.08]">
        {TABS.map((tab) => (
          <li key={tab.to}>
            <NavLink
              to={tab.to}
              className={({ isActive }) =>
                cn(
                  'relative inline-flex h-11 items-center gap-2 whitespace-nowrap text-ui transition-colors duration-150 ease-out',
                  isActive ? 'font-bold text-ink' : 'font-semibold text-ink-3 hover:text-ink-2'
                )
              }
            >
              {({ isActive }) => (
                <>
                  {tab.label}
                  <span className="tabular-nums text-ink-3">{props[tab.countKey]}</span>
                  {isActive && (
                    <motion.span
                      layoutId="pickup-ops-tab-indicator"
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-brand-600"
                      transition={{ type: 'spring', duration: 0.4, bounce: 0 }}
                    />
                  )}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default PickupOpsTabs;
