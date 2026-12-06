import apiClient from '../lib/axios';
import {
  AdditionalService,
  AiIntentType,
  AiParsedDraft,
  CashReportData,
  ClothingType,
  CreatedOrderData,
  CreatedTransactionData,
  CreateOrderPayload,
  CreateTransactionPayload,
  KiloanWashMode,
  LaundryType,
  RoundingMode,
  SpeedPackage,
  TariffCatalog,
} from '../types/pos';
import { DEFAULT_TARIFF_CATALOG, SATUAN_CATALOG } from '../utils/pricing';

interface ApiEnvelope<T> {
  status: string;
  message?: string;
  data: T;
  meta?: {
    total?: number;
    page?: number;
    limit?: number;
    is_fallback?: boolean;
  };
}

interface BackendService3DItem {
  code: string;
  name?: string;
  pricing_unit?: string;
  price: number;
  default_duration_hours?: number | null;
}

interface BackendServices3DData {
  laundry_types?: BackendService3DItem[];
  additional_services?: BackendService3DItem[];
  rounding?: {
    mode?: string;
    unit?: number;
  };
}

interface LegacyServiceItem {
  code: string;
  name?: string;
  price: number;
  default_duration_hours?: number | null;
}

function formatDurationHours(hours: number): string {
  if (hours >= 48 && hours % 24 === 0) {
    return `${hours / 24} hari`;
  }
  return `${hours} jam`;
}

function cloneDefaultCatalog(): TariffCatalog {
  return {
    washOnly: {
      REGULER: { ...DEFAULT_TARIFF_CATALOG.washOnly.REGULER },
      EXPRESS: { ...DEFAULT_TARIFF_CATALOG.washOnly.EXPRESS },
      KILAT: { ...DEFAULT_TARIFF_CATALOG.washOnly.KILAT },
    },
    ironOnly: {
      REGULER: { ...DEFAULT_TARIFF_CATALOG.ironOnly.REGULER },
      EXPRESS: { ...DEFAULT_TARIFF_CATALOG.ironOnly.EXPRESS },
      KILAT: { ...DEFAULT_TARIFF_CATALOG.ironOnly.KILAT },
    },
    complete: {
      REGULER: { ...DEFAULT_TARIFF_CATALOG.complete.REGULER },
      EXPRESS: { ...DEFAULT_TARIFF_CATALOG.complete.EXPRESS },
      KILAT: { ...DEFAULT_TARIFF_CATALOG.complete.KILAT },
    },
    treatmentFee: DEFAULT_TARIFF_CATALOG.treatmentFee,
    rounding: { ...DEFAULT_TARIFF_CATALOG.rounding },
    source: 'fallback',
  };
}

/**
 * Mengambil katalog tarif aktif dari Backend Express Gateway (/api/v1/services).
 * Selaras 100% dengan Project Hub, backend CS042-13, dan dataset DS:
 * - laundry_types (REGULER/EXPRESS/KILAT) -> Cuci + Setrika Lengkap & Cuci Saja
 * - additional_services (SETRIKA/SETRIKA_EXPRESS/SETRIKA_KILAT) -> Setrika Saja
 * - additional_services (TREATMENT) -> treatmentFee (+Rp10.000/nota)
 */
