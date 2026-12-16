import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  AiInboxMessage,
  AiInboxStatus,
  AiIntentType,
  AuthUser,
  BackendOrderStatus,
  ChatParserHistoryItem,
  CreatedOrderData,
  LiveChatThreadMessage,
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
  fetchCurrentUser,
  fetchOrdersWithMeta,
  loginAccount,
  logoutAccount,
} from '../services/posApi';
import { ApiErrorShape, UNAUTHORIZED_EVENT } from '../lib/axios';
import { formatCompletionEstimate, formatIndonesianDateInfo, formatWeightId } from '../utils/format';
import { getSavedOrderCashier } from '../utils/orderCashierStore';

const USER_STORAGE_KEY = 'jb_laundry_user';
const LIVE_CHAT_STORAGE_KEY = 'jb_laundry_live_chats_v1';
const PICKUP_QUEUE_STORAGE_KEY = 'jb_laundry_pickup_queue_v1';

const LEGACY_DUMMY_PICKUP_IDS = new Set(['pickup-014', 'pickup-015', 'pickup-016']);
const LEGACY_DUMMY_INBOX_IDS = new Set(['inbox-1', 'inbox-2', 'inbox-3', 'inbox-4', 'inbox-5']);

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
    customSatuanPrice: o.satuan_price || 0,
    selectedSatuan: [],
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

export interface SendCustomerChatParams {
  sessionId: string;
  customerName: string;
  text: string;
  intent: AiIntentType;
  confidence: number;
  isFallback?: boolean;
  botReply?: LiveChatThreadMessage;
  routeLabel?: string;
  suggestedReply?: string;
  timeLabel: string;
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
  addPickupQueueItem: (item: PickupQueueItem) => void;
  updatePickupStatus: (pickupId: string, status: PickupQueueStatus) => void;
  completePickupItem: (pickupId: string) => void;
  aiInbox: AiInboxMessage[];
  addAiInboxMessage: (item: AiInboxMessage) => void;
  updateAiInboxStatus: (inboxId: string, status: AiInboxStatus) => void;
  markOwnerNotified: (inboxId: string) => void;
  sendCustomerChatMessage: (params: SendCustomerChatParams) => void;
  sendAdminReplyToChat: (inboxId: string, replyText: string) => void;
  toggleChatAi: (inboxId: string, enabled?: boolean) => void;
  markAdminInboxRead: (inboxId: string) => void;
  markCustomerChatRead: (sessionId: string) => void;
  resetCustomerChatThread: (sessionId: string) => void;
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
  } catch {
    // Abaikan error storage
  }
}

function readStoredArray<T>(key: string, fallback: T[]): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed as T[];
      }
    }
  } catch {
    // Abaikan error localStorage
  }
  return fallback;
}

function writeStoredArray<T>(key: string, value: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Abaikan error localStorage
  }
}

