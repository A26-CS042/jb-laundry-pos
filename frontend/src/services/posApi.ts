import apiClient from '../lib/axios';
import {
  AdditionalService,
  AiDraftMessageData,
  AiInboxMessage,
  AiInboxStatus,
  AiIntentType,
  AiParsedDraft,
  BackendCustomerChurnItem,
  BackendOrderStatus,
  CashReportData,
  ChatMetaIntent,
  ChatRichBlock,
  ChurnRiskListMeta,
  ChurnRiskListResult,
  ClothingType,
  CreatedOrderData,
  CreatedTransactionData,
  CreateOrderPayload,
  CreateTransactionPayload,
  CreateTransactionResult,
  CustomerPhoneChurnRiskData,
  FetchChurnRiskListParams,
  FetchOrdersParams,
  FetchTransactionsParams,
  GenerateAiDraftMessageRequest,
  KiloanWashMode,
  LaundryType,
  LiveChatThreadMessage,
  OrdersListResult,
  PaymentMethod,
  PickupAlertTag,
  PickupBagType,
  PickupChecklistEntry,
  PickupLocationType,
  PickupQueueItem,
  PickupQueueStatus,
  PredictChurnRequest,
  PredictChurnResponse,
  RoundingMode,
  RoundingRule,
  SerializedReceiptSatuanItem,
  SpeedPackage,
  TariffCatalog,
  TransactionLedgerItem,
  TransactionsListResult,
  UpdateOrderStatusPayload,
  UpdateOrderStatusResult,
  UserRole,
} from '../types/pos';
import { DEFAULT_TARIFF_CATALOG, SATUAN_CATALOG } from '../utils/pricing';
import { isValidIdempotencyKey } from '../utils/transactions';
import {
  extractOrderReferenceFromChat,
  hasComplaintSignal,
  isExplicitStatusCheckChat,
  shouldOverrideIntentToStatusCheck,
} from '../utils/waStatusCheck';
import { formatWibDateTimeLabel } from '../utils/format';
import { resolveServerChatReply } from '../utils/chatbotEngine';

interface ApiEnvelope<T, M = Record<string, unknown>> {
  status: string;
  message?: string;
  data: T;
  meta?: {
    total?: number;
    page?: number;
    limit?: number;
    total_pages?: number;
    is_fallback?: boolean;
    changed?: boolean;
    previous_status?: BackendOrderStatus;
    log_id?: string | null;
  } & M;
}

// ---------------------------------------------------------------------------
// Autentikasi JWT + HttpOnly Cookie (CS042-119)
// ---------------------------------------------------------------------------

export interface BackendAuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

interface BackendLoginData {
  user: BackendAuthUser;
  access_token?: string;
  token_type?: string;
  expires_at?: string;
}

export async function loginAccount(
  email: string,
  password: string,
  rememberMe: boolean
): Promise<{ user: BackendAuthUser; message: string }> {
  const res = (await apiClient.post('/auth/login', {
    email: email.trim().toLowerCase(),
    password,
    remember_me: rememberMe,
  })) as unknown as ApiEnvelope<BackendLoginData>;

  if (!res?.data?.user) {
    throw {
      message: 'Respons login dari server tidak lengkap.',
      status: 'error',
      errors: null,
      statusCode: 500,
    };
  }

  return {
    user: res.data.user,
    message: res.message || `Selamat datang, ${res.data.user.name}.`,
  };
}

export async function logoutAccount(): Promise<void> {
  try {
    await apiClient.post('/auth/logout');
  } catch {
    // Tetap bersihkan sesi frontend meskipun jaringan sedang offline.
  }
}