export async function fetchTariffCatalog(): Promise<TariffCatalog> {
  try {
    const res = (await apiClient.get('/services')) as unknown as ApiEnvelope<
      BackendServices3DData | LegacyServiceItem[]
    >;
    const payload = res?.data;
    if (!payload) return cloneDefaultCatalog();

    const catalog = cloneDefaultCatalog();
    catalog.source = 'backend';

    if (Array.isArray(payload)) {
      const codeMap: Partial<Record<string, SpeedPackage>> = {
        CKR: 'REGULER',
        CKE: 'EXPRESS',
        CKK: 'KILAT',
      };
      for (const item of payload) {
        const pkg = codeMap[item.code];
        if (pkg && item.price > 0) {
          const hours = item.default_duration_hours || catalog.complete[pkg].durationHours;
          catalog.complete[pkg] = {
            ...catalog.complete[pkg],
            pricePerKg: item.price,
            durationHours: hours,
            durationLabel: formatDurationHours(hours),
          };
          catalog.washOnly[pkg] = {
            ...catalog.washOnly[pkg],
            pricePerKg: pkg === 'REGULER' ? 6000 : item.price,
            durationHours: hours,
            durationLabel: formatDurationHours(hours),
          };
        }
      }
      return catalog;
    }

    if (Array.isArray(payload.laundry_types)) {
      for (const item of payload.laundry_types) {
        if (item.code === 'REGULER' || item.code === 'EXPRESS' || item.code === 'KILAT') {
          const pkg: SpeedPackage = item.code;
          const hours = item.default_duration_hours || catalog.complete[pkg].durationHours;
          catalog.complete[pkg] = {
            ...catalog.complete[pkg],
            pricePerKg: item.price > 0 ? item.price : catalog.complete[pkg].pricePerKg,
            durationHours: hours,
            durationLabel: formatDurationHours(hours),
          };
          catalog.washOnly[pkg] = {
            ...catalog.washOnly[pkg],
            pricePerKg: pkg === 'REGULER' ? 6000 : item.price > 0 ? item.price : catalog.washOnly[pkg].pricePerKg,
            durationHours: hours,
            durationLabel: formatDurationHours(hours),
          };
        }
      }
    }

    if (Array.isArray(payload.additional_services)) {
      const ironMap: Partial<Record<string, SpeedPackage>> = {
        SETRIKA: 'REGULER',
        SETRIKA_EXPRESS: 'EXPRESS',
        SETRIKA_KILAT: 'KILAT',
      };
      for (const item of payload.additional_services) {
        const pkg = ironMap[item.code];
        if (pkg && item.price > 0) {
          catalog.ironOnly[pkg] = {
            ...catalog.ironOnly[pkg],
            pricePerKg: item.price,
          };
        }
        if (item.code === 'TREATMENT' && item.price > 0) {
          catalog.treatmentFee = item.price;
        }
      }
    }

    if (payload.rounding) {
      const mode: RoundingMode = payload.rounding.mode === 'FLOOR' ? 'FLOOR' : 'NEAREST';
      const unit =
        typeof payload.rounding.unit === 'number' && payload.rounding.unit > 0
          ? payload.rounding.unit
          : catalog.rounding.unit;
      catalog.rounding = { mode, unit };
    }

    return catalog;
  } catch {
    return cloneDefaultCatalog();
  }
}

