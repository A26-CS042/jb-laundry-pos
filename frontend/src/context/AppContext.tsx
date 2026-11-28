import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  AuthUser,
  ChatParserHistoryItem,
  CreatedOrderData,
  OrderRecord,
  PaymentMethod,
  ToastItem,
  ToastType,
  UiOrderStatus,
  UserRole,
} from '../types/pos';
import { fetchOrdersList } from '../services/posApi';
import { formatCompletionEstimate, formatIndonesianDateInfo, formatWeightId } from '../utils/format';

const USER_STORAGE_KEY = 'jb_laundry_user';

const DEFAULT_STAFF_USER: AuthUser = {
  name: 'Dewi Lestari',
  initials: 'DL',
  username: 'dewi.kasir',
  role: 'STAFF',
  shiftLabel: 'Shift Siang',
};

const DEFAULT_OWNER_USER: AuthUser = {
  name: 'Hadi Saputra',
  initials: 'HS',
  username: 'hadi.pemilik',
  role: 'OWNER',
  shiftLabel: 'Pemilik',
};

const INITIAL_ORDERS: OrderRecord[] = [
  {
    id: 'JBL-241126-014',
    orderCode: 'JBL-241126-014',
    customerName: 'Budi Santoso',
    customerPhone: '081200000001',
    orderSource: 'WALK_IN',
    serviceSummary: 'Express · 4,7 kg + Bed Cover',
    serviceTab: 'KILOAN',
    washModeLabel: 'Cuci + Setrika Lengkap',
    packageLabel: 'Express 24 jam',
    weightKg: 4.7,
    pricePerKg: 15000,
    rawKiloanPrice: 70500,
    selectedSatuan: [
      {
        item: { id: 'bed-cover', name: 'Bed Cover', price: 45000 },
        quantity: 1,
        subtotal: 45000,
      },
    ],
    subtotalRaw: 115500,
    roundingDelta: -500,
    totalPrice: 115000,
    paymentStatus: 'PAID',
    paymentMethod: 'CASH',
    cashReceived: 150000,
    changeAmount: 35000,
    status: 'RECEIVED',
    createdAtLabel: 'Selasa, 24 Nov 2026 · 14.10',
    estimateDateLabel: 'Rabu, 25 Nov 2026',
    estimateTimeLabel: 'pukul 14.30 WIB',
    estimateShortLabel: '25 Nov · 14.30',
    cashierName: 'Dewi Lestari',
    notes: 'Kemeja biru ada noda tinta di saku kiri. Tanpa pemutih.',
  },
  {
    id: 'JBL-241126-013',
    orderCode: 'JBL-241126-013',
    customerName: 'Ibu Rina Wulandari',
    customerPhone: '081200000002',
    pickupAddress: 'Jl. Swadaya Raya No. 12, Duren Sawit — rumah pagar hijau',
    orderSource: 'WHATSAPP',
    serviceSummary: 'Reguler · ± 6 kg + Bed Cover',
    serviceTab: 'KILOAN',
    washModeLabel: 'Cuci + Setrika Lengkap',
    packageLabel: 'Reguler 3 hari',
    weightKg: 6,
    pricePerKg: 12000,
    rawKiloanPrice: 72000,
    selectedSatuan: [
      {
        item: { id: 'bed-cover', name: 'Bed Cover', price: 45000 },
        quantity: 1,
        subtotal: 45000,
      },
    ],
    subtotalRaw: 117000,
    roundingDelta: 0,
    totalPrice: 117000,
    paymentStatus: 'UNPAID',
    paymentMethod: null,
    cashReceived: 0,
    changeAmount: 0,
    status: 'RECEIVED',
    createdAtLabel: 'Selasa, 24 Nov 2026 · 13.45',
    estimateDateLabel: 'Sabtu, 28 Nov 2026',
    estimateTimeLabel: 'pukul 09.00 WIB',
    estimateShortLabel: '28 Nov · 09.00',
    cashierName: 'Dewi Lestari',
    notes: 'Kemeja putih ada noda kopi, pisahkan dari cucian lain.',
  },
  {
    id: 'JBL-241126-012',
    orderCode: 'JBL-241126-012',
    customerName: 'Andi Pratama',
    customerPhone: '081300000003',
    orderSource: 'WALK_IN',
    serviceSummary: 'Satuan · Jas ×1, Kemeja ×3',
    serviceTab: 'SATUAN',
    washModeLabel: 'Pesanan Satuan',
    packageLabel: 'Reguler 3 hari',
    weightKg: 0,
    pricePerKg: 0,
    rawKiloanPrice: 0,
    selectedSatuan: [
      { item: { id: 'jas', name: 'Jas', price: 35000 }, quantity: 1, subtotal: 35000 },
      { item: { id: 'kemeja', name: 'Kemeja', price: 15000 }, quantity: 3, subtotal: 45000 },
    ],
    subtotalRaw: 80000,
    roundingDelta: 0,
    totalPrice: 80000,
    paymentStatus: 'PAID',
    paymentMethod: 'QRIS',
    cashReceived: 80000,
    changeAmount: 0,
    status: 'WASHING',
    createdAtLabel: 'Selasa, 24 Nov 2026 · 11.20',
    estimateDateLabel: 'Jumat, 27 Nov 2026',
    estimateTimeLabel: 'pukul 16.00 WIB',
    estimateShortLabel: '27 Nov · 16.00',
    cashierName: 'Dewi Lestari',
    notes: 'Jas gunakan hanger.',
  },
  {
    id: 'JBL-231126-009',
    orderCode: 'JBL-231126-009',
    customerName: 'Siti Rahmawati',
    customerPhone: '081500000004',
    orderSource: 'WALK_IN',
    serviceSummary: 'Kilat · Setrika saja · 3,2 kg',
    serviceTab: 'KILOAN',
    washModeLabel: 'Setrika Saja',
    packageLabel: 'Kilat 12 jam',
    weightKg: 3.2,
    pricePerKg: 10000,
    rawKiloanPrice: 32000,
    selectedSatuan: [],
    subtotalRaw: 32000,
    roundingDelta: 0,
    totalPrice: 32000,
    paymentStatus: 'UNPAID',
    paymentMethod: null,
    cashReceived: 0,
    changeAmount: 0,
    status: 'IRONING',
    createdAtLabel: 'Senin, 23 Nov 2026 · 08.15',
    estimateDateLabel: 'Selasa, 24 Nov 2026',
    estimateTimeLabel: 'pukul 20.00 WIB',
    estimateShortLabel: '24 Nov · 20.00',
    cashierName: 'Dewi Lestari',
    notes: 'Lipat rapi tanpa pewangi.',
  },
  {
    id: 'JBL-231126-007',
    orderCode: 'JBL-231126-007',
    customerName: 'Hendra Gunawan',
    customerPhone: '081700000005',
    orderSource: 'WALK_IN',
    serviceSummary: 'Reguler · Cuci Saja · 5,5 kg',
    serviceTab: 'KILOAN',
    washModeLabel: 'Cuci Saja',
    packageLabel: 'Reguler 3 hari',
    weightKg: 5.5,
    pricePerKg: 7000,
    rawKiloanPrice: 38500,
    selectedSatuan: [],
    subtotalRaw: 38500,
    roundingDelta: -500,
    totalPrice: 38000,
    paymentStatus: 'UNPAID',
    paymentMethod: null,
    cashReceived: 0,
    changeAmount: 0,
    status: 'READY_PICKUP',
    createdAtLabel: 'Minggu, 22 Nov 2026 · 16.40',
    estimateDateLabel: 'Selasa, 24 Nov 2026',
    estimateTimeLabel: 'pukul 17.00 WIB',
    estimateShortLabel: '24 Nov · 17.00',
    cashierName: 'Dewi Lestari',
    notes: '',
  },
  {
    id: 'JBL-221126-011',
    orderCode: 'JBL-221126-011',
    customerName: 'Dewi Anggraini',
    customerPhone: '081800000006',
    pickupAddress: 'Jl. Pendidikan Raya No. 8, Duren Sawit',
    orderSource: 'WHATSAPP',
    serviceSummary: 'Satuan · Sepatu ×2',
    serviceTab: 'SATUAN',
    washModeLabel: 'Pesanan Satuan',
    packageLabel: 'Reguler 3 hari',
    weightKg: 0,
    pricePerKg: 0,
    rawKiloanPrice: 0,
    selectedSatuan: [
      { item: { id: 'sepatu', name: 'Sepatu', price: 45000 }, quantity: 2, subtotal: 90000 },
    ],
    subtotalRaw: 90000,
    roundingDelta: 0,
    totalPrice: 90000,
    paymentStatus: 'PAID',
    paymentMethod: 'BCA_TRANSFER',
    cashReceived: 90000,
    changeAmount: 0,
    status: 'READY_DELIVERY',
    createdAtLabel: 'Sabtu, 21 Nov 2026 · 10.30',
    estimateDateLabel: 'Selasa, 24 Nov 2026',
    estimateTimeLabel: 'pukul 16.00 WIB',
    estimateShortLabel: '24 Nov · 16.00',
    cashierName: 'Dewi Lestari',
    notes: 'Sepatu sneakers putih.',
  },
  {
    id: 'JBL-221126-006',
    orderCode: 'JBL-221126-006',
    customerName: 'Joko Susilo',
    customerPhone: '081900000007',
    orderSource: 'WALK_IN',
    serviceSummary: 'Reguler · Cuci + Setrika · 8,0 kg',
    serviceTab: 'KILOAN',
    washModeLabel: 'Cuci + Setrika Lengkap',
    packageLabel: 'Reguler 3 hari',
    weightKg: 8,
    pricePerKg: 12000,
    rawKiloanPrice: 96000,
    selectedSatuan: [],
    subtotalRaw: 96000,
    roundingDelta: 0,
    totalPrice: 96000,
    paymentStatus: 'PAID',
    paymentMethod: 'CASH',
    cashReceived: 100000,
    changeAmount: 4000,
    status: 'COMPLETED',
    createdAtLabel: 'Sabtu, 21 Nov 2026 · 09.15',
    estimateDateLabel: 'Selasa, 24 Nov 2026',
    estimateTimeLabel: 'pukul 09.00 WIB',
    estimateShortLabel: 'Diambil 24 Nov',
    cashierName: 'Dewi Lestari',
    notes: '',
  },
  {
    id: 'JBL-211126-004',
    orderCode: 'JBL-211126-004',
    customerName: 'Mega Puspita',
    customerPhone: '081299990008',
    pickupAddress: 'Komplek Billy Moon Blok H3, Duren Sawit',
    orderSource: 'WHATSAPP',
    serviceSummary: 'Satuan · Gorden ×2, Sprei ×1',
    serviceTab: 'SATUAN',
    washModeLabel: 'Pesanan Satuan',
    packageLabel: 'Reguler 3 hari',
    weightKg: 0,
    pricePerKg: 0,
    rawKiloanPrice: 0,
    selectedSatuan: [
      { item: { id: 'gorden', name: 'Gorden', price: 35000 }, quantity: 2, subtotal: 70000 },
      { item: { id: 'sprei', name: 'Sprei', price: 20000 }, quantity: 1, subtotal: 20000 },
    ],
    subtotalRaw: 90000,
    roundingDelta: 0,
    totalPrice: 90000,
    paymentStatus: 'PAID',
    paymentMethod: 'QRIS',
    cashReceived: 90000,
    changeAmount: 0,
    status: 'COMPLETED',
    createdAtLabel: 'Jumat, 20 Nov 2026 · 15.05',
    estimateDateLabel: 'Senin, 23 Nov 2026',
    estimateTimeLabel: 'pukul 15.00 WIB',
    estimateShortLabel: 'Diantar 23 Nov',
    cashierName: 'Dewi Lestari',
    notes: '',
  },
];

