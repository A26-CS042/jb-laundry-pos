import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, SlidersHorizontal, TrendingUp, WalletCards, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { cn } from '../../lib/utils';

const REPORT_MENU_ITEMS = [
  {
    to: '/rekap-kas',
    label: 'Rekap Kas',
    description: 'Ringkasan kas masuk, tren, dan cetak PDF',
    icon: TrendingUp,
  },
  {
    to: '/riwayat-pembayaran',
    label: 'Riwayat Pembayaran',
    description: 'Daftar seluruh transaksi dan cicilan',
    icon: WalletCards,
  },
  {
    to: '/pengaturan-tarif',
    label: 'Tarif & Pengaturan',
    description: 'Atur harga layanan dan pembulatan kasir',
    icon: SlidersHorizontal,
  },
] as const;

const PANEL_SPRING = { type: 'spring', duration: 0.38, bounce: 0 } as const;
const EXIT = { duration: 0.18, ease: 'easeOut' } as const;

export function MobileReportSheet(): JSX.Element | null {
  const {
    isAuthenticated,
    user,
    isMobileReportSheetOpen,
    closeMobileReportSheet,
  } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const reduceMotion = useReducedMotion();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);

  const open = isAuthenticated && user.role === 'OWNER' && isMobileReportSheetOpen;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        closeMobileReportSheet();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    const timer = window.setTimeout(() => {
      panelRef.current?.focus();
    }, 0);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(timer);
    };
  }, [open, closeMobileReportSheet]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <motion.div
            aria-hidden="true"
            className="absolute inset-0 bg-ink/40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.18, ease: 'easeOut' } }}
            exit={{ opacity: 0, transition: EXIT }}
            onClick={closeMobileReportSheet}
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            className="absolute inset-x-0 bottom-0 flex max-h-[45dvh] flex-col rounded-t-surface bg-white pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-overlay focus-visible:outline-none"
            initial={reduceMotion ? { opacity: 0 } : { y: '100%' }}
            animate={
              reduceMotion
                ? { opacity: 1, transition: { duration: 0.18, ease: 'easeOut' } }
                : { y: 0, transition: PANEL_SPRING }
            }
            exit={
              reduceMotion
                ? { opacity: 0, transition: EXIT }
                : { y: '100%', transition: EXIT }
            }
          >
            <span
              aria-hidden="true"
              className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-ink/15"
            />
            <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-3">
              <h2 id={titleId} className="text-[17px] font-bold text-ink">
                Laporan
              </h2>
              <button
                type="button"
                onClick={closeMobileReportSheet}
                aria-label="Tutup menu laporan"
                className="-mr-2 flex size-10 shrink-0 items-center justify-center rounded-full text-ink-3 transition-colors duration-150 ease-out hover:bg-canvas hover:text-ink [&_svg]:size-5"
              >
                <X aria-hidden="true" />
              </button>
            </div>

            <nav aria-label="Pilihan halaman laporan" className="overflow-y-auto px-3 pb-1">
              <ul className="flex flex-col gap-1">
                {REPORT_MENU_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = location.pathname === item.to;
                  return (
                    <li key={item.to}>
                      <button
                        type="button"
                        onClick={() => {
                          closeMobileReportSheet();
                          if (location.pathname !== item.to) {
                            navigate(item.to);
                          }
                        }}
                        className={cn(
                          'flex min-h-12 w-full items-center gap-3 rounded-inset px-3 py-2 text-left transition-colors duration-150 ease-out',
                          isActive
                            ? 'bg-brand-50 text-brand-700'
                            : 'text-ink hover:bg-canvas'
                        )}
                      >
                        <span
                          className={cn(
                            'flex size-9 shrink-0 items-center justify-center rounded-full',
                            isActive ? 'bg-brand-100 text-brand-700' : 'bg-ink/[0.05] text-ink-3'
                          )}
                        >
                          <Icon aria-hidden="true" className="size-[18px]" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-ui font-bold">
                            {item.label}
                          </span>
                          <span className="block truncate text-caption text-ink-3">
                            {item.description}
                          </span>
                        </span>
                        {isActive && (
                          <Check aria-hidden="true" className="size-4 shrink-0 text-brand-600" />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}

export default MobileReportSheet;