export async function fetchOrderCount(): Promise<number | null> {
  try {
    const res = (await apiClient.get('/orders', {
      params: { page: 1, limit: 1 },
    })) as unknown as ApiEnvelope<unknown[]>;
    if (typeof res?.meta?.total === 'number') {
      return res.meta.total;
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchOrdersList(limit = 50): Promise<CreatedOrderData[] | null> {
  try {
    const res = (await apiClient.get('/orders', {
      params: { page: 1, limit },
    })) as unknown as ApiEnvelope<CreatedOrderData[]>;
    if (Array.isArray(res?.data)) {
      return res.data;
    }
    return null;
  } catch {
    return null;
  }
}

export async function createOrder(
  payload: CreateOrderPayload
): Promise<{ data: CreatedOrderData; message: string }> {
  const res = (await apiClient.post('/orders', payload)) as unknown as ApiEnvelope<CreatedOrderData>;
  return {
    data: res.data,
    message: res.message || `Pesanan ${res.data.order_code} berhasil dibuat.`,
  };
}

export async function createTransaction(
  payload: CreateTransactionPayload
): Promise<{ data: CreatedTransactionData; message: string }> {
  const res = (await apiClient.post('/transactions', payload)) as unknown as ApiEnvelope<CreatedTransactionData>;
  return {
    data: res.data,
    message: res.message || 'Pembayaran berhasil dicatat.',
  };
}

export interface BackendPublicReceipt {
  id: string;
  order_code: string;
  business_name: string;
  customer_name: string;
  customer_phone_masked: string;
  order_source: 'WALK_IN' | 'WHATSAPP';
  order_status: string;
  created_at: string;
  service: {
    clothing_type: string;
    laundry_type: string;
    laundry_type_name: string;
    additional_service: string;
    additional_service_name: string;
    weight_kg: number;
  };
  pricing: {
    price_per_kg: number;
    kiloan_subtotal: number;
    additional_fee: number;
    satuan_price: number;
    total_price: number;
  };
  payment: {
    status: 'PAID' | 'UNPAID';
    amount_paid: number;
    amount_due: number;
    methods: string[];
    last_paid_at: string | null;
  };
  estimated_completion: {
    at: string | null;
    source: 'MODEL' | 'SLA' | null;
  };
  receipt_url: string;
}

export async function fetchPublicReceipt(orderId: string): Promise<BackendPublicReceipt | null> {
  try {
    const res = (await apiClient.get(`/orders/${orderId}/receipt`)) as unknown as ApiEnvelope<BackendPublicReceipt>;
    return res?.data || null;
  } catch {
    return null;
  }
}

function normalizeIntent(rawIntent?: string | null): AiIntentType {
  const upper = (rawIntent || '').toUpperCase();
  if (upper === 'TANYA_STATUS') return 'TANYA_STATUS';
  if (upper === 'TANYA_TARIF') return 'TANYA_TARIF';
  if (upper === 'KELUHAN') return 'KELUHAN';
  if (upper === 'OUT_OF_DOMAIN' || upper === 'LAINNYA') return 'OUT_OF_DOMAIN';
  return 'PEMESANAN';
}

/**
 * Parser lokal selaras model 3-dimensi ai-service (fallback bila FastAPI/Express offline atau >2,5 detik).
 */
export function parseWhatsAppChatLocally(rawText: string, elapsedSeconds = 0.6): AiParsedDraft {
  const lower = rawText.toLowerCase();

  let intent: AiIntentType = 'PEMESANAN';
  if (/komplain|keluh|rusak|luntur|hilang|kecewa|bau\s*apek/.test(lower)) {
    intent = 'KELUHAN';
  } else if (/status|sudah selesai|jadi belum|kapan selesai/.test(lower)) {
    intent = 'TANYA_STATUS';
  } else if (/harga|tarif|berapa per kilo|perkilo|daftar harga/.test(lower)) {
    intent = 'TANYA_TARIF';
  } else if (!/laundry|cuci|setrika|gosok|jemput|antar|sprei|bed\s*cover|sepatu|jas|kg/.test(lower)) {
    intent = 'OUT_OF_DOMAIN';
  }

  const nameMatch =
    rawText.match(/(?:saya|nama\s*[:=]?|atas nama|dari)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+){0,2})/) ||
    rawText.match(/\]\s*([^:\n]+):/);
  const customerName = nameMatch ? nameMatch[1].trim() : 'Rina Wulandari';

  const phoneMatch = rawText.match(/(?:\+62|62|0)8[0-9\-\s]{7,13}/);
  const customerPhone = phoneMatch ? phoneMatch[0].replace(/[\s\-]/g, '') : '0812-0000-0002';

  const addrMatch = rawText.match(
    /(?:alamat|di|jemput di)\s+((?:Jl\.?|Jalan|Gg\.?|Komplek|Perum)[^\n.,;]+(?:[.,]\s*[^\n]+)?)/i
  );
  const pickupAddress = addrMatch
    ? addrMatch[1].trim()
    : 'Jl. Swadaya Raya No. 12, Duren Sawit — rumah pagar hijau';

  let washMode: KiloanWashMode = 'COMPLETE';
  if (/setrika\s*(?:aja|saja)|cuma\s*setrika|gosok\s*(?:aja|saja)/.test(lower)) {
    washMode = 'IRON_ONLY';
  } else if (/cuci\s*(?:saja|aja)|tanpa\s*setrika|cuci\s*kering|cuci\s*lipat/.test(lower)) {
    washMode = 'WASH_ONLY';
  }

  let speedPackage: SpeedPackage = 'REGULER';
  if (/kilat|same\s*day|6\s*jam|12\s*jam/.test(lower)) {
    speedPackage = 'KILAT';
  } else if (/express|ekspres|24\s*jam|sehari/.test(lower)) {
    speedPackage = 'EXPRESS';
  }

  const hasTreatment = /treatment|noda\s*membandel|penanganan\s*khusus/.test(lower);

  const weightMatch = rawText.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|kilo)/i);
  const estimatedWeightKg = weightMatch ? Number(weightMatch[1].replace(',', '.')) : 0;

  const satuanItems: AiParsedDraft['satuanItems'] = [];
  for (const item of SATUAN_CATALOG) {
    const escaped = item.name.split('/')[0].trim().toLowerCase();
    const regex = new RegExp(`(?:(\\d+)\\s*)?${escaped}(?:\\s*(\\d+))?`, 'i');
    const m = rawText.match(regex);
    if (m) {
      const qty = Number(m[1] || m[2] || 1);
      satuanItems.push({
        itemId: item.id,
        name: item.name,
        price: item.price,
        quantity: Number.isFinite(qty) && qty > 0 ? qty : 1,
      });
    }
  }

  let clothingType: ClothingType = 'BIASA';
  if (satuanItems.length > 0 && estimatedWeightKg > 0) clothingType = 'BIASA_SATUAN';
  else if (satuanItems.length > 0 && estimatedWeightKg <= 0) clothingType = 'SATUAN';

  const noteMatch = rawText.match(/(?:noda|pisahkan|jangan|tolong\s+dipisah)[^\n]*/i);
  const notes = noteMatch ? noteMatch[0].trim() : '';

  const scheduleMatch = rawText.match(/(?:besok|hari ini)[^.\n]*(?:jam\s*\d{1,2}(?:[.:]\d{2})?)?/i);
  const needsManualReview =
    intent !== 'PEMESANAN' ||
    clothingType !== 'BIASA' ||
    (clothingType === 'BIASA' && estimatedWeightKg <= 0);

  return {
    intent,
    confidence: 96,
    isFallback: true,
    elapsedSeconds,
    customerName,
    customerNameConf: 98,
    customerPhone,
    pickupAddress,
    pickupAddressConf: 91,
    clothingType,
    washMode,
    speedPackage,
    hasTreatment,
    serviceName: null,
    serviceConf: 94,
    estimatedWeightKg: estimatedWeightKg > 0 ? estimatedWeightKg : clothingType === 'SATUAN' ? 0 : 6,
    satuanItems,
    satuanConf: 93,
    pickupScheduleLabel: 'Rabu, 25 Nov 2026 · 09.00',
    pickupScheduleHint: scheduleMatch ? scheduleMatch[0].trim() : 'besok jam 9',
    notes,
    notesConf: 88,
    needsManualReview,
  };
}

