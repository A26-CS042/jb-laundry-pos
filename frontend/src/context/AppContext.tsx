import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  AiInboxMessage,
  AiInboxStatus,
  AuthUser,
  BackendOrderStatus,
  ChatParserHistoryItem,
  CreatedOrderData,
  OrderRecord,
  PaymentMethod,
  PickupQueueItem,
  PickupQueueStatus,
  ToastItem,
  ToastType,
  UiOrderStatus,
} from '../types/pos';
import {
  BackendAuthUser,
  createPickupRequest,
  CreatePickupRequestPayload,
  deletePickupRequest,
  fetchChatInbox,
  fetchCurrentUser,
  fetchOrdersWithMeta,
  fetchPickupQueue,
  loginAccount,
  logoutAccount,
  patchChatInbox,
  patchPickupStatus,
  replyChatInbox,
} from '../services/posApi';
import { ApiErrorShape, UNAUTHORIZED_EVENT } from '../lib/axios';
import { formatCompletionEstimate, formatIndonesianDateInfo, formatWeightId } from '../utils/format';
import { getSavedOrderCashier } from '../utils/orderCashierStore';
import { getSavedOrderItems } from '../utils/orderItemsStore';
import { deserializeReceiptSatuanItems } from '../utils/pricing';

const USER_STORAGE_KEY = 'jb_laundry_user';
const LEGACY_LIVE_CHAT_STORAGE_KEY = 'jb_laundry_live_chats_v1';
const LEGACY_PICKUP_QUEUE_STORAGE_KEY = 'jb_laundry_pickup_queue_v1';

const DEFAULT_STAFF_USER: AuthUser = {
  name: 'Staf Kasir',
  initials: 'SK',
  email: '',
  username: '',
  role: 'STAFF',
  shiftLabel: 'Shift Aktif',
};

const LAUNDRY_TYPE_LABEL: Record<string, string> = {
  REGULER: 'Reguler',
  EXPRESS: 'Express',
  KILAT: 'Kilat',
};

