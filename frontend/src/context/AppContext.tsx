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
import { buildIntentAutoReply } from '../utils/pickupAi';

const USER_STORAGE_KEY = 'jb_laundry_user';
const LIVE_CHAT_STORAGE_KEY = 'jb_laundry_live_chats_v1';
const PICKUP_QUEUE_STORAGE_KEY = 'jb_laundry_pickup_queue_v1';

const DEFAULT_STAFF_USER: AuthUser = {
  name: 'Staf Kasir',
  initials: 'SK',
  email: 'kasir.demo@example.com',
  username: 'kasir.demo@example.com',
  role: 'STAFF',
  shiftLabel: 'Shift Aktif',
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
      : `${o.laundry_type === 'KHUSUS' ? 'Setrika Saja' : o.laundry_type} · ${formatWeightId(
          Number(o.weight_kg)
        )} kg${o.clothing_type === 'BIASA_SATUAN' ? ' + Satuan' : ''}${
          o.additional_service === 'TREATMENT' ? ' + Treatment' : ''
        }`;

  return {
    id: o.id,
    orderCode: o.order_code,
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
    cashierName: 'Kasir Outlet',
    notes: o.notes || '',
  };
}

const INITIAL_PICKUP_QUEUE: PickupQueueItem[] = [
  {
    id: 'pickup-014',
    orderCode: 'JBL-20261128-014',
    receivedTime: '18.40',
    customerName: 'Budi Santoso',
    customerPhone: '0812-0000-0001',
    locationType: 'POS_WISMA_SANI',
    pickupLocation: 'Pos Wisma Sani',
    bagType: 'TOTEBAG_JB',
    bagLabel: 'Totebag JB Laundry',
    checklist: [
      { id: 'kemeja', label: 'Kemeja', quantity: 2 },
      { id: 'kaos', label: 'Kaos', quantity: 5 },
      { id: 'celana-panjang', label: 'Celana Panjang', quantity: 2 },
      { id: 'celana-pendek', label: 'Celana Pendek', quantity: 1 },
      { id: 'handuk', label: 'Handuk', quantity: 1 },
      { id: 'daleman', label: 'Daleman', quantity: 3 },
      { id: 'kaos-kaki', label: 'Kaos Kaki', quantity: 2 },
    ],
    totalPieces: 16,
    detectedSatuan: [{ itemId: 'sprei', name: 'Sprei', price: 20000, quantity: 1 }],
    note: 'Ada 1 sprei, baju putih tolong dipisah ya, sudah ditaruh di pos Mas Darmin',
    aiTags: [
      { label: '1 Sprei', variant: 'info', kind: 'satuan' },
      { label: 'Pisah Baju Putih', variant: 'warning', kind: 'warning' },
    ],
    status: 'MENUNGGU_TIMBANG',
  },
  {
    id: 'pickup-015',
    orderCode: 'JBL-20261128-015',
    receivedTime: '19.05',
    customerName: 'Rina Wulandari',
    customerPhone: '0812-0000-0002',
    locationType: 'POS_WISMA_SANI',
    pickupLocation: 'Pos Wisma Sani',
    bagType: 'TAS_KAIN_SENDIRI',
    bagLabel: 'Tas Kain Sendiri',
    checklist: [
      { id: 'kemeja', label: 'Kemeja', quantity: 2 },
      { id: 'kaos', label: 'Kaos', quantity: 3 },
      { id: 'celana-panjang', label: 'Celana Panjang', quantity: 2 },
      { id: 'hijab', label: 'Hijab', quantity: 2 },
    ],
    totalPieces: 9,
    detectedSatuan: [],
    note: '',
    aiTags: [],
    status: 'MENUNGGU_JEMPUT',
  },
  {
    id: 'pickup-016',
    orderCode: 'JBL-20261128-016',
    receivedTime: '19.21',
    customerName: 'Hendra',
    customerPhone: '0817-0000-0005',
    locationType: 'RUMAH',
    pickupLocation: 'Jl. Swadaya Raya No. 12',
    bagType: 'KANTONG_PLASTIK',
    bagLabel: 'Kantong Plastik',
    checklist: [
      { id: 'kaos', label: 'Kaos', quantity: 5 },
      { id: 'celana-pendek', label: 'Celana Pendek', quantity: 3 },
      { id: 'handuk', label: 'Handuk', quantity: 2 },
      { id: 'kaos-kaki', label: 'Kaos Kaki', quantity: 2 },
    ],
    totalPieces: 12,
    detectedSatuan: [],
    note: 'Jemput sebelum jam 8 malam',
    aiTags: [],
    status: 'MENUNGGU_JEMPUT',
  },
];

const DEFAULT_PICKUP_URL =
  typeof window !== 'undefined' ? `${window.location.origin}/pickup` : 'http://localhost:5173/pickup';