const INITIAL_CHAT_HISTORY: ChatParserHistoryItem[] = [
  {
    id: 'chat-1',
    initials: 'AP',
    customerName: 'Andi Pratama',
    customerPhone: '081300000003',
    intent: 'TANYA_STATUS',
    timeLabel: '18.05',
    rawText: 'Halo kak, atas nama Andi Pratama mau tanya apakah jas dan kemeja saya sudah selesai?',
  },
  {
    id: 'chat-2',
    initials: 'SR',
    customerName: 'Siti Rahmawati',
    customerPhone: '081500000004',
    intent: 'PEMESANAN',
    timeLabel: '16.20',
    rawText: 'Kak mau pesan setrika saja kilat sekitar 3,2 kg, saya antar ke outlet sore ini ya.',
  },
  {
    id: 'chat-3',
    initials: 'HG',
    customerName: 'Hendra Gunawan',
    customerPhone: '081700000005',
    intent: 'KELUHAN',
    timeLabel: '11.47',
    rawText: 'Permisi kak, kemarin kemeja putih saya masih ada sedikit noda di kerah, bisa dicek ulang?',
  },
];

function mapBackendOrderToRecord(o: CreatedOrderData): OrderRecord {
  const created = new Date(o.created_at);
  const dateInfo = formatIndonesianDateInfo(created);
  const estDate = o.estimated_completion_at ? new Date(o.estimated_completion_at) : new Date(created.getTime() + 24 * 3600 * 1000);
  const est = formatCompletionEstimate(estDate, 0);

  let status: UiOrderStatus = 'RECEIVED';
  if (o.order_status === 'PROCESSING') status = 'WASHING';
  else if (o.order_status === 'READY') status = o.order_source === 'WHATSAPP' ? 'READY_DELIVERY' : 'READY_PICKUP';
  else if (o.order_status === 'COMPLETED') status = 'COMPLETED';

  const serviceSummary =
    o.clothing_type === 'SATUAN'
      ? 'Satuan · Sesuai rincian nota'
      : `${o.laundry_type === 'KHUSUS' ? 'Setrika Saja' : o.laundry_type} · ${formatWeightId(Number(o.weight_kg))} kg`;

  return {
    id: o.id,
    orderCode: o.order_code,
    customerName: o.customer_name,
    customerPhone: o.customer_phone,
    pickupAddress: o.pickup_address,
    orderSource: o.order_source || 'WALK_IN',
    serviceSummary,
    serviceTab: o.clothing_type === 'SATUAN' ? 'SATUAN' : 'KILOAN',
    washModeLabel: o.laundry_type === 'KHUSUS' ? 'Setrika Saja' : 'Cuci Laundry',
    packageLabel: o.laundry_type,
    weightKg: Number(o.weight_kg) || 0,
    pricePerKg: o.price_per_kg || 0,
    rawKiloanPrice: o.kiloan_subtotal || 0,
    selectedSatuan: [],
    subtotalRaw: o.total_price,
    roundingDelta: 0,
    totalPrice: o.total_price,
    paymentStatus: o.payment_status,
    paymentMethod: o.payment_status === 'PAID' ? 'CASH' : null,
    cashReceived: o.amount_paid || 0,
    changeAmount: 0,
    status,
    createdAtLabel: `${dateInfo.shortDate} · ${dateInfo.timeWib.replace(' WIB', '')}`,
    estimateDateLabel: est.dateLabel,
    estimateTimeLabel: est.timeLabel,
    estimateShortLabel: est.dateLabel.split(', ')[1] || est.dateLabel,
    cashierName: 'Dewi Lestari',
    notes: '',
  };
}