export function mapBackendOrderToRecord(o: CreatedOrderData): OrderRecord {
  const created = new Date(o.created_at);
  const dateInfo = formatIndonesianDateInfo(created);
  const estDate = o.estimated_completion_at
    ? new Date(o.estimated_completion_at)
    : new Date(created.getTime() + 24 * 3600 * 1000);
  const est = formatCompletionEstimate(estDate, 0);

  const backendStatus = (o.order_status || 'RECEIVED').toUpperCase() as BackendOrderStatus;
  let status: UiOrderStatus = 'RECEIVED';
  if (backendStatus === 'PROCESSING') status = 'WASHING';
  else if (backendStatus === 'READY')
    status = o.order_source === 'WHATSAPP' ? 'READY_DELIVERY' : 'READY_PICKUP';
  else if (backendStatus === 'COMPLETED') status = 'COMPLETED';
  else if (backendStatus === 'CANCELLED') status = 'CANCELLED';

  const serviceSummary =
    o.clothing_type === 'SATUAN'
      ? 'Satuan · Sesuai rincian nota'
      : `${o.laundry_type === 'KHUSUS' ? 'Setrika Saja' : LAUNDRY_TYPE_LABEL[o.laundry_type] ?? o.laundry_type} · ${formatWeightId(
          Number(o.weight_kg)
        )} kg${o.clothing_type === 'BIASA_SATUAN' ? ' + Satuan' : ''}${
          o.additional_service === 'TREATMENT' ? ' + Treatment' : ''
        }`;

  const metadata =
    o.ai_extracted_metadata && typeof o.ai_extracted_metadata === 'object'
      ? (o.ai_extracted_metadata as Record<string, unknown>)
      : null;
  const metaSatuan = deserializeReceiptSatuanItems(metadata?.satuan_items);
  const metaDryClean = deserializeReceiptSatuanItems(metadata?.dry_clean_items);
  const savedLocalItems =
    metaSatuan.length === 0 && metaDryClean.length === 0 ? getSavedOrderItems(o.id) : null;
  const selectedSatuan =
    metaSatuan.length > 0 ? metaSatuan : savedLocalItems?.selectedSatuan ?? [];
  const selectedDryClean =
    metaDryClean.length > 0 ? metaDryClean : savedLocalItems?.selectedDryClean ?? [];
  const itemizedTotal =
    selectedSatuan.reduce((sum, entry) => sum + entry.subtotal, 0) +
    selectedDryClean.reduce((sum, entry) => sum + entry.subtotal, 0);

  return {
    id: o.id,
    orderCode: o.order_code,
    trackingCode: o.tracking_code ?? null,
    customerName: o.customer_name,
    customerPhone: o.customer_phone,
    pickupAddress: o.pickup_address,
    orderSource: o.order_source || 'WALK_IN',
    serviceSummary,
    serviceTab: o.clothing_type === 'SATUAN' ? 'SATUAN' : 'KILOAN',
    washModeLabel:
      o.laundry_type === 'KHUSUS'
        ? 'Setrika Saja'
        : o.additional_service === 'LAINNYA'
        ? 'Cuci Saja'
        : 'Cuci + Setrika Lengkap',
    packageLabel: o.laundry_type,
    weightKg: Number(o.weight_kg) || 0,
    pricePerKg: o.price_per_kg || 0,
    rawKiloanPrice: o.kiloan_subtotal || 0,
    additionalFee: o.additional_fee || 0,
    customSatuanPrice: Math.max(0, (o.satuan_price || 0) - itemizedTotal),
    selectedSatuan,
    customDryCleanPrice: 0,
    selectedDryClean,
    subtotalRaw: o.total_price,
    roundingDelta: 0,
    totalPrice: o.total_price,
    paymentStatus: o.payment_status,
    paymentMethod: o.payment_status === 'PAID' ? 'CASH' : null,
    amountPaid: o.amount_paid ?? 0,
    amountDue: o.amount_due ?? Math.max(0, o.total_price - (o.amount_paid ?? 0)),
    cashReceived: o.amount_paid || 0,
    changeAmount: 0,
    status,
    backendStatus,
    statusReason: o.status_reason ?? null,
    estimateSource: o.estimate_source ?? null,
    createdAtLabel: `${dateInfo.shortDate} · ${dateInfo.timeWib.replace(' WIB', '')}`,
    estimateDateLabel: est.dateLabel,
    estimateTimeLabel: est.timeLabel,
    estimateShortLabel: est.dateLabel.split(', ')[1] || est.dateLabel,
    cashierName: o.cashier_name || getSavedOrderCashier(o.id) || 'Kasir Outlet',
    notes: o.notes || '',
  };
}

