import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  List,
  LogOut,
  LucideIcon,
  MessageSquare,
  Package,
  ReceiptText,
  SlidersHorizontal,
  TrendingUp,
  WalletCards,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useApp } from '../../context/AppContext';
import { Wordmark } from '../brand/Wordmark';

export interface AppShellProps {
  pageTitle: string;
  pageSubtitle?: string;
  headerRight?: React.ReactNode;
  mobileHeaderRight?: React.ReactNode;
  children: React.ReactNode;
}

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
  group: 'Operasional' | 'Laporan';
  count?: number;
  alert?: number;
  mobileNav?: boolean;
}

const INDICATOR_SPRING = { type: 'spring', duration: 0.4, bounce: 0 } as const;

function useNavItems(): NavItem[] {
  const { user, orders, ordersTotalCount, pickupQueue, aiInbox } = useApp();
  const unreadWebChats = aiInbox.reduce((sum, item) => sum + (item.unreadByAdmin ?? 0), 0);
  const items: NavItem[] = [
    { to: '/kasir', label: 'Kasir', shortLabel: 'Kasir', icon: ReceiptText, group: 'Operasional' },
    {
      to: '/antrean-pickup',
      label: 'Antrean Pick-Up',
      shortLabel: 'Pick-Up',
      icon: Package,
      group: 'Operasional',
      count: pickupQueue.length,
    },
    {
      to: '/ai-intent',
      label: 'Chat Pelanggan',
      shortLabel: 'Chat',
      icon: MessageSquare,
      group: 'Operasional',
      count: aiInbox.length,
      alert: unreadWebChats,
    },
    {
      to: '/pesanan',
      label: 'Daftar Pesanan',
      shortLabel: 'Pesanan',
      icon: List,
      group: 'Operasional',
      count: ordersTotalCount || orders.length,
    },
  ];
  // Rekap Kas & Tarif khusus Pemilik; Riwayat Pembayaran tersedia untuk Kasir dan Pemilik.
  if (user.role === 'OWNER') {
    items.push({
      to: '/rekap-kas',
      label: 'Rekap Kas',
      shortLabel: 'Rekap',
      icon: TrendingUp,
      group: 'Laporan',
      mobileNav: false,
    });
    items.push({
      to: '/riwayat-pembayaran',
      label: 'Riwayat Pembayaran',
      shortLabel: 'Bayar',
      icon: WalletCards,
      group: 'Laporan',
      mobileNav: false,
    });
    items.push({
      to: '/pengaturan-tarif',
      label: 'Tarif & Pengaturan',
      shortLabel: 'Tarif',
      icon: SlidersHorizontal,
      group: 'Laporan',
      mobileNav: false,
    });
  } else {
    items.push({
      to: '/riwayat-pembayaran',
      label: 'Riwayat Pembayaran',
      shortLabel: 'Bayar',
      icon: WalletCards,
      group: 'Laporan',
      mobileNav: true,
    });
  }
  return items;
}

function SidebarLink({ item }: { item: NavItem }): JSX.Element {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      className={({ isActive }) =>
        cn(
          'relative flex h-11 items-center gap-3 rounded-full px-3.5 text-[15px] transition-colors duration-150 ease-out',
          isActive ? 'font-bold text-ink' : 'font-semibold text-ink-2 hover:bg-ink/[0.04] hover:text-ink'
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <motion.span
              layoutId="shell-nav-desktop"
              aria-hidden="true"
              className="absolute inset-0 rounded-full border border-transparent bg-white shadow-ring"
              transition={INDICATOR_SPRING}
            />
          )}
          <Icon className={cn('relative size-5 shrink-0', isActive ? 'text-brand-600' : 'text-ink-3')} />
          <span className="relative min-w-0 flex-1 truncate">{item.label}</span>
          {item.alert ? (
            <span
              className="relative inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-[11px] font-bold tabular-nums text-white"
              aria-label={`${item.alert} chat web belum dibaca`}
            >
              {item.alert}
            </span>
          ) : null}
          {typeof item.count === 'number' && (
            <span className="relative text-ui font-semibold tabular-nums text-ink-3" aria-label={`${item.count} item`}>
              {item.count}
            </span>
          )}
        </>
      )}
    </NavLink>
  );
}