interface BackendParseWhatsAppResponse {
  intent?: string;
  confidence?: number;
  entities?: {
    customer_name?: string | null;
    // Schema baru 3-dimensi ai-service (CS042-16)
    clothing_type?: ClothingType | null;
    laundry_type?: LaundryType | null;
    additional_service?: AdditionalService | null;
    service_name?: string | null;
    // Schema lama fallback
    service_code?: string | null;
    estimated_weight_kg?: number | null;
    pickup_address?: string | null;
    notes?: string | null;
    needs_manual_review?: boolean;
  };
}

export async function parseWhatsAppChat(rawChatText: string): Promise<AiParsedDraft> {
  const started = performance.now();
  try {
    const res = (await apiClient.post(
      '/ai/parse-whatsapp',
      { raw_chat_text: rawChatText },
      { timeout: 2500 }
    )) as unknown as ApiEnvelope<BackendParseWhatsAppResponse>;

    const elapsedSeconds = Math.max(0.2, Number(((performance.now() - started) / 1000).toFixed(1)));
    const fallback = parseWhatsAppChatLocally(rawChatText, elapsedSeconds);
    const data = res?.data;
    if (!data?.entities) return fallback;

    const entities = data.entities;
    const mappedIntent = normalizeIntent(data.intent);

    // Prioritaskan schema 3-dimensi dari ai-service (CS042-16)
    let washMode: KiloanWashMode = fallback.washMode;
    let speedPackage: SpeedPackage = fallback.speedPackage;
    let hasTreatment = fallback.hasTreatment;

    if (entities.laundry_type) {
      if (entities.laundry_type === 'KHUSUS') {
        washMode = 'IRON_ONLY';
        if (entities.additional_service === 'SETRIKA_EXPRESS') speedPackage = 'EXPRESS';
        else if (entities.additional_service === 'SETRIKA_KILAT') speedPackage = 'KILAT';
        else speedPackage = 'REGULER';
      } else {
        speedPackage = entities.laundry_type;
        if (entities.additional_service === 'LAINNYA') {
          washMode = 'WASH_ONLY';
        } else {
          washMode = 'COMPLETE';
          hasTreatment = entities.additional_service === 'TREATMENT';
        }
      }
    } else if (entities.service_code) {
      const svcCode = entities.service_code.toUpperCase();
      if (svcCode === 'CKK') speedPackage = 'KILAT';
      else if (svcCode === 'CKE') speedPackage = 'EXPRESS';
      else if (svcCode === 'CKR') speedPackage = 'REGULER';
    }

    const weight =
      typeof entities.estimated_weight_kg === 'number'
        ? entities.estimated_weight_kg
        : fallback.estimatedWeightKg;

    const clothingType = entities.clothing_type || fallback.clothingType;

    return {
      ...fallback,
      intent: mappedIntent,
      isFallback: Boolean(res.meta?.is_fallback),
      confidence:
        typeof data.confidence === 'number'
          ? Math.round(data.confidence <= 1 ? data.confidence * 100 : data.confidence)
          : fallback.confidence,
      customerName: entities.customer_name || fallback.customerName,
      pickupAddress: entities.pickup_address || fallback.pickupAddress,
      clothingType,
      washMode,
      speedPackage,
      hasTreatment,
      serviceName: entities.service_name || null,
      estimatedWeightKg: weight,
      notes: entities.notes || fallback.notes,
      needsManualReview:
        typeof entities.needs_manual_review === 'boolean'
          ? entities.needs_manual_review
          : fallback.needsManualReview,
    };
  } catch {
    const elapsedSeconds = Math.max(0.4, Number(((performance.now() - started) / 1000).toFixed(1)));
    return parseWhatsAppChatLocally(rawChatText, elapsedSeconds);
  }
}