export async function fetchCurrentUser(): Promise<BackendAuthUser | null> {
  try {
    const res = (await apiClient.get('/auth/me')) as unknown as ApiEnvelope<BackendAuthUser>;
    return res?.data?.id ? res.data : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Katalog Tarif 3-Dimensi (/services)
// ---------------------------------------------------------------------------

interface BackendService3DItem {
  id?: string;
  dimension?: string;
  code: string;
  name?: string;
  pricing_unit?: string;
  price: number;
  default_duration_hours?: number | null;
  is_active?: boolean;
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
    treatmentActive: DEFAULT_TARIFF_CATALOG.treatmentActive,
    rounding: { ...DEFAULT_TARIFF_CATALOG.rounding },
    source: 'fallback',
  };
}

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
            pricePerKg: pkg === 'REGULER' ? catalog.washOnly.REGULER.pricePerKg : item.price,
            durationHours: hours,
            durationLabel: formatDurationHours(hours),
          };
        }
      }
      return catalog;
    }

    const hasKhususEntry = Array.isArray(payload.laundry_types)
      ? payload.laundry_types.some((item) => item.code === 'KHUSUS')
      : false;
    const isKhususActive = hasKhususEntry
      ? payload.laundry_types!.some((item) => item.code === 'KHUSUS' && item.is_active !== false)
      : true;

    if (Array.isArray(payload.laundry_types)) {
      const pkgs: SpeedPackage[] = ['REGULER', 'EXPRESS', 'KILAT'];
      for (const pkg of pkgs) {
        catalog.complete[pkg].isActive = false;
        catalog.washOnly[pkg].isActive = false;
      }

      for (const item of payload.laundry_types) {
        if (item.is_active === false) continue;
        if (item.code === 'REGULER' || item.code === 'EXPRESS' || item.code === 'KILAT') {
          const pkg: SpeedPackage = item.code;
          const hours = item.default_duration_hours || catalog.complete[pkg].durationHours;
          catalog.complete[pkg] = {
            ...catalog.complete[pkg],
            id: item.id,
            isActive: true,
            pricePerKg: item.price > 0 ? item.price : catalog.complete[pkg].pricePerKg,
            durationHours: hours,
            durationLabel: formatDurationHours(hours),
          };
          catalog.washOnly[pkg] = {
            ...catalog.washOnly[pkg],
            id: item.id,
            isActive: true,
            pricePerKg:
              pkg === 'REGULER'
                ? catalog.washOnly.REGULER.pricePerKg
                : item.price > 0
                ? item.price
                : catalog.washOnly[pkg].pricePerKg,
            durationHours: pkg === 'REGULER' ? catalog.washOnly.REGULER.durationHours : hours,
            durationLabel:
              pkg === 'REGULER' ? catalog.washOnly.REGULER.durationLabel : formatDurationHours(hours),
          };
        }
      }

      const anyLaundryActive = pkgs.some((pkg) => catalog.complete[pkg].isActive);
      if (!anyLaundryActive) {
        catalog.complete.REGULER.isActive = true;
        catalog.washOnly.REGULER.isActive = true;
      }
    }

    if (Array.isArray(payload.additional_services)) {
      const ironMap: Partial<Record<string, SpeedPackage>> = {
        SETRIKA: 'REGULER',
        SETRIKA_EXPRESS: 'EXPRESS',
        SETRIKA_KILAT: 'KILAT',
      };
      for (const pkg of ['REGULER', 'EXPRESS', 'KILAT'] as const) {
        catalog.ironOnly[pkg].isActive = false;
      }
      catalog.treatmentActive = false;

      for (const item of payload.additional_services) {
        if (item.is_active === false) continue;
        const pkg = ironMap[item.code];
        if (pkg) {
          const hasValidHours =
            typeof item.default_duration_hours === 'number' && item.default_duration_hours > 0;
          const hours = hasValidHours
            ? item.default_duration_hours!
            : catalog.ironOnly[pkg].durationHours;
          catalog.ironOnly[pkg] = {
            ...catalog.ironOnly[pkg],
            id: item.id,
            isActive: isKhususActive,
            pricePerKg: item.price > 0 ? item.price : catalog.ironOnly[pkg].pricePerKg,
            durationHours: hours,
            durationLabel: formatDurationHours(hours),
          };
        }
        if (item.code === 'LAINNYA') {
          const hasValidHours =
            typeof item.default_duration_hours === 'number' && item.default_duration_hours > 0;
          const hours = hasValidHours
            ? item.default_duration_hours!
            : catalog.washOnly.REGULER.durationHours;
          catalog.washOnly.REGULER = {
            ...catalog.washOnly.REGULER,
            id: item.id,
            isActive: true,
            pricePerKg: item.price > 0 ? item.price : catalog.washOnly.REGULER.pricePerKg,
            durationHours: hours,
            durationLabel: formatDurationHours(hours),
          };
        }
        if (item.code === 'TREATMENT') {
          catalog.treatmentActive = true;
          if (typeof item.price === 'number' && item.price >= 0) {
            catalog.treatmentFee = item.price;
          }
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

// ---------------------------------------------------------------------------
// Manajemen Tarif Layanan & Pengaturan Pembulatan Khusus OWNER (CS042-124)
// ---------------------------------------------------------------------------

export type ServiceDimension = 'LAUNDRY_TYPE' | 'ADDITIONAL_SERVICE';
export type ServicePricingUnit = 'PER_KG' | 'PER_ORDER';
export type RoundingUnitOption = 1 | 100 | 500 | 1000;

export interface ManagedServiceItem {
  id: string;
  dimension: ServiceDimension;
  code: string;
  name: string;
  pricing_unit: ServicePricingUnit;
  price: number;
  default_duration_hours: number | null;
  is_active: boolean;
}

export interface ManagedServicesResult {
  laundryTypes: ManagedServiceItem[];
  additionalServices: ManagedServiceItem[];
  rounding: RoundingRule;
}

export interface UpdateServiceTariffPayload {
  name?: string;
  price?: number;
  default_duration_hours?: number | null;
  is_active?: boolean;
}

export interface RoundingSettingsData {
  price_rounding_mode: RoundingMode;
  price_rounding_unit: RoundingUnitOption;
}

export interface UpdateRoundingSettingsPayload {
  price_rounding_mode?: RoundingMode;
  price_rounding_unit?: RoundingUnitOption;
}

function normalizeManagedService(item: ManagedServiceItem): ManagedServiceItem {
  return {
    id: item.id,
    dimension: item.dimension,
    code: item.code,
    name: item.name,
    pricing_unit: item.pricing_unit,
    price: item.price,
    default_duration_hours: item.default_duration_hours ?? null,
    is_active: item.is_active !== false,
  };
}

export async function fetchManagedServices(): Promise<ManagedServicesResult> {
  const res = (await apiClient.get('/services', {
    params: { include_inactive: true },
  })) as unknown as ApiEnvelope<{
    laundry_types?: ManagedServiceItem[];
    additional_services?: ManagedServiceItem[];
    rounding?: { mode?: string; unit?: number };
  }>;

  const payload = res?.data;
  const laundryTypes = Array.isArray(payload?.laundry_types)
    ? payload.laundry_types.map(normalizeManagedService)
    : [];
  const additionalServices = Array.isArray(payload?.additional_services)
    ? payload.additional_services.map(normalizeManagedService)
    : [];
  const rawMode = payload?.rounding?.mode;
  const rawUnit = payload?.rounding?.unit;
  const rounding: RoundingRule = {
    mode: rawMode === 'FLOOR' ? 'FLOOR' : 'NEAREST',
    unit:
      typeof rawUnit === 'number' && rawUnit > 0
        ? rawUnit
        : DEFAULT_TARIFF_CATALOG.rounding.unit,
  };

  return { laundryTypes, additionalServices, rounding };
}

export async function updateServiceTariff(
  serviceId: string,
  payload: UpdateServiceTariffPayload
): Promise<{ data: ManagedServiceItem; message: string }> {
  const res = (await apiClient.patch(
    `/services/${encodeURIComponent(serviceId)}`,
    payload
  )) as unknown as ApiEnvelope<ManagedServiceItem>;
  return {
    data: normalizeManagedService(res.data),
    message: res.message || `Tarif layanan ${res.data.name} berhasil diperbarui.`,
  };
}

export async function fetchRoundingSettings(): Promise<RoundingSettingsData> {
  const res = (await apiClient.get('/settings')) as unknown as ApiEnvelope<{
    price_rounding_mode?: string;
    price_rounding_unit?: number;
  }>;
  const rawMode = res?.data?.price_rounding_mode;
  const rawUnit = res?.data?.price_rounding_unit;
  const validUnits: readonly RoundingUnitOption[] = [1, 100, 500, 1000];
  const unit = validUnits.includes(rawUnit as RoundingUnitOption)
    ? (rawUnit as RoundingUnitOption)
    : 1000;
  return {
    price_rounding_mode: rawMode === 'FLOOR' ? 'FLOOR' : 'NEAREST',
    price_rounding_unit: unit,
  };
}

export async function updateRoundingSettings(
  payload: UpdateRoundingSettingsPayload
): Promise<{ data: RoundingSettingsData; message: string }> {
  const res = (await apiClient.patch(
    '/settings',
    payload
  )) as unknown as ApiEnvelope<RoundingSettingsData>;
  return {
    data: {
      price_rounding_mode:
        res.data?.price_rounding_mode === 'FLOOR' ? 'FLOOR' : 'NEAREST',
      price_rounding_unit: ([1, 100, 500, 1000] as const).includes(
        res.data?.price_rounding_unit as RoundingUnitOption
      )
        ? (res.data.price_rounding_unit as RoundingUnitOption)
        : 1000,
    },
    message: res.message || 'Pengaturan pembulatan harga berhasil diperbarui.',
  };
}

// ---------------------------------------------------------------------------
// Pesanan, Filter/Search & Lifecycle Status (CS042-13, CS042-122)
// ---------------------------------------------------------------------------

function buildOrdersQueryParams(params: FetchOrdersParams): Record<string, string | number> {
  const clean: Record<string, string | number> = {
    page: params.page ?? 1,
    limit: params.limit ?? 20,
  };
  if (params.order_status) clean.order_status = params.order_status;
  if (params.payment_status) clean.payment_status = params.payment_status;
  if (params.order_source) clean.order_source = params.order_source;
  if (params.q && params.q.trim()) clean.q = params.q.trim();
  if (params.from) clean.from = params.from;
  if (params.to) clean.to = params.to;
  if (params.sort_by) clean.sort_by = params.sort_by;
  if (params.sort_order) clean.sort_order = params.sort_order;
  return clean;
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

export async function fetchOrdersWithMeta(params: FetchOrdersParams = {}): Promise<OrdersListResult> {
  const res = (await apiClient.get('/orders', {
    params: buildOrdersQueryParams(params),
  })) as unknown as ApiEnvelope<CreatedOrderData[]>;

  const items = Array.isArray(res?.data) ? res.data : [];
  const page = res?.meta?.page ?? params.page ?? 1;
  const limit = res?.meta?.limit ?? params.limit ?? 20;
  const total = res?.meta?.total ?? items.length;
  const total_pages = res?.meta?.total_pages ?? Math.max(1, Math.ceil(total / Math.max(1, limit)));

  return {
    items,
    meta: { page, limit, total, total_pages },
  };
}

export async function fetchOrdersList(
  limitOrParams: number | FetchOrdersParams = 50
): Promise<CreatedOrderData[] | null> {
  try {
    const params: FetchOrdersParams =
      typeof limitOrParams === 'number' ? { page: 1, limit: limitOrParams } : limitOrParams;
    const { items } = await fetchOrdersWithMeta(params);
    return items;
  } catch {
    return null;
  }
}

export async function fetchOrderDetail(orderId: string): Promise<CreatedOrderData> {
  const res = (await apiClient.get(`/orders/${orderId}`)) as unknown as ApiEnvelope<CreatedOrderData>;
  return res.data;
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

export async function updateOrderStatusApi(
  orderId: string,
  payload: UpdateOrderStatusPayload
): Promise<UpdateOrderStatusResult> {
  const res = (await apiClient.patch(
    `/orders/${orderId}/status`,
    payload
  )) as unknown as ApiEnvelope<CreatedOrderData>;
  return {
    data: res.data,
    message: res.message || `Status pesanan ${res.data.order_code} diperbarui.`,
    changed: res.meta?.changed ?? true,
    previous_status: res.meta?.previous_status,
  };
}

export async function createTransaction(
  payload: CreateTransactionPayload,
  options?: { idempotencyKey?: string }
): Promise<CreateTransactionResult> {
  const cleanKey = options?.idempotencyKey?.trim();
  const headers = isValidIdempotencyKey(cleanKey)
    ? { 'Idempotency-Key': cleanKey }
    : undefined;

  const response = (await apiClient.post('/transactions', payload, {
    headers,
    returnFullResponse: true,
  })) as unknown as {
    status: number;
    headers?: Record<string, string | undefined>;
    data: ApiEnvelope<CreatedTransactionData>;
  };

  const body = response.data;
  const replayedHeader = String(response.headers?.['idempotency-replayed'] ?? '').toLowerCase();
  const replayed = replayedHeader === 'true' || response.status === 200;

  return {
    data: body.data,
    message: body.message || 'Pembayaran berhasil dicatat.',
    replayed,
  };
}

function buildTransactionsQueryParams(
  params: FetchTransactionsParams
): Record<string, string | number | boolean> {
  const clean: Record<string, string | number | boolean> = {
    page: params.page ?? 1,
    limit: Math.min(100, Math.max(1, params.limit ?? 20)),
  };
  if (params.from) clean.from = params.from;
  if (params.to) clean.to = params.to;
  if (params.payment_method) clean.payment_method = params.payment_method;
  if (params.order_id) clean.order_id = params.order_id;
  if (params.recorded_by) clean.recorded_by = params.recorded_by;
  if (params.q && params.q.trim()) clean.q = params.q.trim().slice(0, 100);
  if (params.include_cancelled) clean.include_cancelled = true;
  return clean;
}

export async function fetchTransactionsLedger(
  params: FetchTransactionsParams = {}
): Promise<TransactionsListResult> {
  const res = (await apiClient.get('/transactions', {
    params: buildTransactionsQueryParams(params),
  })) as unknown as ApiEnvelope<
    TransactionLedgerItem[],
    { total_amount?: number }
  >;

  const items = Array.isArray(res?.data) ? res.data : [];
  const page = res?.meta?.page ?? params.page ?? 1;
  const limit = res?.meta?.limit ?? params.limit ?? 20;
  const total = res?.meta?.total ?? items.length;
  const total_pages = Math.max(
    1,
    res?.meta?.total_pages ?? Math.ceil(total / Math.max(1, limit))
  );
  const total_amount =
    typeof res?.meta?.total_amount === 'number' ? res.meta.total_amount : 0;

  return {
    items,
    meta: { page, limit, total, total_pages, total_amount },
  };
}

// ---------------------------------------------------------------------------
// Nota Digital Publik (/orders/:id/receipt)
// ---------------------------------------------------------------------------

export interface BackendPublicReceipt {
  id: string;
  order_code: string;
  tracking_code?: string | null;
  business_name: string;
  customer_name: string;
  customer_phone_masked: string;
  order_source: 'WALK_IN' | 'WHATSAPP';
  order_status: BackendOrderStatus | string;
  status_reason?: string | null;
  cashier_name?: string | null;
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
    satuan_items?: SerializedReceiptSatuanItem[];
    dry_clean_items?: SerializedReceiptSatuanItem[];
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

export interface BackendPublicOrderTrack {
  matched_by: 'TRACKING_CODE' | 'ORDER_ID';
  order_code: string;
  tracking_code?: string | null;
  order_status: BackendOrderStatus | string;
  order_source: 'WALK_IN' | 'WHATSAPP';
  status_reason?: string | null;
  payment_status: 'PAID' | 'UNPAID';
  created_at: string;
  estimated_completion_at?: string | null;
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
    satuan_items?: SerializedReceiptSatuanItem[];
    dry_clean_items?: SerializedReceiptSatuanItem[];
    total_price: number;
  };
  payment: {
    status: 'PAID' | 'UNPAID';
    amount_paid: number;
    amount_due: number;
    methods: PaymentMethod[];
  };
  id?: string;
  receipt_url?: string;
}

export async function trackPublicOrderStatus(
  codeOrUuid: string
): Promise<BackendPublicOrderTrack> {
  const res = (await apiClient.get(
    `/orders/track/${encodeURIComponent(codeOrUuid.trim())}`
  )) as unknown as ApiEnvelope<BackendPublicOrderTrack>;
  if (!res?.data) {
    throw {
      message: 'Status pesanan tidak dapat dimuat dari server.',
      status: 'error',
      errors: null,
      statusCode: 500,
    };
  }
  return res.data;
}

export async function fetchPublicReceipt(orderId: string): Promise<BackendPublicReceipt | null> {
  try {
    const res = (await apiClient.get(
      `/orders/${orderId}/receipt`
    )) as unknown as ApiEnvelope<BackendPublicReceipt>;
    return res?.data || null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// AI Gateway: Parser WhatsApp 3D & Prediksi Risiko Churn (CS042-45, CS042-79)
// ---------------------------------------------------------------------------

export function normalizeIntent(rawIntent?: string | null): AiIntentType {
  const upper = (rawIntent || '').trim().toUpperCase();
  if (
    upper === 'TANYA_STATUS' ||
    upper === 'CEK_STATUS' ||
    upper === 'LACAK_STATUS' ||
    upper === 'INFO_STATUS' ||
    upper === 'STATUS' ||
    upper === 'CEK_NOTA'
  ) {
    return 'TANYA_STATUS';
  }
  if (
    upper === 'TANYA_TARIF' ||
    upper === 'TANYA_LAYANAN' ||
    upper === 'INFO_LAYANAN' ||
    upper === 'INFO_FAQ' ||
    upper === 'TANYA_HARGA'
  ) {
    return 'TANYA_TARIF';
  }
  if (upper === 'KELUHAN' || upper === 'KOMPLAIN') return 'KELUHAN';
  if (upper === 'OUT_OF_DOMAIN' || upper === 'LAINNYA' || upper === 'SAPAAN') {
    return 'OUT_OF_DOMAIN';
  }
  return 'PEMESANAN';
}

export function parseWhatsAppChatLocally(rawText: string, elapsedSeconds = 0.6): AiParsedDraft {
  const lower = rawText.toLowerCase();
  const orderRef = extractOrderReferenceFromChat(rawText)?.normalized ?? null;

  let intent: AiIntentType = 'PEMESANAN';
  if (hasComplaintSignal(rawText)) {
    intent = 'KELUHAN';
  } else if (isExplicitStatusCheckChat(rawText)) {
    intent = 'TANYA_STATUS';
  } else if (/harga|tarif|berapa per kilo|perkilo|daftar harga/.test(lower)) {
    intent = 'TANYA_TARIF';
  } else if (!/laundry|cuci|setrika|gosok|jemput|antar|sprei|bed\s*cover|sepatu|jas|kg|nota|pesanan|order/.test(lower)) {
    intent = 'OUT_OF_DOMAIN';
  }

  const nameMatch =
    rawText.match(/(?:saya|nama\s*[:=]?|atas nama|dari)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+){0,2})/) ||
    rawText.match(/\]\s*([^:\n]+):/);
  const customerName = nameMatch ? nameMatch[1].trim() : '';

  const phoneMatch = rawText.match(/(?:\+62|62|0)8[0-9\-\s]{7,13}/);
  const customerPhone = phoneMatch ? phoneMatch[0].replace(/[\s\-]/g, '') : '';

  const addrMatch = rawText.match(
    /(?:alamat|di|jemput di)\s+((?:Jl\.?|Jalan|Gg\.?|Komplek|Perum|Pos)[^\n.,;]+(?:[.,]\s*[^\n]+)?)/i
  );
  const pickupAddress = addrMatch ? addrMatch[1].trim() : '';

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

  const noteMatch = rawText.match(/(?:noda|pisahkan|jangan|tolong\s+dipisah|dipisah)[^\n]*/i);
  const notes =
    intent === 'TANYA_STATUS'
      ? orderRef
        ? `Pengecekan status nota ${orderRef}.`
        : 'Pelanggan menanyakan status pesanan.'
      : noteMatch
      ? noteMatch[0].trim()
      : '';

  const scheduleMatch = rawText.match(/(?:besok|hari ini)[^.\n]*(?:jam\s*\d{1,2}(?:[.:]\d{2})?)?/i);
  const needsManualReview =
    intent === 'TANYA_STATUS'
      ? !orderRef
      : intent !== 'PEMESANAN' ||
        clothingType !== 'BIASA' ||
        (clothingType === 'BIASA' && estimatedWeightKg <= 0);

  return {
    intent,
    confidence: 85,
    isFallback: true,
    elapsedSeconds,
    customerName: customerName || 'Pelanggan WA',
    customerNameConf: customerName ? 94 : 60,
    customerPhone,
    pickupAddress,
    pickupAddressConf: pickupAddress ? 90 : 50,
    clothingType,
    washMode,
    speedPackage,
    hasTreatment,
    serviceName: null,
    serviceConf: 90,
    estimatedWeightKg,
    satuanItems,
    satuanConf: satuanItems.length > 0 ? 92 : 70,
    pickupScheduleLabel: scheduleMatch ? scheduleMatch[0].trim() : 'Sesuai konfirmasi kasir',
    pickupScheduleHint: scheduleMatch ? scheduleMatch[0].trim() : '',
    notes,
    notesConf: notes ? 88 : 60,
    needsManualReview,
    orderReference: orderRef,
  };
}

interface BackendParseWhatsAppResponse {
  intent?: string;
  confidence?: number;
  entities?: {
    customer_name?: string | null;
    clothing_type?: ClothingType | null;
    laundry_type?: LaundryType | null;
    additional_service?: AdditionalService | null;
    service_name?: string | null;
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
      { timeout: 10000 }
    )) as unknown as ApiEnvelope<BackendParseWhatsAppResponse>;

    const elapsedSeconds = Math.max(0.2, Number(((performance.now() - started) / 1000).toFixed(1)));
    const fallback = parseWhatsAppChatLocally(rawChatText, elapsedSeconds);
    const data = res?.data;
    if (!data || (!data.intent && !data.entities)) return fallback;

    const entities = data.entities ?? {};
    const confidence =
      typeof data.confidence === 'number'
        ? Math.round(data.confidence <= 1 ? data.confidence * 100 : data.confidence)
        : fallback.confidence;
    const mappedIntent = normalizeIntent(data.intent);
    const overriddenToStatus = shouldOverrideIntentToStatusCheck(
      rawChatText,
      mappedIntent,
      confidence
    );
    const finalIntent: AiIntentType = overriddenToStatus ? 'TANYA_STATUS' : mappedIntent;
    const orderRef = extractOrderReferenceFromChat(rawChatText)?.normalized ?? fallback.orderReference ?? null;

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
    const isFallback = Boolean(res.meta?.is_fallback || res.status === 'fallback');
    const resolvedNotes = overriddenToStatus
      ? orderRef
        ? `Pengecekan status nota ${orderRef}.`
        : 'Pelanggan menanyakan status pesanan.'
      : entities.notes || fallback.notes;
    const resolvedNeedsManualReview = overriddenToStatus
      ? !orderRef
      : typeof entities.needs_manual_review === 'boolean'
      ? entities.needs_manual_review
      : fallback.needsManualReview;

    return {
      ...fallback,
      intent: finalIntent,
      isFallback,
      confidence,
      customerName: entities.customer_name || fallback.customerName,
      pickupAddress: entities.pickup_address || fallback.pickupAddress,
      clothingType,
      washMode,
      speedPackage,
      hasTreatment,
      serviceName: entities.service_name || null,
      estimatedWeightKg: weight,
      notes: resolvedNotes,
      needsManualReview: resolvedNeedsManualReview,
      orderReference: orderRef,
    };
  } catch {
    const elapsedSeconds = Math.max(0.4, Number(((performance.now() - started) / 1000).toFixed(1)));
    return parseWhatsAppChatLocally(rawChatText, elapsedSeconds);
  }
}

export async function predictCustomerChurn(
  payload: PredictChurnRequest
): Promise<PredictChurnResponse> {
  const res = (await apiClient.post(
    '/ai/predict-churn',
    payload,
    { timeout: 4000 }
  )) as unknown as ApiEnvelope<PredictChurnResponse>;
  return {
    ...res.data,
    is_fallback: Boolean(res.data?.is_fallback ?? res.meta?.is_fallback),
  };
}

/**
 * Menyusun draf pesan WhatsApp kontekstual (ORDER_CONFIRMATION, READY_PICKUP,
 * PAYMENT_REMINDER, CHURN_WINBACK) via POST /api/v1/ai/draft-message (CS042-126).
 */
export async function generateAiDraftMessage(
  payload: GenerateAiDraftMessageRequest
): Promise<AiDraftMessageData> {
  const res = (await apiClient.post('/ai/draft-message', payload, {
    timeout: 9000,
  })) as unknown as ApiEnvelope<AiDraftMessageData>;

  return {
    ...res.data,
    is_fallback: Boolean(res.data?.is_fallback ?? res.meta?.is_fallback),
  };
}

// ---------------------------------------------------------------------------
// Customer Directory & Churn Risk Evaluation (CS042-123)
// ---------------------------------------------------------------------------

/**
 * Mengambil daftar prioritas pelanggan berisiko churn dari riwayat transaksi backend (khusus OWNER).
 */
export async function fetchChurnRiskList(
  params: FetchChurnRiskListParams = {}
): Promise<ChurnRiskListResult> {
  const query: Record<string, string | number> = {};
  if (typeof params.limit === 'number' && Number.isFinite(params.limit)) {
    query.limit = Math.min(20, Math.max(1, Math.trunc(params.limit)));
  } else {
    query.limit = 12;
  }
  if (typeof params.min_recency_days === 'number' && Number.isFinite(params.min_recency_days)) {
    query.min_recency_days = Math.min(3650, Math.max(0, Math.trunc(params.min_recency_days)));
  }
  if (params.risk_level) {
    query.risk_level = params.risk_level;
  }

  const res = (await apiClient.get('/customers/churn-risk', {
    params: query,
    timeout: 8000,
  })) as unknown as ApiEnvelope<BackendCustomerChurnItem[], Partial<ChurnRiskListMeta>>;

  const items = Array.isArray(res?.data) ? res.data : [];
  const rawMeta = res?.meta;
  const meta: ChurnRiskListMeta = {
    as_of: typeof rawMeta?.as_of === 'string' ? rawMeta.as_of : new Date().toISOString(),
    timezone: typeof rawMeta?.timezone === 'string' ? rawMeta.timezone : 'Asia/Jakarta',
    limit: typeof rawMeta?.limit === 'number' ? rawMeta.limit : (query.limit as number),
    min_recency_days:
      typeof rawMeta?.min_recency_days === 'number'
        ? rawMeta.min_recency_days
        : ((query.min_recency_days as number | undefined) ?? 0),
    risk_level: rawMeta?.risk_level ?? params.risk_level ?? null,
    total_candidates:
      typeof rawMeta?.total_candidates === 'number' ? rawMeta.total_candidates : items.length,
    evaluated_candidates:
      typeof rawMeta?.evaluated_candidates === 'number'
        ? rawMeta.evaluated_candidates
        : items.length,
    fallback_count: typeof rawMeta?.fallback_count === 'number' ? rawMeta.fallback_count : 0,
    deadline_exceeded: Boolean(rawMeta?.deadline_exceeded),
    circuit_open: Boolean(rawMeta?.circuit_open),
    is_fallback: Boolean(rawMeta?.is_fallback),
  };

  return { items, meta };
}

/**
 * Mengambil profil RFM & prediksi risiko churn satu pelanggan berdasarkan nomor WhatsApp (STAFF & OWNER).
 */
export async function fetchCustomerChurnRiskByPhone(
  phone: string
): Promise<{ data: CustomerPhoneChurnRiskData; isFallback: boolean; asOf?: string }> {
  const res = (await apiClient.get(
    `/customers/${encodeURIComponent(phone.trim())}/churn-risk`,
    { timeout: 5000 }
  )) as unknown as ApiEnvelope<CustomerPhoneChurnRiskData, { as_of?: string; is_fallback?: boolean }>;

  return {
    data: res.data,
    isFallback: Boolean(res?.meta?.is_fallback ?? res?.data?.prediction?.is_fallback),
    asOf: typeof res?.meta?.as_of === 'string' ? res.meta.as_of : undefined,
  };
}

// ---------------------------------------------------------------------------
// Dasbor Rekap Kas & Laporan PDF A4 (Khusus OWNER)
// ---------------------------------------------------------------------------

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
      orders: { count: number; total_weight_kg: number; total_billed: number; outstanding: number; unpaid_count?: number };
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
        weight_kg?: number;
        billed?: number;
      }>;
      totals?: {
        cash_in_total: number;
        orders: number;
        billed: number;
      };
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
      by_laundry_type: Array<{
        code: string;
        name: string;
        orders: number;
        weight_kg?: number;
        billed?: number;
      }>;
      by_clothing_type: Array<{
        code: string;
        name: string;
        orders: number;
        weight_kg?: number;
        billed?: number;
      }>;
    }>;
    return res?.data || null;
  } catch {
    return null;
  }
}

