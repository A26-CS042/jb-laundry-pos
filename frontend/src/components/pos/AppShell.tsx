import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  List,
  LogOut,
  MessageSquare,
  Package,
  ReceiptText,
  TrendingUp,
} from 'lucide-react';
import { Button } from '../ui/button';
import { cn } from '../../lib/utils';
import { useApp } from '../../context/AppContext';

export interface AppShellProps {
  pageTitle: string;
  pageSubtitle?: string;
  headerRight?: React.ReactNode;
  mobileHeaderRight?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({
  pageTitle,
  pageSubtitle,
  headerRight,
  mobileHeaderRight,
  children,
}: AppShellProps): JSX.Element {
  const navigate = useNavigate();
  const { user, logout, orders, ordersTotalCount, pickupQueue, aiInbox, pushToast } = useApp();
  const isOwner = user.role === 'OWNER';
  const unreadWebChats = aiInbox.reduce((sum, item) => sum + (item.unreadByAdmin ?? 0), 0);

  const handleLogout = async (): Promise<void> => {
    await logout();
    pushToast('info', 'Sesi berakhir', 'Anda keluar ke Portal Kasir & Pemilik.');
    navigate('/portal');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row print:bg-white print:min-h-0">
      {/* Sidebar Desktop (256px) */}
      <aside className="no-print hidden lg:flex w-[256px] shrink-0 bg-white border-r border-slate-200 px-4 py-5 flex-col gap-6 sticky top-0 h-screen">
        {/* Brand Header */}
        <div className="flex items-center gap-3 px-2 py-1">
          <div className="w-10 h-10 rounded-[10px] bg-brand-600 text-white flex items-center justify-center font-extrabold text-[15px] shrink-0">
            JB
          </div>
          <div className="min-w-0">
            <p className="text-base font-semibold text-slate-900 leading-[22.4px] truncate">
              JB Laundry
            </p>
            <p className="text-xs text-slate-500 leading-[18px]">
              Java Brothers · Duren Sawit
            </p>
          </div>
        </div>

        {/* Navigasi */}
        <nav aria-label="Menu utama" className="flex-1 flex flex-col gap-6 overflow-y-auto">
          <div className="flex flex-col gap-1">
            <p className="px-3 pb-1 text-xs font-semibold text-slate-500 leading-[18px]">
              Operasional
            </p>

            <NavLink
              to="/kasir"
              className={({ isActive }) =>
                cn(
                  'w-full h-11 px-3 rounded-lg flex items-center gap-3 text-[15px] transition-colors',
                  isActive
                    ? 'bg-brand-100 text-brand-800 font-semibold'
                    : 'text-slate-600 font-medium hover:bg-slate-50 hover:text-slate-900'
                )
              }
            >
              {({ isActive }) => (
                <>
                  <ReceiptText
                    className={cn('w-5 h-5 shrink-0', isActive ? 'text-brand-800' : 'text-slate-500')}
                  />
                  <span className="flex-1 truncate">Kasir</span>
                </>
              )}
            </NavLink>

            <NavLink
              to="/antrean-pickup"
              className={({ isActive }) =>
                cn(
                  'w-full h-11 px-3 rounded-lg flex items-center gap-3 text-[15px] transition-colors',
                  isActive
                    ? 'bg-brand-100 text-brand-800 font-semibold'
                    : 'text-slate-600 font-medium hover:bg-slate-50 hover:text-slate-900'
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Package
                    className={cn('w-5 h-5 shrink-0', isActive ? 'text-brand-800' : 'text-slate-500')}
                  />
                  <span className="flex-1 truncate">Antrean Pick-Up</span>
                  <span
                    className={cn(
                      'inline-flex items-center justify-center px-2 h-5 rounded-full text-xs font-semibold tabular-nums',
                      isActive ? 'bg-white/80 text-brand-800' : 'bg-slate-100 text-slate-700'
                    )}
                  >
                    {pickupQueue.length}
                  </span>
                </>
              )}
            </NavLink>

            <NavLink
              to="/ai-intent"
              className={({ isActive }) =>
                cn(
                  'w-full h-11 px-3 rounded-lg flex items-center gap-3 text-[15px] transition-colors',
                  isActive
                    ? 'bg-brand-100 text-brand-800 font-semibold'
                    : 'text-slate-600 font-medium hover:bg-slate-50 hover:text-slate-900'
                )
              }
            >
              {({ isActive }) => (
                <>
                  <MessageSquare
                    className={cn('w-5 h-5 shrink-0', isActive ? 'text-brand-800' : 'text-slate-500')}
                  />
                  <span className="flex-1 truncate">AI Intent &amp; Chat WA</span>
                  {unreadWebChats > 0 && (
                    <span
                      title={`${unreadWebChats} chat web baru`}
                      className="inline-flex items-center justify-center min-w-[20px] px-1.5 h-5 rounded-full bg-red-600 text-white text-[11px] font-bold tabular-nums"
                    >
                      {unreadWebChats}
                    </span>
                  )}
                  <span
                    className={cn(
                      'inline-flex items-center justify-center px-2 h-5 rounded-full text-xs font-semibold tabular-nums',
                      isActive ? 'bg-white/80 text-brand-800' : 'bg-slate-100 text-slate-700'
                    )}
                  >
                    {aiInbox.length}
                  </span>
                </>
              )}
            </NavLink>

            <NavLink
              to="/pesanan"
              className={({ isActive }) =>
                cn(
                  'w-full h-11 px-3 rounded-lg flex items-center gap-3 text-[15px] transition-colors',
                  isActive
                    ? 'bg-brand-100 text-brand-800 font-semibold'
                    : 'text-slate-600 font-medium hover:bg-slate-50 hover:text-slate-900'
                )
              }
            >
              {({ isActive }) => (
                <>
                  <List
                    className={cn('w-5 h-5 shrink-0', isActive ? 'text-brand-800' : 'text-slate-500')}
                  />
                  <span className="flex-1 truncate">Daftar Pesanan</span>
                  <span
                    className={cn(
                      'inline-flex items-center justify-center px-2 h-5 rounded-full text-xs font-semibold tabular-nums',
                      isActive ? 'bg-white/80 text-brand-800' : 'bg-slate-100 text-slate-700'
                    )}
                  >
                    {ordersTotalCount || orders.length}
                  </span>
                </>
              )}
            </NavLink>
          </div>

          {isOwner && (
            <div className="flex flex-col gap-1">
              <p className="px-3 pb-1 text-xs font-semibold text-slate-500 leading-[18px]">
                Laporan
              </p>
              <NavLink
                to="/rekap-kas"
                className={({ isActive }) =>
                  cn(
                    'w-full h-11 px-3 rounded-lg flex items-center gap-3 text-[15px] transition-colors',
                    isActive
                      ? 'bg-brand-100 text-brand-800 font-semibold'
                      : 'text-slate-600 font-medium hover:bg-slate-50 hover:text-slate-900'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <TrendingUp
                      className={cn('w-5 h-5 shrink-0', isActive ? 'text-brand-800' : 'text-slate-500')}
                    />
                    <span className="flex-1 truncate">Rekap Kas</span>
                  </>
                )}
              </NavLink>
            </div>
          )}
        </nav>

        {/* Profil Pengguna */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-brand-100 text-brand-800 flex items-center justify-center text-[13px] font-bold shrink-0">
              {user.initials}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 leading-[21px] truncate">
                {user.name}
              </p>
              <p className="text-xs text-slate-500 leading-[18px] truncate">
                {user.role === 'OWNER' ? 'Pemilik' : `Kasir · ${user.shiftLabel}`}
              </p>
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={handleLogout} className="w-full">
            <LogOut className="w-4 h-4 text-slate-600" />
            <span>Keluar</span>
          </Button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Topbar Desktop (72px) */}
        <header className="no-print hidden lg:flex h-[72px] bg-white border-b border-slate-200 px-8 items-center justify-between gap-4 sticky top-0 z-20">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900 leading-[26px]">{pageTitle}</h1>
            {pageSubtitle && (
              <p className="text-[13px] text-slate-600 leading-[19.5px]">{pageSubtitle}</p>
            )}
          </div>
          {headerRight && <div className="flex items-center gap-3 shrink-0">{headerRight}</div>}
        </header>

        {/* Topbar Mobile (60px) */}
        <header className="no-print lg:hidden h-[60px] bg-white border-b border-slate-200 px-4 flex items-center gap-3 sticky top-0 z-30">
          <div className="w-8 h-8 rounded-[10px] bg-brand-600 text-white flex items-center justify-center font-extrabold text-xs shrink-0">
            JB
          </div>
          <h1 className="flex-1 text-base font-semibold text-slate-900 truncate">{pageTitle}</h1>
          {mobileHeaderRight}
          <button
            type="button"
            onClick={handleLogout}
            title={`${user.name} (Keluar)`}
            className="w-8 h-8 rounded-full bg-brand-100 text-brand-800 flex items-center justify-center text-xs font-bold shrink-0"
          >
            {user.initials}
          </button>
        </header>

        {/* Content Area */}
        <main className="flex-1 w-full max-w-[1184px] mx-auto px-4 pt-4 pb-44 lg:px-8 lg:pt-7 lg:pb-10 print:max-w-none print:p-0 print:m-0">
          {children}
        </main>
      </div>

      {/* Bottom Navigation Mobile (68px; 5 tab untuk Owner, 4 tab untuk Kasir tanpa Rekap Kas) */}
      <nav
        aria-label="Navigasi bawah mobile"
        className={cn(
          'no-print lg:hidden fixed bottom-0 inset-x-0 z-30 h-[68px] bg-white border-t border-slate-200 grid',
          isOwner ? 'grid-cols-5' : 'grid-cols-4'
        )}
      >
        <NavLink
          to="/kasir"
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center justify-center gap-1 h-full relative',
              isActive ? 'text-brand-600' : 'text-slate-500 hover:text-slate-800'
            )
          }
        >
          {({ isActive }) => (
            <>
              <ReceiptText className="w-[20px] h-[20px]" />
              <span className={cn('text-[11px] leading-tight', isActive ? 'font-bold' : 'font-medium')}>
                Kasir
              </span>
            </>
          )}
        </NavLink>

