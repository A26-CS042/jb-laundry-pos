import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { FeedbackToast } from './components/pos/FeedbackToast';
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

export default function App(): JSX.Element {
  return (
    <BrowserRouter>
      <AppProvider>
        <GlobalToasts />
        <Routes>
          <Route path="/" element={<Navigate to="/kasir" replace />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/kasir" element={<CashierPosPage />} />
          <Route path="/antrean-pickup" element={<AntreanPickUpPage />} />
          <Route path="/ai-intent" element={<AiIntentChatPage />} />
          <Route path="/chat-parser" element={<Navigate to="/ai-intent" replace />} />
          <Route path="/pickup" element={<PublicPickupPage />} />
          <Route path="/pesanan" element={<OrdersPage />} />
          <Route path="/nota" element={<PublicReceiptPage />} />
          <Route path="/nota/:orderId" element={<PublicReceiptPage />} />
          <Route path="/rekap-kas" element={<CashRecapPage />} />
          <Route path="*" element={<Navigate to="/kasir" replace />} />
        </Routes>
      </AppProvider>
    </BrowserRouter>
  );
}