export interface BackendLoadForecastItem {
  Tanggal: string;
  Hari: string;
  Total_Berat_kg: number;
  Total_Transaksi: number;
  Total_Omzet_Rp?: number;
}

export async function fetchDashboardLoadProjection(date?: string) {
  try {
    const res = (await apiClient.get('/dashboard/load-projection', {
      params: date ? { date } : undefined,
    })) as unknown as ApiEnvelope<{
      date: string;
      predicted_orders: number | null;
      predicted_weight_kg: number | null;
      predicted_revenue_rp?: number | null;
      forecasts?: BackendLoadForecastItem[];
      source: 'MODEL' | 'BASELINE' | null;
      is_fallback?: boolean;
      warning?: string | null;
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

// ---------------------------------------------------------------------------
// Proxy Chatbot Publik (/api/v1/chat) — CS042-57 & CS042-120
// ---------------------------------------------------------------------------

export interface ChatOrderLookupItem {
  order_code: string;
  tracking_code?: string | null;
  order_status: BackendOrderStatus | string;
  payment_status: 'PAID' | 'UNPAID' | string;
  created_at: string;
  // Hanya tersedia saat dicari dengan UUID (pemegang tautan nota)
  id?: string;
  customer_name?: string;
  total_price?: number;
  receipt_url?: string;
}

export type ChatServerActionResult =
  | {
      type: 'LOOKUP_ORDER';
      found: boolean;
      matched_by: 'TRACKING_CODE' | 'ORDER_ID' | null;
      reason:
        | 'ORDER_REFERENCE_REQUIRED'
        | 'INVALID_ORDER_REFERENCE'
        | 'NOT_FOUND'
        | 'LOOKUP_UNAVAILABLE'
        | null;
      orders: ChatOrderLookupItem[];
    }
  | {
      type: 'CREATE_COMPLAINT';
      recorded: boolean;
      log_id: string | null;
      order_id: string | null;
      complaint_summary: string | null;
    };

export interface BackendChatBlockItem {
  label?: string;
  meta?: string | null;
  price?: string;
  highlighted?: boolean;
}

export interface BackendChatActionPrefill {
  customer_name?: string | null;
  pickup_address?: string | null;
  clothing_type?: ClothingType | null;
  laundry_type?: LaundryType | null;
  additional_service?: AdditionalService | null;
  estimated_weight_kg?: number | null;
  notes?: string | null;
}

export type BackendChatUiBlock =
  | {
      type: 'price_table';
      groups?: Array<{
        items?: BackendChatBlockItem[];
      }>;
      footnote?: string | null;
    }
  | {
      type: 'action_card';
      variant?: string;
      title?: string;
      description?: string;
      cta_label?: string;
      action?: string;
      wa_url?: string | null;
      prefill?: BackendChatActionPrefill | null;
    }
  | {
      type: 'complaint_card';
      title?: string;
      description?: string;
      order_id?: string | null;
      status_label?: string;
      cta_whatsapp?: boolean;
      wa_url?: string | null;
    }
  | {
      type: string;
      [key: string]: unknown;
    };

export interface BackendChatUiResponse {
  session_id?: string | null;
  ai_paused?: boolean;
  reply?: string;
  intent?: string;
  is_fallback?: boolean;
  ui_block?: BackendChatUiBlock | null;
  quick_replies?: Array<{ label: string; prompt?: string; action?: string }>;
  thread?: BackendChatThread | null;
  server_action?: {
    type?: string;
    order_id?: string | null;
    customer_name?: string | null;
    complaint_summary?: string | null;
  } | null;
  server_action_result?: ChatServerActionResult | null;
  message?: {
    role?: 'assistant';
    text?: string;
    blocks?: BackendChatUiBlock[];
    meta?: {
      routing_zone?: string;
      classifier_top_intent?: string;
      classifier_confidence?: number;
      resolved_intents?: string[];
      source_label?: string;
      rag_used?: boolean;
      is_fallback?: boolean;
    };
    quick_replies?: string[];
  };
}

export interface ChatMessageTurnInput {
  role: 'user' | 'assistant';
  content: string;
}

export async function sendChatbotMessage(
  message: string,
  sessionId: string,
  history?: ChatMessageTurnInput[],
  customerName?: string
): Promise<BackendChatUiResponse | null> {
  try {
    const cleanHistory = (history ?? [])
      .filter((turn) => turn.content.trim().length > 0)
      .slice(-14);
    const messages: ChatMessageTurnInput[] =
      cleanHistory.length > 0
        ? [...cleanHistory, { role: 'user', content: message }]
        : [{ role: 'user', content: message }];

    const payload: Record<string, unknown> = { session_id: sessionId, messages };
    if (customerName?.trim()) {
      payload.customer_name = customerName.trim();
    }

    const res = (await apiClient.post('/chat', payload, {
      timeout: 12000,
    })) as unknown as ApiEnvelope<BackendChatUiResponse>;
    return res?.data || null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Antrean Pick-Up Lintas Device (/api/v1/pickups) — CS042-101
// ---------------------------------------------------------------------------

export interface CreatePickupRequestPayload {
  customer_name: string;
  customer_phone: string;
  location_type: PickupLocationType;
  pickup_location: string;
  bag_type: PickupBagType;
  bag_label: string;
  checklist: PickupChecklistEntry[];
  total_pieces: number;
  detected_satuan: Array<{ itemId: string; name: string; price: number; quantity: number }>;
  note: string;
  ai_tags: PickupAlertTag[];
  source?: 'PUBLIC_FORM' | 'WEB_CHAT';
}

export interface BackendPickupRequest {
  id: string;
  order_code: string;
  customer_name: string;
  customer_phone: string;
  location_type: PickupLocationType;
  pickup_location: string;
  bag_type: PickupBagType;
  bag_label: string;
  checklist: PickupChecklistEntry[];
  total_pieces: number;
  detected_satuan: Array<{ itemId: string; name: string; price: number; quantity: number }>;
  note: string;
  ai_tags: PickupAlertTag[];
  status: PickupQueueStatus;
  source?: 'PUBLIC_FORM' | 'WEB_CHAT';
  created_at: string;
  updated_at?: string;
}

export function mapBackendPickupToQueueItem(raw: BackendPickupRequest): PickupQueueItem {
  const { timeLabel, dateTimeLabel } = formatWibDateTimeLabel(raw.created_at);
  return {
    id: raw.id,
    orderCode: raw.order_code,
    receivedTime: timeLabel,
    dateTimeLabel,
    createdAt: raw.created_at,
    source: raw.source,
    customerName: raw.customer_name,
    customerPhone: raw.customer_phone || '',
    locationType: raw.location_type,
    pickupLocation: raw.pickup_location,
    bagType: raw.bag_type,
    bagLabel: raw.bag_label,
    checklist: Array.isArray(raw.checklist) ? raw.checklist : [],
    totalPieces: Number(raw.total_pieces) || 0,
    detectedSatuan: Array.isArray(raw.detected_satuan) ? raw.detected_satuan : [],
    note: raw.note || '',
    aiTags: Array.isArray(raw.ai_tags) ? raw.ai_tags : [],
    status: raw.status,
  };
}

export async function createPickupRequest(
  payload: CreatePickupRequestPayload
): Promise<PickupQueueItem> {
  const res = (await apiClient.post('/pickups', payload, {
    timeout: 10000,
  })) as unknown as ApiEnvelope<BackendPickupRequest>;
  if (!res?.data) {
    throw {
      message: 'Respons server saat membuat permintaan pick-up tidak lengkap.',
      status: 'error',
      errors: null,
      statusCode: 500,
    };
  }
  return mapBackendPickupToQueueItem(res.data);
}

export async function fetchPickupQueue(): Promise<PickupQueueItem[]> {
  const res = (await apiClient.get('/pickups', {
    timeout: 8000,
  })) as unknown as ApiEnvelope<BackendPickupRequest[]>;
  const items = Array.isArray(res?.data) ? res.data : [];
  return items.map(mapBackendPickupToQueueItem);
}

export async function patchPickupStatus(
  id: string,
  status: PickupQueueStatus
): Promise<PickupQueueItem> {
  const res = (await apiClient.patch(
    `/pickups/${encodeURIComponent(id)}/status`,
    { status },
    { timeout: 8000 }
  )) as unknown as ApiEnvelope<BackendPickupRequest>;
  return mapBackendPickupToQueueItem(res.data);
}

export async function deletePickupRequest(id: string): Promise<void> {
  await apiClient.delete(`/pickups/${encodeURIComponent(id)}`, {
    timeout: 8000,
  });
}

// ---------------------------------------------------------------------------
// Kotak Masuk Chat Pelanggan 2-Arah (/api/v1/chat-inbox & /chat/sessions)
// ---------------------------------------------------------------------------

export interface BackendChatMessageItem {
  id: string;
  thread_id: string;
  sender: 'customer' | 'bot' | 'admin';
  sender_name: string | null;
  sender_role: UserRole | null;
  text: string;
  state: 'sent' | 'text' | 'guardrail' | 'error' | string;
  rich_block: unknown;
  source_meta: string | null;
  created_at: string;
}

export interface BackendChatThread {
  id: string;
  session_id: string;
  customer_name: string;
  customer_phone: string;
  last_message_text: string;
  intent: AiIntentType;
  confidence: number;
  is_fallback: boolean;
  status: AiInboxStatus;
  route_label: string;
  suggested_reply: string;
  ai_enabled: boolean;
  unread_by_admin: number;
  unread_by_customer: number;
  owner_notified: boolean;
  last_message_at: string;
  created_at: string;
  updated_at: string;
  messages: BackendChatMessageItem[];
}

function getNameInitials(name: string): string {
  const parts = name.trim().split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 0) return 'JB';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function hydrateStoredRichBlock(
  msg: BackendChatMessageItem
): { text: string; state: LiveChatThreadMessage['state']; richBlock?: ChatRichBlock; sourceMeta?: ChatMetaIntent } {
  const fallbackState: LiveChatThreadMessage['state'] =
    msg.state === 'sent' || msg.state === 'guardrail' || msg.state === 'error' ? msg.state : 'text';

  const payload = msg.rich_block;
  if (
    payload &&
    typeof payload === 'object' &&
    '__backend_chat_payload' in payload &&
    (payload as Record<string, unknown>).__backend_chat_payload === true
  ) {
    const p = payload as {
      raw_user_text?: string;
      reply?: string;
      intent?: string;
      is_fallback?: boolean;
      ui_block?: BackendChatUiBlock | null;
      server_action_result?: ChatServerActionResult | null;
      meta?: BackendChatUiResponse['message'] extends { meta?: infer M } ? M : never;
    };
    const reconstructed = resolveServerChatReply(
      {
        reply: p.reply ?? msg.text,
        intent: p.intent ?? msg.source_meta ?? undefined,
        is_fallback: Boolean(p.is_fallback),
        ui_block: p.ui_block ?? null,
        server_action_result: p.server_action_result ?? null,
        message: p.meta ? { text: p.reply ?? msg.text, meta: p.meta } : undefined,
      },
      p.raw_user_text || '',
      new Date(msg.created_at)
    );
    return {
      text: reconstructed.botMessage.text || msg.text,
      state: reconstructed.botMessage.state ?? fallbackState,
      richBlock: reconstructed.botMessage.richBlock,
      sourceMeta: reconstructed.botMessage.sourceMeta,
    };
  }

  return {
    text: msg.text,
    state: fallbackState,
    richBlock:
      payload && typeof payload === 'object' && 'kind' in payload
        ? (payload as ChatRichBlock)
        : undefined,
    sourceMeta: (msg.source_meta as ChatMetaIntent | null) ?? undefined,
  };
}

export function mapBackendThreadToInboxMessage(raw: BackendChatThread): AiInboxMessage {
  const { timeLabel, dateTimeLabel } = formatWibDateTimeLabel(raw.last_message_at);
  const messages: LiveChatThreadMessage[] = Array.isArray(raw.messages)
    ? raw.messages.map((m) => {
        const msgTime = formatWibDateTimeLabel(m.created_at);
        const hydrated = hydrateStoredRichBlock(m);
        return {
          id: m.id,
          sender: m.sender,
          senderName: m.sender_name ?? undefined,
          senderRole: m.sender_role ?? undefined,
          text: hydrated.text,
          timeLabel: msgTime.timeLabel,
          dateTimeLabel: msgTime.dateTimeLabel,
          createdAt: m.created_at,
          state: hydrated.state,
          richBlock: hydrated.richBlock,
          sourceMeta: hydrated.sourceMeta,
        };
      })
    : [];

  return {
    id: raw.id,
    initials: getNameInitials(raw.customer_name || 'Pelanggan Web'),
    customerName: raw.customer_name || 'Pelanggan Web',
    customerPhone: raw.customer_phone || '',
    timeLabel,
    dateTimeLabel,
    createdAt: raw.last_message_at,
    rawText: raw.last_message_text || '',
    intent: raw.intent,
    confidence: Number(raw.confidence) || 0,
    isFallback: Boolean(raw.is_fallback),
    status: raw.status,
    routeLabel: raw.route_label || 'Web Chat Pelanggan -> Kotak Masuk Admin',
    suggestedReply: raw.suggested_reply || '',
    source: 'WEB_CHAT',
    sessionId: raw.session_id,
    messages,
    aiEnabled: raw.ai_enabled,
    unreadByAdmin: Number(raw.unread_by_admin) || 0,
    unreadByCustomer: Number(raw.unread_by_customer) || 0,
    ownerNotified: Boolean(raw.owner_notified),
  };
}

export async function fetchChatInbox(): Promise<AiInboxMessage[]> {
  const res = (await apiClient.get('/chat-inbox', {
    timeout: 8000,
  })) as unknown as ApiEnvelope<BackendChatThread[]>;
  const items = Array.isArray(res?.data) ? res.data : [];
  return items.map(mapBackendThreadToInboxMessage);
}

export async function replyChatInbox(
  sessionId: string,
  text: string
): Promise<AiInboxMessage> {
  const res = (await apiClient.post(
    `/chat-inbox/${encodeURIComponent(sessionId)}/reply`,
    { text },
    { timeout: 10000 }
  )) as unknown as ApiEnvelope<BackendChatThread>;
  return mapBackendThreadToInboxMessage(res.data);
}

export async function patchChatInbox(
  sessionId: string,
  payload: {
    ai_enabled?: boolean;
    status?: AiInboxStatus;
    owner_notified?: boolean;
    mark_read?: boolean;
  }
): Promise<AiInboxMessage> {
  const res = (await apiClient.patch(
    `/chat-inbox/${encodeURIComponent(sessionId)}`,
    payload,
    { timeout: 8000 }
  )) as unknown as ApiEnvelope<BackendChatThread>;
  return mapBackendThreadToInboxMessage(res.data);
}

export async function fetchCustomerChatSession(
  sessionId: string
): Promise<AiInboxMessage | null> {
  try {
    const res = (await apiClient.get(
      `/chat/sessions/${encodeURIComponent(sessionId)}`,
      { timeout: 8000 }
    )) as unknown as ApiEnvelope<BackendChatThread | null>;
    return res?.data ? mapBackendThreadToInboxMessage(res.data) : null;
  } catch {
    return null;
  }
}

export async function markCustomerChatSessionRead(sessionId: string): Promise<void> {
  try {
    await apiClient.patch(
      `/chat/sessions/${encodeURIComponent(sessionId)}/read`,
      {},
      { timeout: 5000 }
    );
  } catch {
    // Abaikan kegagalan mark-read non-kritis pada polling background
  }
}

export async function updateCustomerChatSessionName(
  sessionId: string,
  customerName: string
): Promise<AiInboxMessage | null> {
  try {
    const res = (await apiClient.patch(
      `/chat/sessions/${encodeURIComponent(sessionId)}/name`,
      { customer_name: customerName },
      { timeout: 6000 }
    )) as unknown as ApiEnvelope<BackendChatThread | null>;
    return res?.data ? mapBackendThreadToInboxMessage(res.data) : null;
  } catch {
    return null;
  }
}
