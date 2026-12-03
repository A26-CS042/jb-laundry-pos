import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { FeedbackToast } from './components/pos/FeedbackToast';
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

function GlobalToasts(): JSX.Element {
  const { toasts, dismissToast } = useApp();
  return <FeedbackToast toasts={toasts} onDismiss={dismissToast} />;
}

/**
 * Halaman operasional (Kasir, Antrean Pick-Up, AI Intent, Pesanan, Rekap Kas)
 * hanya bisa diakses setelah Admin / Pemilik login.
 * Pelanggan tetap dapat mengakses /, /pickup, /nota, dan chat bubble tanpa login.
 */
function RequireAdmin({ children }: { children: JSX.Element }): JSX.Element {
  const { isAuthenticated } = useApp();
  const location = useLocation();
  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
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
          <Route path="/nota" element={<PublicReceiptPage />} />
          <Route path="/nota/:orderId" element={<PublicReceiptPage />} />

          {/* Rute Login Admin / Kasir / Pemilik */}
          <Route path="/login" element={<LoginPage />} />

          {/* Rute Khusus Admin / Kasir / Pemilik */}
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
            path="/rekap-kas"
            element={
              <RequireAdmin>
                <CashRecapPage />
              </RequireAdmin>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <AsistenChatWidget />
      </AppProvider>
    </BrowserRouter>
  );
}