interface AppContextValue {
  user: AuthUser;
  isAuthenticated: boolean;
  isAuthChecking: boolean;
  login: (email: string, password: string, remember: boolean) => Promise<AuthUser>;
  logout: () => Promise<void>;
  orders: OrderRecord[];
  ordersTotalCount: number;
  refreshOrders: () => Promise<void>;
  addOrder: (order: OrderRecord) => void;
  syncOrderRecord: (order: OrderRecord) => void;
  updateOrderStatus: (orderId: string, status: UiOrderStatus) => void;
  markOrderPaid: (orderId: string, method: PaymentMethod) => void;
  pickupQueue: PickupQueueItem[];
  refreshPickupQueue: () => Promise<void>;
  addPickupQueueItem: (payload: CreatePickupRequestPayload) => Promise<PickupQueueItem>;
  updatePickupStatus: (pickupId: string, status: PickupQueueStatus) => Promise<void>;
  completePickupItem: (pickupId: string) => Promise<void>;
  aiInbox: AiInboxMessage[];
  refreshAiInbox: () => Promise<void>;
  updateAiInboxStatus: (inboxId: string, status: AiInboxStatus) => Promise<void>;
  markOwnerNotified: (inboxId: string) => Promise<void>;
  sendAdminReplyToChat: (inboxId: string, replyText: string) => Promise<boolean>;
  toggleChatAi: (inboxId: string, enabled?: boolean) => Promise<void>;
  markAdminInboxRead: (inboxId: string) => Promise<void>;
  isChatOpen: boolean;
  openChatWidget: () => void;
  closeChatWidget: () => void;
  isMobileReportSheetOpen: boolean;
  openMobileReportSheet: () => void;
  closeMobileReportSheet: () => void;
  chatHistory: ChatParserHistoryItem[];
  addChatHistory: (item: ChatParserHistoryItem) => void;
  toasts: ToastItem[];
  pushToast: (type: ToastType, title: string, description?: string) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

function getInitials(name: string): string {
  const parts = name.trim().split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 0) return 'JB';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function mapBackendUserToAuthUser(u: BackendAuthUser): AuthUser {
  return {
    id: u.id,
    name: u.name,
    initials: getInitials(u.name),
    email: u.email,
    username: u.email,
    role: u.role,
    shiftLabel: u.role === 'OWNER' ? 'Pemilik' : 'Shift Aktif',
  };
}

function clearLegacyStoredAuth(): void {
  try {
    localStorage.removeItem(USER_STORAGE_KEY);
    sessionStorage.removeItem(USER_STORAGE_KEY);
    localStorage.removeItem('token');
    localStorage.removeItem(LEGACY_LIVE_CHAT_STORAGE_KEY);
    localStorage.removeItem(LEGACY_PICKUP_QUEUE_STORAGE_KEY);
  } catch {
    // Abaikan error storage
  }
}

const SYNC_POLL_INTERVAL_MS = 6000;
const SYNC_FOCUS_MIN_GAP_MS = 3000;

export function AppProvider({ children }: { children: React.ReactNode }): JSX.Element {
  const [user, setUser] = useState<AuthUser>(DEFAULT_STAFF_USER);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);
  const [isChatOpen, setIsChatOpen] = useState<boolean>(false);
  const [isMobileReportSheetOpen, setIsMobileReportSheetOpen] = useState<boolean>(false);

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [ordersTotalCount, setOrdersTotalCount] = useState<number>(0);
  const [pickupQueue, setPickupQueue] = useState<PickupQueueItem[]>([]);
  const [aiInbox, setAiInbox] = useState<AiInboxMessage[]>([]);
  const [chatHistory, setChatHistory] = useState<ChatParserHistoryItem[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((type: ToastType, title: string, description?: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, title, description }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const openChatWidget = useCallback(() => {
    setIsChatOpen(true);
  }, []);

  const closeChatWidget = useCallback(() => {
    setIsChatOpen(false);
  }, []);

  const openMobileReportSheet = useCallback(() => {
    setIsMobileReportSheetOpen(true);
  }, []);

  const closeMobileReportSheet = useCallback(() => {
    setIsMobileReportSheetOpen(false);
  }, []);

  // Cek sesi awal ke backend (GET /api/v1/auth/me) memakai cookie HttpOnly jbl_session
  useEffect(() => {
    let active = true;
    clearLegacyStoredAuth();

    fetchCurrentUser()
      .then((profile) => {
        if (!active) return;
        if (profile) {
          setUser(mapBackendUserToAuthUser(profile));
          setIsAuthenticated(true);
        } else {
          setUser(DEFAULT_STAFF_USER);
          setIsAuthenticated(false);
        }
      })
      .finally(() => {
        if (active) setIsAuthChecking(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // Tangani 401 global dari interceptor Axios: bersihkan sesi & arahkan ke /login melalui guard
  useEffect(() => {
    const handleUnauthorized = (event: Event): void => {
      const detail = (event as CustomEvent<ApiErrorShape>).detail;
      clearLegacyStoredAuth();
      setIsAuthenticated((wasAuthenticated) => {
        if (wasAuthenticated) {
          pushToast(
            'error',
            'Sesi login berakhir',
            detail?.message || 'Silakan masuk kembali untuk melanjutkan.'
          );
        }
        return false;
      });
      setUser(DEFAULT_STAFF_USER);
      setIsMobileReportSheetOpen(false);
      setOrders([]);
      setOrdersTotalCount(0);
      setPickupQueue([]);
      setAiInbox([]);
    };

    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, [pushToast]);

  const refreshPickupQueue = useCallback(async () => {
    try {
      const items = await fetchPickupQueue();
      setPickupQueue(items);
    } catch {
      // Abaikan gangguan jaringan sementara agar daftar saat ini tetap tampil
    }
  }, []);

  const refreshAiInbox = useCallback(async () => {
    try {
      const items = await fetchChatInbox();
      setAiInbox(items);
    } catch {
      // Abaikan gangguan jaringan sementara agar kotak masuk saat ini tetap tampil
    }
  }, []);

  const refreshOrders = useCallback(async () => {
    try {
      const { items, meta } = await fetchOrdersWithMeta({ page: 1, limit: 50 });
      const mapped = items.map(mapBackendOrderToRecord);
      setOrders(mapped);
      setOrdersTotalCount(meta.total);
    } catch {
      // Biarkan daftar saat ini tetap tampil bila backend sedang offline
    }
  }, []);

  // Muat & sinkronkan pesanan, antrean pick-up, dan kotak masuk chat HANYA saat terautentikasi
  useEffect(() => {
    if (!isAuthenticated) {
      setOrders([]);
      setOrdersTotalCount(0);
      setPickupQueue([]);
      setAiInbox([]);
      return;
    }

    let active = true;
    let lastRefreshAt = 0;

    const loadAllOperationalData = async (): Promise<void> => {
      const now = Date.now();
      if (now - lastRefreshAt < SYNC_FOCUS_MIN_GAP_MS) return;
      lastRefreshAt = now;

      const [ordersRes, pickupsRes, inboxRes] = await Promise.allSettled([
        fetchOrdersWithMeta({ page: 1, limit: 50 }),
        fetchPickupQueue(),
        fetchChatInbox(),
      ]);

      if (!active) return;
      if (ordersRes.status === 'fulfilled') {
        setOrders(ordersRes.value.items.map(mapBackendOrderToRecord));
        setOrdersTotalCount(ordersRes.value.meta.total);
      }
      if (pickupsRes.status === 'fulfilled') {
        setPickupQueue(pickupsRes.value);
      }
      if (inboxRes.status === 'fulfilled') {
        setAiInbox(inboxRes.value);
      }
    };

    const syncQueuesOnly = async (): Promise<void> => {
      if (document.hidden) return;
      const [pickupsRes, inboxRes] = await Promise.allSettled([
        fetchPickupQueue(),
        fetchChatInbox(),
      ]);
      if (!active) return;
      if (pickupsRes.status === 'fulfilled') {
        setPickupQueue(pickupsRes.value);
      }
      if (inboxRes.status === 'fulfilled') {
        setAiInbox(inboxRes.value);
      }
    };

    void loadAllOperationalData();

    const intervalId = window.setInterval(() => {
      void syncQueuesOnly();
    }, SYNC_POLL_INTERVAL_MS);

    const handleVisibilityOrFocus = (): void => {
      if (!document.hidden) {
        void loadAllOperationalData();
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [isAuthenticated]);

  const login = useCallback(async (email: string, password: string, remember: boolean): Promise<AuthUser> => {
    const { user: backendUser } = await loginAccount(email, password, remember);
    const mapped = mapBackendUserToAuthUser(backendUser);
    setUser(mapped);
    setIsAuthenticated(true);
    return mapped;
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    await logoutAccount();
    clearLegacyStoredAuth();
    setUser(DEFAULT_STAFF_USER);
    setIsAuthenticated(false);
    setIsMobileReportSheetOpen(false);
    setOrders([]);
    setOrdersTotalCount(0);
    setPickupQueue([]);
    setAiInbox([]);
  }, []);

  const addOrder = useCallback((order: OrderRecord) => {
    setOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
    setOrdersTotalCount((prev) => prev + 1);
  }, []);

  const syncOrderRecord = useCallback((updated: OrderRecord) => {
    setOrders((prev) => {
      const exists = prev.some((o) => o.id === updated.id || o.orderCode === updated.orderCode);
      if (!exists) return [updated, ...prev];
      return prev.map((o) =>
        o.id === updated.id || o.orderCode === updated.orderCode ? updated : o
      );
    });
  }, []);

  const updateOrderStatus = useCallback((orderId: string, status: UiOrderStatus) => {
    setOrders((prev) =>
      prev.map((order) =>
        order.id === orderId || order.orderCode === orderId ? { ...order, status } : order
      )
    );
  }, []);

  const markOrderPaid = useCallback((orderId: string, method: PaymentMethod) => {
    setOrders((prev) =>
      prev.map((order) =>
        order.id === orderId || order.orderCode === orderId
          ? {
              ...order,
              paymentStatus: 'PAID',
              paymentMethod: method,
              amountPaid: order.totalPrice,
              amountDue: 0,
              cashReceived: order.totalPrice,
              changeAmount: 0,
            }
          : order
      )
    );
  }, []);

  const addPickupQueueItem = useCallback(
    async (payload: CreatePickupRequestPayload): Promise<PickupQueueItem> => {
      const created = await createPickupRequest(payload);
      setPickupQueue((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
      return created;
    },
    []
  );

  const completePickupItem = useCallback(
    async (pickupId: string): Promise<void> => {
      await deletePickupRequest(pickupId);
      setPickupQueue((prev) => prev.filter((item) => item.id !== pickupId));
    },
    []
  );

  const updatePickupStatus = useCallback(
    async (pickupId: string, status: PickupQueueStatus): Promise<void> => {
      let previousStatus: PickupQueueStatus | null = null;
      setPickupQueue((prev) =>
        prev.map((item) => {
          if (item.id === pickupId) {
            previousStatus = item.status;
            return { ...item, status };
          }
          return item;
        })
      );

      try {
        const updated = await patchPickupStatus(pickupId, status);
        setPickupQueue((prev) =>
          prev.map((item) => (item.id === pickupId ? updated : item))
        );
      } catch (err) {
        if (previousStatus) {
          setPickupQueue((prev) =>
            prev.map((item) =>
              item.id === pickupId ? { ...item, status: previousStatus as PickupQueueStatus } : item
            )
          );
        }
        const apiErr = err as ApiErrorShape;
        pushToast(
          'error',
          'Gagal memperbarui status jemput',
          apiErr?.message || 'Periksa koneksi internet Anda lalu coba lagi.'
        );
        throw err;
      }
    },
    [pushToast]
  );

  const replaceThreadInInbox = useCallback((updated: AiInboxMessage) => {
    setAiInbox((prev) => {
      const exists = prev.some((item) => item.id === updated.id || item.sessionId === updated.sessionId);
      if (!exists) return [updated, ...prev];
      return prev.map((item) =>
        item.id === updated.id || item.sessionId === updated.sessionId ? updated : item
      );
    });
  }, []);

  const updateAiInboxStatus = useCallback(
    async (inboxId: string, status: AiInboxStatus): Promise<void> => {
      try {
        const updated = await patchChatInbox(inboxId, { status });
        replaceThreadInInbox(updated);
      } catch (err) {
        const apiErr = err as ApiErrorShape;
        pushToast(
          'error',
          'Gagal memperbarui status percakapan',
          apiErr?.message || 'Coba ulangi beberapa saat lagi.'
        );
        throw err;
      }
    },
    [pushToast, replaceThreadInInbox]
  );

  const markOwnerNotified = useCallback(
    async (inboxId: string): Promise<void> => {
      try {
        const updated = await patchChatInbox(inboxId, { owner_notified: true });
        replaceThreadInInbox(updated);
      } catch (err) {
        const apiErr = err as ApiErrorShape;
        pushToast(
          'error',
          'Gagal mencatat laporan ke Owner',
          apiErr?.message || 'Coba ulangi beberapa saat lagi.'
        );
        throw err;
      }
    },
    [pushToast, replaceThreadInInbox]
  );

  const sendAdminReplyToChat = useCallback(
    async (inboxId: string, replyText: string): Promise<boolean> => {
      const trimmed = replyText.trim();
      if (!trimmed) return false;
      try {
        const updated = await replyChatInbox(inboxId, trimmed);
        replaceThreadInInbox(updated);
        return true;
      } catch (err) {
        const apiErr = err as ApiErrorShape;
        pushToast(
          'error',
          'Gagal mengirim balasan',
          apiErr?.message || 'Koneksi ke server terganggu. Coba kirim ulang.'
        );
        return false;
      }
    },
    [pushToast, replaceThreadInInbox]
  );

  const toggleChatAi = useCallback(
    async (inboxId: string, enabled?: boolean): Promise<void> => {
      const target = aiInbox.find((item) => item.id === inboxId || item.sessionId === inboxId);
      const nextEnabled =
        typeof enabled === 'boolean' ? enabled : !(target?.aiEnabled ?? true);

      try {
        const updated = await patchChatInbox(inboxId, { ai_enabled: nextEnabled });
        replaceThreadInInbox(updated);
      } catch (err) {
        const apiErr = err as ApiErrorShape;
        pushToast(
          'error',
          'Gagal mengubah status Asisten AI',
          apiErr?.message || 'Periksa koneksi internet Anda lalu coba lagi.'
        );
        throw err;
      }
    },
    [aiInbox, pushToast, replaceThreadInInbox]
  );

  const markAdminInboxRead = useCallback(
    async (inboxId: string): Promise<void> => {
      setAiInbox((prev) =>
        prev.map((item) =>
          item.id === inboxId || item.sessionId === inboxId ? { ...item, unreadByAdmin: 0 } : item
        )
      );
      try {
        const updated = await patchChatInbox(inboxId, { mark_read: true });
        replaceThreadInInbox(updated);
      } catch {
        // Biarkan non-blokir bila mark-read gagal sementara
      }
    },
    [replaceThreadInInbox]
  );

  const addChatHistory = useCallback((item: ChatParserHistoryItem) => {
    setChatHistory((prev) => [item, ...prev].slice(0, 10));
  }, []);

  return (
    <AppContext.Provider
      value={{
        user,
        isAuthenticated,
        isAuthChecking,
        login,
        logout,
        orders,
        ordersTotalCount,
        refreshOrders,
        addOrder,
        syncOrderRecord,
        updateOrderStatus,
        markOrderPaid,
        pickupQueue,
        refreshPickupQueue,
        addPickupQueueItem,
        updatePickupStatus,
        completePickupItem,
        aiInbox,
        refreshAiInbox,
        updateAiInboxStatus,
        markOwnerNotified,
        sendAdminReplyToChat,
        toggleChatAi,
        markAdminInboxRead,
        isChatOpen,
        openChatWidget,
        closeChatWidget,
        isMobileReportSheetOpen,
        openMobileReportSheet,
        closeMobileReportSheet,
        chatHistory,
        addChatHistory,
        toasts,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp harus dipanggil di dalam AppProvider.');
  }
  return ctx;
}