export function AppProvider({ children }: { children: React.ReactNode }): JSX.Element {
  const [user, setUser] = useState<AuthUser>(DEFAULT_STAFF_USER);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);
  const [isChatOpen, setIsChatOpen] = useState<boolean>(false);
  const [isMobileReportSheetOpen, setIsMobileReportSheetOpen] = useState<boolean>(false);

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [ordersTotalCount, setOrdersTotalCount] = useState<number>(0);
  const [pickupQueue, setPickupQueue] = useState<PickupQueueItem[]>(() => {
    const stored = readStoredArray<PickupQueueItem>(PICKUP_QUEUE_STORAGE_KEY, []);
    return stored.filter((item) => !LEGACY_DUMMY_PICKUP_IDS.has(item.id));
  });
  const [aiInbox, setAiInbox] = useState<AiInboxMessage[]>(() => {
    const stored = readStoredArray<AiInboxMessage>(LIVE_CHAT_STORAGE_KEY, []);
    const filtered = stored.filter(
      (item) => !LEGACY_DUMMY_INBOX_IDS.has(item.id) && item.source === 'WEB_CHAT'
    );
    if (filtered.length !== stored.length) {
      writeStoredArray(LIVE_CHAT_STORAGE_KEY, filtered);
    }
    return filtered;
  });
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
    };

    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, [pushToast]);

  // Sinkronisasi real-time antar tab browser untuk chat pelanggan <-> admin & antrean pick-up
  useEffect(() => {
    const handleStorageChange = (event: StorageEvent): void => {
      if (event.key === LIVE_CHAT_STORAGE_KEY && event.newValue) {
        try {
          const parsed = JSON.parse(event.newValue);
          if (Array.isArray(parsed)) {
            setAiInbox(
              (parsed as AiInboxMessage[]).filter(
                (item) => !LEGACY_DUMMY_INBOX_IDS.has(item.id) && item.source === 'WEB_CHAT'
              )
            );
          }
        } catch {
          // Abaikan JSON invalid
        }
      } else if (event.key === PICKUP_QUEUE_STORAGE_KEY && event.newValue) {
        try {
          const parsed = JSON.parse(event.newValue);
          if (Array.isArray(parsed)) {
            setPickupQueue(parsed as PickupQueueItem[]);
          }
        } catch {
          // Abaikan JSON invalid
        }
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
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

  // Muat daftar pesanan HANYA setelah sesi login terverifikasi (mencegah 401 saat mount publik)
  useEffect(() => {
    if (!isAuthenticated) {
      setOrders([]);
      setOrdersTotalCount(0);
      return;
    }

    let active = true;
    fetchOrdersWithMeta({ page: 1, limit: 50 })
      .then(({ items, meta }) => {
        if (!active) return;
        setOrders(items.map(mapBackendOrderToRecord));
        setOrdersTotalCount(meta.total);
      })
      .catch(() => {
        // Biarkan daftar pesanan kosong / sesuai kondisi saat ini bila backend belum terjangkau
      });

    return () => {
      active = false;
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

  const addPickupQueueItem = useCallback((item: PickupQueueItem) => {
    setPickupQueue((prev) => {
      const next = [item, ...prev];
      writeStoredArray(PICKUP_QUEUE_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const completePickupItem = useCallback((pickupId: string) => {
    setPickupQueue((prev) => {
      const next = prev.filter((item) => item.id !== pickupId);
      writeStoredArray(PICKUP_QUEUE_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const updatePickupStatus = useCallback((pickupId: string, status: PickupQueueStatus) => {
    setPickupQueue((prev) => {
      const next = prev.map((item) =>
        item.id === pickupId ? { ...item, status } : item
      );
      writeStoredArray(PICKUP_QUEUE_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const addAiInboxMessage = useCallback((item: AiInboxMessage) => {
    setAiInbox((prev) => {
      const next = [item, ...prev];
      writeStoredArray(LIVE_CHAT_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const updateAiInboxStatus = useCallback((inboxId: string, status: AiInboxStatus) => {
    setAiInbox((prev) => {
      const next = prev.map((item) => (item.id === inboxId ? { ...item, status } : item));
      writeStoredArray(LIVE_CHAT_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const markOwnerNotified = useCallback((inboxId: string) => {
    setAiInbox((prev) => {
      const next = prev.map((item) =>
        item.id === inboxId ? { ...item, ownerNotified: true } : item
      );
      writeStoredArray(LIVE_CHAT_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const sendCustomerChatMessage = useCallback((params: SendCustomerChatParams) => {
    const cleanName = params.customerName.trim() || 'Pelanggan Web';
    const customerMsg: LiveChatThreadMessage = {
      id: `cust-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      sender: 'customer',
      senderName: cleanName,
      text: params.text,
      timeLabel: params.timeLabel,
      state: 'sent',
    };

    setAiInbox((prev) => {
      const existing = prev.find((item) => item.sessionId === params.sessionId);
      let next: AiInboxMessage[];

      if (existing) {
        const baseMessages: LiveChatThreadMessage[] = existing.messages ?? [
          {
            id: `cust-init-${existing.id}`,
            sender: 'customer',
            senderName: existing.customerName,
            text: existing.rawText,
            timeLabel: existing.timeLabel,
            state: 'sent',
          },
        ];
        const appended = params.botReply
          ? [...baseMessages, customerMsg, params.botReply]
          : [...baseMessages, customerMsg];

        const updated: AiInboxMessage = {
          ...existing,
          customerName: cleanName,
          initials: getInitials(cleanName),
          timeLabel: params.timeLabel,
          rawText: params.text,
          intent: params.intent,
          confidence: params.confidence,
          isFallback: Boolean(params.isFallback),
          status: 'MENUNGGU_ADMIN',
          routeLabel: params.routeLabel ?? existing.routeLabel,
          suggestedReply: params.suggestedReply ?? existing.suggestedReply,
          messages: appended,
          aiEnabled: existing.aiEnabled ?? true,
          unreadByAdmin: (existing.unreadByAdmin ?? 0) + 1,
        };
        next = [updated, ...prev.filter((item) => item.id !== existing.id)];
      } else {
        const newThread: AiInboxMessage = {
          id: `webchat-${params.sessionId}`,
          initials: getInitials(cleanName),
          customerName: cleanName,
          customerPhone: '',
          timeLabel: params.timeLabel,
          rawText: params.text,
          intent: params.intent,
          confidence: params.confidence,
          isFallback: Boolean(params.isFallback),
          status: 'MENUNGGU_ADMIN',
          routeLabel: params.routeLabel ?? 'Web Chat Pelanggan -> Dibalas Admin di Web',
          suggestedReply: params.suggestedReply ?? '',
          source: 'WEB_CHAT',
          sessionId: params.sessionId,
          messages: params.botReply ? [customerMsg, params.botReply] : [customerMsg],
          aiEnabled: true,
          unreadByAdmin: 1,
          unreadByCustomer: 0,
        };
        next = [newThread, ...prev];
      }

      writeStoredArray(LIVE_CHAT_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const sendAdminReplyToChat = useCallback(
    (inboxId: string, replyText: string) => {
      const trimmed = replyText.trim();
      if (!trimmed) return;

      const now = new Date();
      const timeLabel = `${String(now.getHours()).padStart(2, '0')}.${String(now.getMinutes()).padStart(2, '0')}`;
      const adminMsg: LiveChatThreadMessage = {
        id: `admin-${now.getTime()}-${Math.random().toString(36).slice(2, 5)}`,
        sender: 'admin',
        senderName: user.name,
        senderRole: user.role,
        text: trimmed,
        timeLabel,
        state: 'text',
      };

      setAiInbox((prev) => {
        const next = prev.map((item) => {
          if (item.id !== inboxId) return item;
          const baseMessages: LiveChatThreadMessage[] = item.messages ?? [
            {
              id: `cust-init-${item.id}`,
              sender: 'customer',
              senderName: item.customerName,
              text: item.rawText,
              timeLabel: item.timeLabel,
              state: 'sent',
            },
          ];
          return {
            ...item,
            status: 'DIBALAS_ADMIN' as AiInboxStatus,
            aiEnabled: false,
            timeLabel,
            messages: [...baseMessages, adminMsg],
            unreadByAdmin: 0,
            unreadByCustomer: (item.unreadByCustomer ?? 0) + 1,
          };
        });
        writeStoredArray(LIVE_CHAT_STORAGE_KEY, next);
        return next;
      });
    },
    [user.name, user.role]
  );

  const toggleChatAi = useCallback((inboxId: string, enabled?: boolean) => {
    setAiInbox((prev) => {
      const next = prev.map((item) => {
        if (item.id !== inboxId) return item;
        const currentEnabled = item.aiEnabled ?? true;
        return {
          ...item,
          aiEnabled: typeof enabled === 'boolean' ? enabled : !currentEnabled,
        };
      });
      writeStoredArray(LIVE_CHAT_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const markAdminInboxRead = useCallback((inboxId: string) => {
    setAiInbox((prev) => {
      const target = prev.find((item) => item.id === inboxId);
      if (!target || !target.unreadByAdmin) return prev;
      const next = prev.map((item) =>
        item.id === inboxId ? { ...item, unreadByAdmin: 0 } : item
      );
      writeStoredArray(LIVE_CHAT_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const markCustomerChatRead = useCallback((sessionId: string) => {
    setAiInbox((prev) => {
      const target = prev.find((item) => item.sessionId === sessionId);
      if (!target || !target.unreadByCustomer) return prev;
      const next = prev.map((item) =>
        item.sessionId === sessionId ? { ...item, unreadByCustomer: 0 } : item
      );
      writeStoredArray(LIVE_CHAT_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const resetCustomerChatThread = useCallback((sessionId: string) => {
    // Biarkan riwayat percakapan tetap tersimpan di kotak masuk admin, hanya reset badge unread pelanggan
    setAiInbox((prev) => {
      const target = prev.find((item) => item.sessionId === sessionId);
      if (!target || !target.unreadByCustomer) return prev;
      const next = prev.map((item) =>
        item.sessionId === sessionId ? { ...item, unreadByCustomer: 0 } : item
      );
      writeStoredArray(LIVE_CHAT_STORAGE_KEY, next);
      return next;
    });
  }, []);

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
        addPickupQueueItem,
        updatePickupStatus,
        completePickupItem,
        aiInbox,
        addAiInboxMessage,
        updateAiInboxStatus,
        markOwnerNotified,
        sendCustomerChatMessage,
        sendAdminReplyToChat,
        toggleChatAi,
        markAdminInboxRead,
        markCustomerChatRead,
        resetCustomerChatThread,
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