export async function fetchDashboardSummary(from: string, to: string) {
  try {
    const res = (await apiClient.get('/dashboard/summary', {
      params: { from, to },
    })) as unknown as ApiEnvelope<{
      cash_in: {
        total: number;
        transactions: number;
        by_method: Record<'CASH' | 'QRIS' | 'BCA_TRANSFER', { amount: number; transactions: number }>;
      };
      orders: { count: number; total_weight_kg: number; total_billed: number; outstanding: number };
    }>;
    return res?.data || null;
  } catch {
    return null;
  }
}

export async function fetchDashboardRevenueTrend(
  from: string,
  to: string,
  granularity: 'day' | 'week' = 'day'
) {
  try {
    const res = (await apiClient.get('/dashboard/revenue-trend', {
      params: { from, to, granularity },
    })) as unknown as ApiEnvelope<{
      series: Array<{
        period_start: string;
        cash_in_total: number;
        cash: number;
        qris: number;
        bca_transfer: number;
        transactions: number;
        orders: number;
      }>;
    }>;
    return res?.data || null;
  } catch {
    return null;
  }
}

export async function fetchDashboardServiceDistribution(from: string, to: string) {
  try {
    const res = (await apiClient.get('/dashboard/service-distribution', {
      params: { from, to },
    })) as unknown as ApiEnvelope<{
      by_laundry_type: Array<{ code: string; name: string; orders: number }>;
      by_clothing_type: Array<{ code: string; name: string; orders: number }>;
    }>;
    return res?.data || null;
  } catch {
    return null;
  }
}

export async function fetchDashboardLoadProjection(date?: string) {
  try {
    const res = (await apiClient.get('/dashboard/load-projection', {
      params: date ? { date } : undefined,
    })) as unknown as ApiEnvelope<{
      date: string;
      predicted_orders: number | null;
      predicted_weight_kg: number | null;
      source: 'MODEL' | 'BASELINE' | null;
      warning?: string;
    }>;
    return res?.data || null;
  } catch {
    return null;
  }
}

export async function fetchCashReport(from: string, to: string): Promise<CashReportData> {
  const res = (await apiClient.get('/reports/cash', {
    params: { from, to },
  })) as unknown as ApiEnvelope<CashReportData>;
  if (!res?.data) {
    throw {
      message: 'Respons laporan kas dari backend tidak lengkap.',
      status: 'error',
      errors: null,
      statusCode: 500,
    };
  }
  return res.data;
}

export interface BackendChatUiResponse {
  reply?: string;
  intent?: string;
  is_fallback?: boolean;
  ui_block?: Record<string, unknown> | null;
  quick_replies?: Array<{ label: string; prompt?: string; action?: string }>;
}

export async function sendChatbotMessage(
  message: string,
  sessionId: string
): Promise<BackendChatUiResponse | null> {
  try {
    const res = (await apiClient.post(
      '/chat',
      { message, session_id: sessionId },
      { timeout: 2500 }
    )) as unknown as ApiEnvelope<BackendChatUiResponse>;
    return res?.data || null;
  } catch {
    return null;
  }
}
