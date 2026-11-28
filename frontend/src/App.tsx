import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { FeedbackToast } from './components/pos/FeedbackToast';
import { LoginPage } from './pages/LoginPage';
import { CashierPosPage } from './pages/CashierPosPage';
import { ChatParserPage } from './pages/ChatParserPage';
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
          <Route path="/chat-parser" element={<ChatParserPage />} />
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