const INITIAL_AI_INBOX: AiInboxMessage[] = [
  {
    id: 'inbox-1',
    initials: 'RW',
    customerName: 'Rina Wulandari',
    customerPhone: '081200000002',
    timeLabel: '19.04',
    rawText: 'Oke pak, saya mau ngelaundry ya, cucian udah saya taruh di pos Wisma Sani',
    intent: 'PEMESANAN',
    confidence: 96,
    isFallback: false,
    status: 'MENUNGGU_FORM',
    routeLabel: 'Form Pick-Up Publik (/pickup) -> Antrean Pick-Up',
    suggestedReply: buildIntentAutoReply('PEMESANAN', 'Rina Wulandari', DEFAULT_PICKUP_URL),
  },
  {
    id: 'inbox-2',
    initials: 'AP',
    customerName: 'Andi Pratama',
    customerPhone: '081300000003',
    timeLabel: '19.02',
    rawText: 'Pak, cuci express 24 jam per kilo berapa? Bisa cuci bedcover?',
    intent: 'TANYA_TARIF',
    confidence: 95,
    isFallback: false,
    status: 'DIJAWAB_OTOMATIS',
    routeLabel: 'Sistem RAG Tarif & SOP -> Jawaban Otomatis',
    suggestedReply: buildIntentAutoReply('TANYA_TARIF', 'Andi Pratama', DEFAULT_PICKUP_URL),
  },
  {
    id: 'inbox-3',
    initials: 'HG',
    customerName: 'Hendra Gunawan',
    customerPhone: '081700000005',
    timeLabel: '18.47',
    rawText: 'Baju saya kurang satu kemarin waktu diantar, kemeja warna biru belum ada.',
    intent: 'KELUHAN',
    confidence: 94,
    isFallback: false,
    status: 'ESKALASI_OWNER',
    routeLabel: 'Eskalasi ke Owner -> Ditangani Manual',
    suggestedReply: buildIntentAutoReply('KELUHAN', 'Hendra Gunawan', DEFAULT_PICKUP_URL),
  },
  {
    id: 'inbox-4',
    initials: 'SR',
    customerName: 'Siti Rahmawati',
    customerPhone: '081500000004',
    timeLabel: '18.20',
    rawText: 'Halo kak, mau tanya pesanan atas nama Siti Rahmawati sudah selesai disetrika belum ya?',
    intent: 'TANYA_STATUS',
    confidence: 92,
    isFallback: false,
    status: 'DIJAWAB_OTOMATIS',
    routeLabel: 'Sistem RAG Status & Nota Digital -> Jawaban Otomatis',
    suggestedReply: buildIntentAutoReply('TANYA_STATUS', 'Siti Rahmawati', DEFAULT_PICKUP_URL),
  },
  {
    id: 'inbox-5',
    initials: 'WA',
    customerName: 'Nomor +62 819-3311-0099',
    customerPhone: '081933110099',
    timeLabel: '17.55',
    rawText: 'Bisa pesan nasi goreng spesial sama es teh manis diantar ke kamar?',
    intent: 'OUT_OF_DOMAIN',
    confidence: 98,
    isFallback: false,
    status: 'DITOLAK_SOPAN',
    routeLabel: 'Guardrails Di Luar Topik -> Penolakan Sopan',
    suggestedReply: buildIntentAutoReply('OUT_OF_DOMAIN', 'Kak', DEFAULT_PICKUP_URL),
  },
];

export interface SendCustomerChatParams {
  sessionId: string;
  customerName: string;
  text: string;
  intent: AiIntentType;
  confidence: number;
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
  completePickupItem: (pickupId: string) => void;
  aiInbox: AiInboxMessage[];
  addAiInboxMessage: (item: AiInboxMessage) => void;
  updateAiInboxStatus: (inboxId: string, status: AiInboxStatus) => void;
  sendCustomerChatMessage: (params: SendCustomerChatParams) => void;
  sendAdminReplyToChat: (inboxId: string, replyText: string) => void;
  markAdminInboxRead: (inboxId: string) => void;
  markCustomerChatRead: (sessionId: string) => void;
  resetCustomerChatThread: (sessionId: string) => void;
  isChatOpen: boolean;
  openChatWidget: () => void;
  closeChatWidget: () => void;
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

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [ordersTotalCount, setOrdersTotalCount] = useState<number>(0);
  const [pickupQueue, setPickupQueue] = useState<PickupQueueItem[]>(() =>
    readStoredArray(PICKUP_QUEUE_STORAGE_KEY, INITIAL_PICKUP_QUEUE)
  );
  const [aiInbox, setAiInbox] = useState<AiInboxMessage[]>(() =>
    readStoredArray(LIVE_CHAT_STORAGE_KEY, INITIAL_AI_INBOX)
  );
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

  const openChatWidget = useCallback(() => {
    setIsChatOpen(true);
  }, []);

  const closeChatWidget = useCallback(() => {
    setIsChatOpen(false);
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
            setAiInbox(parsed as AiInboxMessage[]);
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
        if (!active) return;
        setOrders((prev) => (prev.length > 0 ? prev : INITIAL_ORDERS));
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
          status: 'MENUNGGU_ADMIN',
          routeLabel: params.routeLabel ?? existing.routeLabel,
          suggestedReply: params.suggestedReply ?? existing.suggestedReply,
          messages: appended,
          unreadByAdmin: (existing.unreadByAdmin ?? 0) + 1,
        };
        next = [updated, ...prev.filter((item) => item.id !== existing.id)];
      } else {
        const newThread: AiInboxMessage = {
          id: `webchat-${params.sessionId}`,
          initials: getInitials(cleanName),
          customerName: cleanName,
          customerPhone: 'Web Chat (Tanpa Login)',
          timeLabel: params.timeLabel,
          rawText: params.text,
          intent: params.intent,
          confidence: params.confidence,
          isFallback: false,
          status: 'MENUNGGU_ADMIN',
          routeLabel: params.routeLabel ?? 'Web Chat Pelanggan -> Dibalas Admin di Web',
          suggestedReply: params.suggestedReply ?? '',
          source: 'WEB_CHAT',
          sessionId: params.sessionId,
          messages: params.botReply ? [customerMsg, params.botReply] : [customerMsg],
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
    [user.name]
  );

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
        completePickupItem,
        aiInbox,
        addAiInboxMessage,
        updateAiInboxStatus,
        sendCustomerChatMessage,
        sendAdminReplyToChat,
        markAdminInboxRead,
        markCustomerChatRead,
        resetCustomerChatThread,
        isChatOpen,
        openChatWidget,
        closeChatWidget,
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
