import React, { useEffect, useRef } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { AppProvider, useApp } from './context/AppContext';
import { Skeleton, SkeletonRegion } from './components/ui/skeleton';
import { Wordmark } from './components/brand/Wordmark';
import { FeedbackToast } from './components/pos/FeedbackToast';
import { MobileReportSheet } from './components/pos/MobileReportSheet';
import { AsistenChatWidget } from './components/chat/AsistenChatWidget';
import { CustomerHomePage } from './pages/CustomerHomePage';
import { LoginPage } from './pages/LoginPage';
import { CashierPosPage } from './pages/CashierPosPage';
import { AntreanPickUpPage } from './pages/AntreanPickUpPage';
import { AiIntentChatPage } from './pages/AiIntentChatPage';
import { PublicPickupPage } from './pages/PublicPickupPage';
import { OrdersPage } from './pages/OrdersPage';
import { PublicReceiptPage } from './pages/PublicReceiptPage';
import { CashRecapPage } from './pages/CashRecapPage';
import { TariffSettingsPage } from './pages/TariffSettingsPage';
import { PaymentLedgerPage } from './pages/PaymentLedgerPage';

function GlobalToasts(): JSX.Element {
  const { toasts, dismissToast } = useApp();
  return <FeedbackToast toasts={toasts} onDismiss={dismissToast} />;
}

function AuthCheckingScreen(): JSX.Element {
  return (
    <SkeletonRegion label="Memeriksa sesi login" className="min-h-dvh bg-canvas">
      <div className="mx-auto flex max-w-page flex-col gap-8 px-4 py-6 sm:px-6">
        <div className="flex items-center">
          <Wordmark className="h-[30px] sm:h-[35px]" />
        </div>
        <div className="flex flex-col gap-3">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-64 w-full rounded-surface" />
      </div>
    </SkeletonRegion>
  );
}

/**
 * Halaman operasional (Kasir, Antrean Pick-Up, AI Intent, Pesanan)
 * hanya bisa diakses setelah Kasir / Pemilik login.
 * Pelanggan tetap dapat mengakses /, /pickup, /nota/:orderId, dan chat bubble tanpa login.
 */
function RequireAdmin({ children }: { children: JSX.Element }): JSX.Element {
  const { isAuthenticated, isAuthChecking } = useApp();
  const location = useLocation();
  if (isAuthChecking) {
    return <AuthCheckingScreen />;
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return children;
}

function OwnerOnlyRedirect(): JSX.Element {
  const { pushToast } = useApp();
  const notifiedRef = useRef<boolean>(false);

  useEffect(() => {
    if (notifiedRef.current) return;
    notifiedRef.current = true;
    pushToast(
      'error',
      'Akses khusus Pemilik',
      'Halaman ini hanya dapat diakses oleh Pemilik (Owner).'
    );
  }, [pushToast]);

  return <Navigate to="/kasir" replace />;
}

/**
 * Halaman Rekap Kas & Analitik hanya dapat diakses oleh Pemilik (OWNER).
 * Karyawan / Kasir (STAFF) yang mencoba mengakses langsung akan diarahkan ke /kasir.
 */
function RequireOwner({ children }: { children: JSX.Element }): JSX.Element {
  const { isAuthenticated, isAuthChecking, user } = useApp();
  const location = useLocation();
  if (isAuthChecking) {
    return <AuthCheckingScreen />;
  }
  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname, preferredRole: 'OWNER' }}
      />
    );
  }
  if (user.role !== 'OWNER') {
    return <OwnerOnlyRedirect />;
  }
  return children;
}

export default function App(): JSX.Element {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <AppProvider>
          <GlobalToasts />
          <Routes>
            {/* Rute Publik Pelanggan (Tanpa Login) */}
            <Route path="/" element={<CustomerHomePage />} />
            <Route path="/pickup" element={<PublicPickupPage />} />
            <Route path="/nota" element={<PublicReceiptPage />} />
            <Route path="/nota/:orderId" element={<PublicReceiptPage />} />

            {/* Rute Login Internal (Kasir / Pemilik) */}
            <Route path="/login" element={<LoginPage />} />

            {/* Rute Operasional Kasir & Pemilik */}
            <Route
              path="/kasir"
              element={
                <RequireAdmin>
                  <CashierPosPage />
                </RequireAdmin>
              }
            />
            <Route
              path="/antrean-pickup"
              element={
                <RequireAdmin>
                  <AntreanPickUpPage />
                </RequireAdmin>
              }
            />
            <Route
              path="/ai-intent"
              element={
                <RequireAdmin>
                  <AiIntentChatPage />
                </RequireAdmin>
              }
            />
            <Route path="/chat-parser" element={<Navigate to="/ai-intent" replace />} />
            <Route
              path="/pesanan"
              element={
                <RequireAdmin>
                  <OrdersPage />
                </RequireAdmin>
              }
            />
            <Route
              path="/riwayat-pembayaran"
              element={
                <RequireAdmin>
                  <PaymentLedgerPage />
                </RequireAdmin>
              }
            />

            {/* Rute Khusus Pemilik (Owner Only) */}
            <Route
              path="/rekap-kas"
              element={
                <RequireOwner>
                  <CashRecapPage />
                </RequireOwner>
              }
            />
            <Route
              path="/pengaturan-tarif"
              element={
                <RequireOwner>
                  <TariffSettingsPage />
                </RequireOwner>
              }
            />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <MobileReportSheet />
          <AsistenChatWidget />
        </AppProvider>
      </BrowserRouter>
    </MotionConfig>
  );
}