interface AppContextValue {
  user: AuthUser;
  login: (role: UserRole, username: string, remember: boolean) => void;
  logout: () => void;
  orders: OrderRecord[];
  addOrder: (order: OrderRecord) => void;
  updateOrderStatus: (orderId: string, status: UiOrderStatus) => void;
  markOrderPaid: (orderId: string, method: PaymentMethod) => void;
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

export function AppProvider({ children }: { children: React.ReactNode }): JSX.Element {
  const [user, setUser] = useState<AuthUser>(() => {
    try {
      const saved = localStorage.getItem(USER_STORAGE_KEY);
      if (saved) {
        return JSON.parse(saved) as AuthUser;
      }
    } catch {
      // Abaikan error localStorage
    }
    return DEFAULT_STAFF_USER;
  });

  const [orders, setOrders] = useState<OrderRecord[]>(INITIAL_ORDERS);
  const [chatHistory, setChatHistory] = useState<ChatParserHistoryItem[]>(INITIAL_CHAT_HISTORY);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((type: ToastType, title: string, description?: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, title, description }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    let active = true;
    fetchOrdersList(50).then((backendOrders) => {
      if (!active || !backendOrders || backendOrders.length === 0) return;
      const mapped = backendOrders.map(mapBackendOrderToRecord);
      setOrders((prev) => {
        const seen = new Set(mapped.map((m) => m.orderCode));
        const remaining = prev.filter((p) => !seen.has(p.orderCode));
        return [...mapped, ...remaining];
      });
    });
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback((role: UserRole, username: string, remember: boolean) => {
    const trimmed = username.trim();
    const base = role === 'OWNER' ? DEFAULT_OWNER_USER : DEFAULT_STAFF_USER;
    const isDefault =
      !trimmed ||
      trimmed.toLowerCase() === base.username ||
      trimmed.toLowerCase().includes(role === 'OWNER' ? 'hadi' : 'dewi');

    const nextUser: AuthUser = isDefault
      ? base
      : {
          name: trimmed
            .split(/[@._\s]+/)[0]
            .replace(/^\w/, (c) => c.toUpperCase()),
          initials: getInitials(trimmed),
          username: trimmed,
          role,
          shiftLabel: role === 'OWNER' ? 'Pemilik' : 'Kasir · Shift Siang',
        };

    setUser(nextUser);
    if (remember) {
      try {
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(nextUser));
      } catch {
        // Abaikan error localStorage
      }
    }
  }, []);

  const logout = useCallback(() => {
    try {
      localStorage.removeItem(USER_STORAGE_KEY);
    } catch {
      // Abaikan error localStorage
    }
    setUser(DEFAULT_STAFF_USER);
  }, []);

  const addOrder = useCallback((order: OrderRecord) => {
    setOrders((prev) => [order, ...prev]);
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
              cashReceived: order.totalPrice,
              changeAmount: 0,
            }
          : order
      )
    );
  }, []);

  const addChatHistory = useCallback((item: ChatParserHistoryItem) => {
    setChatHistory((prev) => [item, ...prev].slice(0, 10));
  }, []);

  return (
    <AppContext.Provider
      value={{
        user,
        login,
        logout,
        orders,
        addOrder,
        updateOrderStatus,
        markOrderPaid,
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