function AccountMenu({ onLogout }: { onLogout: () => void }): JSX.Element {
  const { user } = useApp();
  const [open, setOpen] = useState<boolean>(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Akun ${user.name}`}
        onClick={() => setOpen((v) => !v)}
        className="flex size-10 items-center justify-center rounded-full bg-brand-100 text-[13px] font-bold text-brand-800 transition-transform duration-150 ease-out enabled:active:scale-[0.98]"
      >
        {user.initials}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0, transition: { duration: 0.25, ease: 'easeOut' } }}
            exit={{ opacity: 0, scale: 0.97, y: -4, transition: { duration: 0.15, ease: 'easeOut' } }}
            style={{ transformOrigin: 'top right' }}
            className="absolute right-0 top-12 z-40 w-56 rounded-surface border border-transparent bg-white p-2 shadow-overlay"
          >
            <div className="px-3 pb-2 pt-1.5">
              <p className="truncate text-ui font-bold text-ink">{user.name}</p>
              <p className="truncate text-caption text-ink-3">
                {user.role === 'OWNER' ? 'Pemilik' : `Kasir · ${user.shiftLabel}`}
              </p>
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={onLogout}
              className="flex h-11 w-full items-center gap-2.5 rounded-inset px-3 text-ui font-semibold text-ink transition-colors duration-150 ease-out hover:bg-canvas [&_svg]:size-[18px]"
            >
              <LogOut className="text-ink-3" />
              Keluar
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const OWNER_REPORT_PATHS = new Set(['/rekap-kas', '/riwayat-pembayaran', '/pengaturan-tarif']);

export function AppShell({ pageTitle, pageSubtitle, headerRight, mobileHeaderRight, children }: AppShellProps): JSX.Element {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout, pushToast, isMobileReportSheetOpen, openMobileReportSheet } = useApp();
  const navItems = useNavItems();
  const mobileNavItems = navItems.filter((item) => item.mobileNav !== false);
  const hasOwnerReportTab = user.role === 'OWNER';
  const isLaporanActive = hasOwnerReportTab && OWNER_REPORT_PATHS.has(location.pathname);
  const mobileTabCount = mobileNavItems.length + (hasOwnerReportTab ? 1 : 0);
  const groups = ['Operasional', 'Laporan'] as const;

  const handleLogout = async (): Promise<void> => {
    await logout();
    pushToast('info', 'Sesi berakhir', 'Anda telah keluar dari akun.');
    navigate('/login');
  };

  const handleOpenMobileReports = (): void => {
    openMobileReportSheet();
  };

  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip bg-canvas print:min-h-0 print:bg-white lg:flex-row">
      <aside className="no-print sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col gap-8 px-4 pb-4 pt-6 lg:flex">
        <NavLink to="/kasir" className="self-start rounded-inset px-2" aria-label="JB Laundry, ke halaman Kasir">
          <Wordmark />
        </NavLink>

        <nav aria-label="Menu utama" className="flex flex-1 flex-col gap-6 overflow-y-auto overscroll-contain">
          {groups.map((group) => {
            const items = navItems.filter((item) => item.group === group);
            if (items.length === 0) return null;
            return (
              <div key={group} className="flex flex-col gap-1">
                <p className="px-3.5 pb-1 text-caption font-semibold text-ink-3">{group}</p>
                {items.map((item) => (
                  <SidebarLink key={item.to} item={item} />
                ))}
              </div>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 rounded-surface border border-transparent bg-white p-3 shadow-ring">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[13px] font-bold text-brand-800">
            {user.initials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="break-words text-ui font-bold leading-tight text-ink">{user.name}</p>
            <p className="truncate text-caption text-ink-3">
              {user.role === 'OWNER' ? 'Pemilik' : `Kasir · ${user.shiftLabel}`}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Keluar"
            title="Keluar"
            className="flex size-10 shrink-0 items-center justify-center rounded-full text-ink-3 transition-colors duration-150 ease-out hover:bg-canvas hover:text-ink [&_svg]:size-[18px]"
          >
            <LogOut />
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-20 hidden min-h-[84px] items-center justify-between gap-4 border-b border-ink/[0.07] bg-canvas px-8 py-4 lg:flex">
          <div className="min-w-0">
            <h1 className="text-page font-bold text-ink">{pageTitle}</h1>
            {pageSubtitle && <p className="mt-1 truncate text-ui text-ink-3">{pageSubtitle}</p>}
          </div>
          {headerRight && <div className="flex shrink-0 items-center gap-3">{headerRight}</div>}
        </header>

        <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-ink/[0.07] bg-canvas px-4 lg:hidden">
          <h1 className="min-w-0 flex-1 truncate text-[17px] font-bold text-ink">{pageTitle}</h1>
          {mobileHeaderRight}
          <AccountMenu onLogout={handleLogout} />
        </header>

        <main className="mx-auto w-full max-w-page min-w-0 flex-1 px-4 pb-36 pt-5 print:m-0 print:max-w-none print:p-0 lg:px-8 lg:pb-12 lg:pt-8">
          {children}
        </main>
      </div>

      <nav
        aria-label="Navigasi bawah"
        className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-ink/[0.07] bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className={cn('grid h-16', mobileTabCount === 5 ? 'grid-cols-5' : 'grid-cols-4')}>
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to} className="flex min-w-0">
                <NavLink
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      'flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-0.5 text-[11px] transition-colors duration-150 ease-out',
                      isActive ? 'font-bold text-brand-700' : 'font-semibold text-ink-3'
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span className="relative flex h-7 w-12 max-w-full items-center justify-center">
                        {isActive && (
                          <motion.span
                            layoutId="shell-nav-mobile"
                            aria-hidden="true"
                            className="absolute inset-0 rounded-full bg-brand-100"
                            transition={INDICATOR_SPRING}
                          />
                        )}
                        <Icon className="relative size-5" />
                        {item.alert ? (
                          <span
                            aria-label={`${item.alert} chat web belum dibaca`}
                            className="absolute right-1.5 top-0.5 size-2.5 rounded-full border-2 border-white bg-danger"
                          />
                        ) : null}
                      </span>
                      <span className="max-w-full truncate">{item.shortLabel}</span>
                    </>
                  )}
                </NavLink>
              </li>
            );
          })}
          {hasOwnerReportTab && (
            <li className="flex min-w-0">
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={isMobileReportSheetOpen}
                onClick={handleOpenMobileReports}
                className={cn(
                  'flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-0.5 text-[11px] transition-colors duration-150 ease-out',
                  isLaporanActive ? 'font-bold text-brand-700' : 'font-semibold text-ink-3'
                )}
              >
                <span className="relative flex h-7 w-12 max-w-full items-center justify-center">
                  {isLaporanActive && (
                    <motion.span
                      layoutId="shell-nav-mobile"
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full bg-brand-100"
                      transition={INDICATOR_SPRING}
                    />
                  )}
                  <TrendingUp className="relative size-5" />
                </span>
                <span className="max-w-full truncate">Laporan</span>
              </button>
            </li>
          )}
        </ul>
      </nav>
    </div>
  );
}

export default AppShell;