        <NavLink
          to="/antrean-pickup"
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center justify-center gap-1 h-full relative',
              isActive ? 'text-brand-600' : 'text-slate-500 hover:text-slate-800'
            )
          }
        >
          {({ isActive }) => (
            <>
              <Package className="w-[20px] h-[20px]" />
              <span className={cn('text-[11px] leading-tight', isActive ? 'font-bold' : 'font-medium')}>
                Pick-Up
              </span>
            </>
          )}
        </NavLink>

        <NavLink
          to="/ai-intent"
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center justify-center gap-1 h-full relative',
              isActive ? 'text-brand-600' : 'text-slate-500 hover:text-slate-800'
            )
          }
        >
          {({ isActive }) => (
            <>
              <div className="relative">
                <MessageSquare className="w-[20px] h-[20px]" />
                {unreadWebChats > 0 && (
                  <span className="absolute -top-1 -right-1.5 w-2.5 h-2.5 rounded-full bg-red-600 border border-white" />
                )}
              </div>
              <span className={cn('text-[11px] leading-tight', isActive ? 'font-bold' : 'font-medium')}>
                Chat WA
              </span>
            </>
          )}
        </NavLink>

        <NavLink
          to="/pesanan"
          className={({ isActive }) =>
            cn(
              'flex flex-col items-center justify-center gap-1 h-full relative',
              isActive ? 'text-brand-600' : 'text-slate-500 hover:text-slate-800'
            )
          }
        >
          {({ isActive }) => (
            <>
              <List className="w-[20px] h-[20px]" />
              <span className={cn('text-[11px] leading-tight', isActive ? 'font-bold' : 'font-medium')}>
                Pesanan
              </span>
            </>
          )}
        </NavLink>

        {isOwner && (
          <NavLink
            to="/rekap-kas"
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center justify-center gap-1 h-full relative',
                isActive ? 'text-brand-600' : 'text-slate-500 hover:text-slate-800'
              )
            }
          >
            {({ isActive }) => (
              <>
                <TrendingUp className="w-[20px] h-[20px]" />
                <span className={cn('text-[11px] leading-tight', isActive ? 'font-bold' : 'font-medium')}>
                  Rekap Kas
                </span>
              </>
            )}
          </NavLink>
        )}
      </nav>
    </div>
  );
}

export default AppShell;
