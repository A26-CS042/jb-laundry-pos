import React, { useEffect, useRef } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { FeedbackToast } from './components/pos/FeedbackToast';
import { AsistenChatWidget } from './components/chat/AsistenChatWidget';
import { CustomerHomePage } from './pages/CustomerHomePage';
import { PortalPage } from './pages/PortalPage';
import { LoginPage } from './pages/LoginPage';
import { CashierPosPage } from './pages/CashierPosPage';
import { AntreanPickUpPage } from './pages/AntreanPickUpPage';
import { AiIntentChatPage } from './pages/AiIntentChatPage';
import { PublicPickupPage } from './pages/PublicPickupPage';
import { OrdersPage } from './pages/OrdersPage';
import { PublicReceiptPage } from './pages/PublicReceiptPage';
import { CashRecapPage } from './pages/CashRecapPage';

function GlobalToasts(): JSX.Element {
  const { toasts, dismissToast } = useApp();
  return <FeedbackToast toasts={toasts} onDismiss={dismissToast} />;
}

function AuthCheckingScreen(): JSX.Element {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 px-4 text-center">
      <div className="w-10 h-10 rounded-xl bg-brand-600 text-white flex items-center justify-center font-extrabold text-sm animate-pulse">
        JB
      </div>
      <p className="text-sm font-semibold text-slate-700">Memeriksa sesi login...</p>
    </div>
  );
}

/**
 * Halaman operasional (Kasir, Antrean Pick-Up, AI Intent, Pesanan, Nota)
 * hanya bisa diakses setelah Kasir / Pemilik login.
 * Pelanggan tetap dapat mengakses /, /pickup, dan chat bubble tanpa login.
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
      'Halaman Rekap Kas hanya dapat diakses oleh Pemilik (Owner).'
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
    <BrowserRouter>
      <AppProvider>
        <GlobalToasts />
        <Routes>
          {/* Rute Publik Pelanggan (Tanpa Login) */}
          <Route path="/" element={<CustomerHomePage />} />
          <Route path="/pickup" element={<PublicPickupPage />} />

          {/* Rute Portal & Login Internal (Kasir / Pemilik) */}
          <Route path="/portal" element={<PortalPage />} />
          <Route path="/login" element={<LoginPage />} />

          {/* Rute Operasional Kasir & Pemilik */}
          <Route
            path="/nota"
            element={
              <RequireAdmin>
                <PublicReceiptPage />
              </RequireAdmin>
            }
          />
          <Route
            path="/nota/:orderId"
            element={
              <RequireAdmin>
                <PublicReceiptPage />
              </RequireAdmin>
            }
          />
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

          {/* Rute Khusus Pemilik (Owner Only) */}
          <Route
            path="/rekap-kas"
            element={
              <RequireOwner>
                <CashRecapPage />
              </RequireOwner>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <AsistenChatWidget />
      </AppProvider>
    </BrowserRouter>
  );
}
