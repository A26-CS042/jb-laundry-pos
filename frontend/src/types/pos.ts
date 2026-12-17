export type ServiceTab = 'KILOAN' | 'SATUAN';

export type KiloanWashMode = 'WASH_ONLY' | 'IRON_ONLY' | 'COMPLETE';

export type SpeedPackage = 'REGULER' | 'EXPRESS' | 'KILAT';

export type ClothingType = 'BIASA' | 'SATUAN' | 'BIASA_SATUAN';

export type LaundryType = 'REGULER' | 'EXPRESS' | 'KILAT' | 'KHUSUS';

export type AdditionalService =
  | 'TIDAK_ADA'
  | 'SETRIKA'
  | 'SETRIKA_EXPRESS'
  | 'SETRIKA_KILAT'
  | 'TREATMENT'
  | 'LAINNYA';

export type PaymentMethod = 'CASH' | 'QRIS' | 'BCA_TRANSFER';

export type RoundingMode = 'FLOOR' | 'NEAREST';

export interface RoundingRule {
  mode: RoundingMode;
  unit: number;
}

export interface PackageTariff {
  id?: string;
  code: SpeedPackage;
  label: string;
  durationLabel: string;
  durationHours: number;
  pricePerKg: number;
  isActive: boolean;
}

export interface TariffCatalog {
  washOnly: Record<SpeedPackage, PackageTariff>;
  ironOnly: Record<SpeedPackage, PackageTariff>;
  complete: Record<SpeedPackage, PackageTariff>;
  treatmentFee: number;
  treatmentActive: boolean;
  rounding: RoundingRule;
  source: 'backend' | 'fallback';
}

export type SatuanItemKind = 'standard' | 'sprei' | 'sized';

export type SatuanSizeCode = 'K' | 'B' | 'J';

export type SpreiType = 'BIASA' | 'RAMPLE';

export interface SatuanItemInputState {
  quantity: number;
  unitPrice: number;
  priceText: string;
  spreiType?: SpreiType;
  pillowcaseCountText?: string;
  size?: SatuanSizeCode | '';
}

export interface SerializedReceiptSatuanItem {
  id: string;
  name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
  size?: SatuanSizeCode;
  sprei_type?: SpreiType;
  pillowcase_count?: number;
}

export interface SatuanCatalogItem {
  id: string;
  name: string;
  price: number;
  kind?: SatuanItemKind;
  mobileFeatured?: boolean;
}

export interface SelectedSatuanItem {
  item: SatuanCatalogItem;
  baseName?: string;
  quantity: number;
  subtotal: number;
  size?: SatuanSizeCode;
  spreiType?: SpreiType;
  pillowcaseCount?: number | null;
}

export interface PriceCalculationResult {
  pricePerKg: number;
  rawKiloanPrice: number;
  kiloanSubtotal: number;
  additionalFee: number;
  satuanSubtotal: number;
  dryCleanSubtotal: number;
  combinedSatuanPrice: number;
  subtotalRaw: number;
  roundingDelta: number;
  totalPrice: number;
  durationHours: number;
}

export type PosFieldErrorKey =
  | 'customer_name'
  | 'customer_phone'
  | 'weight_kg'
  | 'satuan'
  | 'cash_received'
  | 'general';

export type PosFormErrors = Partial<Record<PosFieldErrorKey, string>>;

export interface CreateOrderPayload {
  customer_name: string;
  customer_phone: string;
  pickup_address?: string | null;
  order_source: 'WALK_IN' | 'WHATSAPP';
  clothing_type: ClothingType;
  laundry_type: LaundryType;
  additional_service: AdditionalService;
  weight_kg: number;
  satuan_price: number;
  notes?: string | null;
  raw_whatsapp_text?: string | null;
  ai_intent_result?: string | null;
  ai_extracted_metadata?: Record<string, unknown> | null;
}

export type BackendOrderStatus =
  | 'RECEIVED'
  | 'PROCESSING'
  | 'READY'
  | 'COMPLETED'
  | 'CANCELLED';

export type EstimateSource = 'SLA' | 'MODEL' | null;

export interface CreatedOrderData {
  id: string;
  order_code: string;
  tracking_code?: string | null;
  customer_name: string;
  customer_phone: string;
  pickup_address?: string | null;
  order_source?: 'WALK_IN' | 'WHATSAPP';
  clothing_type: ClothingType;
  laundry_type: LaundryType;
  additional_service: AdditionalService;
  weight_kg: number;
  price_per_kg: number;
  kiloan_subtotal: number;
  additional_fee: number;
  satuan_price: number;
  total_price: number;
  order_status: BackendOrderStatus | string;
  status_reason?: string | null;
  payment_status: 'UNPAID' | 'PAID';
  amount_paid: number;
  amount_due: number;
  estimated_completion_at?: string | null;
  estimate_source?: EstimateSource;
  cashier_name?: string | null;
  notes?: string | null;
  ai_extracted_metadata?: Record<string, unknown> | null;
  created_at: string;
}

export interface FetchOrdersParams {
  page?: number;
  limit?: number;
  order_status?: BackendOrderStatus;
  payment_status?: 'PAID' | 'UNPAID';
  order_source?: 'WALK_IN' | 'WHATSAPP';
  q?: string;
  from?: string;
  to?: string;
  sort_by?: 'created_at' | 'estimated_completion_at' | 'total_price';
  sort_order?: 'asc' | 'desc';
}

export interface OrdersListMeta {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface OrdersListResult {
  items: CreatedOrderData[];
  meta: OrdersListMeta;
}

export interface UpdateOrderStatusPayload {
  order_status: BackendOrderStatus;
  allow_unpaid_completion?: boolean;
  reason?: string | null;
}

export interface UpdateOrderStatusResult {
  data: CreatedOrderData;
  message: string;
  changed: boolean;
  previous_status?: BackendOrderStatus;
}

export interface CreateTransactionPayload {
  order_id: string;
  payment_method: PaymentMethod;
  amount: number;
  notes?: string | null;
}

export interface CreatedTransactionData {
  transaction: {
    id: string;
    order_id: string;
    payment_method: PaymentMethod;
    amount: number;
    paid_at: string;
    idempotency_key?: string | null;
    notes?: string | null;
    recorded_by?: string | null;
  };
  order: {
    id: string;
    order_code: string;
    tracking_code?: string | null;
    total_price: number;
    amount_paid: number;
    amount_due: number;
    payment_status: 'UNPAID' | 'PAID';
  };
}

export interface CreateTransactionResult {
  data: CreatedTransactionData;
  message: string;
  replayed: boolean;
}

export interface TransactionLedgerOrderSummary {
  id: string;
  order_code: string;
  tracking_code: string | null;
  customer_name: string;
  order_status: BackendOrderStatus;
  payment_status: 'UNPAID' | 'PAID';
  total_price: number;
}

export interface TransactionLedgerRecorder {
  id: string;
  name: string;
  role: UserRole;
}

export interface TransactionLedgerItem {
  id: string;
  order_id: string;
  payment_method: PaymentMethod;
  amount: number;
  paid_at: string;
  recorded_by: string | null;
  notes: string | null;
  idempotency_key: string | null;
  created_at: string;
  order: TransactionLedgerOrderSummary;
  recorder: TransactionLedgerRecorder | null;
}

export interface FetchTransactionsParams {
  page?: number;
  limit?: number;
  from?: string;
  to?: string;
  payment_method?: PaymentMethod;
  order_id?: string;
  recorded_by?: string;
  q?: string;
  include_cancelled?: boolean;
}

export interface TransactionsListMeta {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
  total_amount: number;
}

export interface TransactionsListResult {
  items: TransactionLedgerItem[];
  meta: TransactionsListMeta;
}

export type CashierPaymentSchedule = 'FULL' | 'DP' | 'LATER';

export interface SubmittedReceipt {
  orderId: string;
  orderCode: string;
  trackingCode?: string | null;
  customerName: string;
  customerPhone: string;
  serviceTab: ServiceTab;
  washModeLabel: string;
  packageLabel: string;
  weightKg: number;
  pricePerKg: number;
  rawKiloanPrice: number;
  additionalFee?: number;
  customSatuanPrice?: number;
  selectedSatuan: SelectedSatuanItem[];
  customDryCleanPrice?: number;
  selectedDryClean?: SelectedSatuanItem[];
  subtotalRaw: number;
  roundingDelta: number;
  totalPrice: number;
  paymentStatus: 'PAID' | 'UNPAID';
  paymentMethod: PaymentMethod | null;
  amountPaid?: number;
  amountDue?: number;
  cashReceived: number;
  changeAmount: number;
  estimateDateLabel: string;
  estimateTimeLabel: string;
  cashierName?: string;
  notes: string;
  createdAt: string;
}

export type ToastType = 'success' | 'error' | 'info';

export interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  description?: string;
}

// ---------------------------------------------------------------------------
// Auth, Daftar Pesanan, Chat Parser WA, Nota Publik, & Rekap Kas
// ---------------------------------------------------------------------------

export type UserRole = 'STAFF' | 'OWNER';

export interface AuthUser {
  id?: string;
  name: string;
  initials: string;
  email: string;
  username: string;
  role: UserRole;
  shiftLabel: string;
}

export type UiOrderStatus =
  | 'RECEIVED'
  | 'WASHING'
  | 'IRONING'
  | 'READY_PICKUP'
  | 'READY_DELIVERY'
  | 'COMPLETED'
  | 'CANCELLED';

export interface OrderRecord {
  id: string;
  orderCode: string;
  trackingCode?: string | null;
  customerName: string;
  customerPhone: string;
  pickupAddress?: string | null;
  orderSource: 'WALK_IN' | 'WHATSAPP';
  serviceSummary: string;
  serviceTab: ServiceTab;
  washModeLabel: string;
  packageLabel: string;
  weightKg: number;
  pricePerKg: number;
  rawKiloanPrice: number;
  additionalFee?: number;
  customSatuanPrice?: number;
  selectedSatuan: SelectedSatuanItem[];
  customDryCleanPrice?: number;
  selectedDryClean?: SelectedSatuanItem[];
  subtotalRaw: number;
  roundingDelta: number;
  totalPrice: number;
  paymentStatus: 'PAID' | 'UNPAID';
  paymentMethod: PaymentMethod | null;
  amountPaid?: number;
  amountDue?: number;
  cashReceived: number;
  changeAmount: number;
  status: UiOrderStatus;
  backendStatus?: BackendOrderStatus;
  statusReason?: string | null;
  estimateSource?: EstimateSource;
  createdAtLabel: string;
  estimateDateLabel: string;
  estimateTimeLabel: string;
  estimateShortLabel: string;
  cashierName: string;
  notes: string;
}

export type AiIntentType =
  | 'PEMESANAN'
  | 'TANYA_STATUS'
  | 'TANYA_TARIF'
  | 'KELUHAN'
  | 'OUT_OF_DOMAIN';

export interface AiParsedDraft {
  intent: AiIntentType;
  confidence: number;
  isFallback: boolean;
  elapsedSeconds: number;
  customerName: string;
  customerNameConf: number;
  customerPhone: string;
  pickupAddress: string;
  pickupAddressConf: number;
  clothingType: ClothingType;
  washMode: KiloanWashMode;
  speedPackage: SpeedPackage;
  hasTreatment: boolean;
  serviceName?: string | null;
  serviceConf: number;
  estimatedWeightKg: number;
  satuanItems: Array<{ itemId: string; name: string; price: number; quantity: number }>;
  satuanConf: number;
  pickupScheduleLabel: string;
  pickupScheduleHint: string;
  notes: string;
  notesConf: number;
  needsManualReview: boolean;
  orderReference?: string | null;
}

export interface ChatParserHistoryItem {
  id: string;
  initials: string;
  customerName: string;
  customerPhone: string;
  intent: AiIntentType;
  timeLabel: string;
  rawText: string;
}

export type DashboardPeriod = 'TODAY' | '7D' | 'MONTH' | 'CUSTOM';

export interface RevenueTrendPoint {
  label: string;
  dateIso?: string;
  current: number;
  previous: number;
  billed?: number;
  orders?: number;
  weightKg?: number;
  cash: number;
  qris: number;
  bcaTransfer: number;
  transactions: number;
}

export interface ServiceDistRow {
  code: string;
  name: string;
  orders: number;
  percentage: number;
  weightKg?: number;
  billed?: number;
}

export interface LoadProjectionDay {
  dayLabel: string;
  dateIso?: string;
  predictedOrders: number;
  predictedWeightKg: number;
  predictedRevenueRp?: number | null;
  isPeak: boolean;
}

export interface PredictChurnRequest {
  frequency: number;
  total_belanja_rp: number;
  rata_belanja_rp: number;
  total_berat_kg: number;
  rata_berat_kg: number;
  rasio_express_kilat?: number;
  rasio_satuan?: number;
  freq_layanan_tambahan?: number;
  rata_jeda_hari?: number;
  recency_hari: number;
  tenure_hari: number;
}

export interface PredictChurnResponse {
  status: string;
  is_churn: boolean;
  churn_probability: number;
  risk_level: 'LOW' | 'MEDIUM' | 'HIGH' | string;
  recommended_action: string;
  is_fallback: boolean;
}

export type ChurnRiskLevel = 'HIGH' | 'MEDIUM' | 'LOW';

export interface BackendChurnPrediction {
  is_churn: boolean;
  churn_probability: number;
  risk_level: ChurnRiskLevel | string;
  recommended_action: string;
  is_fallback: boolean;
}

export interface BackendCustomerChurnItem {
  customer_phone: string;
  customer_phone_masked: string;
  wa_number: string;
  customer_name: string;
  order_count: number;
  first_order_at: string;
  last_order_at: string;
  rfm: PredictChurnRequest;
  prediction: BackendChurnPrediction;
}

export interface ChurnRiskListMeta {
  as_of: string;
  timezone: string;
  limit: number;
  min_recency_days: number;
  risk_level: ChurnRiskLevel | null;
  total_candidates: number;
  evaluated_candidates: number;
  fallback_count: number;
  deadline_exceeded: boolean;
  circuit_open: boolean;
  is_fallback: boolean;
}

export interface FetchChurnRiskListParams {
  limit?: number;
  min_recency_days?: number;
  risk_level?: ChurnRiskLevel;
}

export interface ChurnRiskListResult {
  items: BackendCustomerChurnItem[];
  meta: ChurnRiskListMeta;
}

export interface CustomerPhoneChurnRiskData {
  customer_phone: string;
  customer_phone_masked: string;
  wa_number: string;
  customer_name: string | null;
  is_new_customer: boolean;
  order_count: number;
  first_order_at: string | null;
  last_order_at: string | null;
  rfm: PredictChurnRequest | null;
  prediction: BackendChurnPrediction | null;
}

export interface ChurnRiskCustomer {
  id: string;
  customerName: string;
  customerPhone: string;
  customerPhoneMasked?: string;
  waNumber?: string;
  frequency: number;
  recencyHari: number;
  totalBelanjaRp: number;
  totalWeightKg?: number;
  churnProbability: number;
  riskLevel: ChurnRiskLevel;
  recommendedAction: string;
  isFallback?: boolean;
  isChurn?: boolean;
  lastOrderAt?: string;
  rfmFeatures?: PredictChurnRequest;
}

export interface DailyCashRow {
  dateLabel: string;
  ordersCount: number;
  cash: number;
  qris: number;
  bcaTransfer: number;
  total: number;
}

export interface CashReportPeriod {
  from: string;
  to: string;
  timezone: string;
  days: number;
  label: string;
}

export interface CashReportMethodRow {
  method: PaymentMethod;
  label: string;
  amount: number;
  amount_label: string;
  transactions: number;
}

export interface CashReportDailyRow {
  date: string;
  label: string;
  cash: number;
  qris: number;
  bca_transfer: number;
  total: number;
  total_label: string;
  transactions: number;
}

export interface CashReportTransactionRow {
  no: number;
  paid_at: string;
  paid_at_label: string;
  order_code: string;
  customer_name: string;
  service_label: string;
  payment_method: PaymentMethod;
  payment_method_label: string;
  amount: number;
  amount_label: string;
}

export interface CashReportData {
  report: {
    title: string;
    business_name: string;
    period: CashReportPeriod;
    generated_at: string;
    generated_at_label: string;
  };
  summary: {
    cash_in_total: number;
    cash_in_total_label: string;
    transactions: number;
  };
  by_method: CashReportMethodRow[];
  operational: {
    orders: number;
    total_weight_kg: number;
    total_billed: number;
    total_billed_label: string;
    outstanding: number;
    outstanding_label: string;
  };
  daily: CashReportDailyRow[];
  transactions: CashReportTransactionRow[];
  is_empty: boolean;
  empty_message: string | null;
}

export interface DashboardData {
  periodLabel: string;
  previousPeriodLabel: string;
  totalCashIn: number;
  totalBilled: number;
  totalOrdersCount: number;
  totalWeightKg: number;
  cashInDeltaLabel: string;
  transactionCount: number;
  avgOrdersPerDay: number;
  avgPerOrder: number;
  avgPerOrderNote: string;
  unpaidTotal: number;
  unpaidCount: number;
  methodBreakdown: Record<PaymentMethod, { amount: number; transactions: number }>;
  trendSeries: RevenueTrendPoint[];
  peakDayLabel: string;
  serviceDistribution: ServiceDistRow[];
  serviceInsight: string;
  loadProjection: LoadProjectionDay[];
  loadSource: 'MODEL' | 'BASELINE';
  loadInsightTitle: string;
  loadInsightDesc: string;
  churnRisks: ChurnRiskCustomer[];
  dailyRows: DailyCashRow[];
  isFromBackend: boolean;
}

// ---------------------------------------------------------------------------
// Antrean Pick-Up & AI 4-Intent Router Inbox (Owner UAT Iteration)
// ---------------------------------------------------------------------------

export type PickupLocationType = 'POS_WISMA_SANI' | 'OUTLET' | 'RUMAH';

export type PickupBagType =
  | 'TOTEBAG_JB'
  | 'KANTONG_PLASTIK'
  | 'TAS_KAIN_SENDIRI'
  | 'LAINNYA';

export type PickupQueueStatus = 'MENUNGGU_TIMBANG' | 'MENUNGGU_JEMPUT';

export interface PickupChecklistEntry {
  id: string;
  label: string;
  quantity: number;
}

export interface PickupAlertTag {
  label: string;
  variant: 'info' | 'warning' | 'danger';
  kind: 'location' | 'warning' | 'urgent' | 'satuan';
}

export interface PickupQueueItem {
  id: string;
  orderCode: string;
  receivedTime: string;
  dateTimeLabel?: string;
  createdAt?: string;
  source?: 'PUBLIC_FORM' | 'WEB_CHAT';
  customerName: string;
  customerPhone: string;
  locationType: PickupLocationType;
  pickupLocation: string;
  bagType: PickupBagType;
  bagLabel: string;
  checklist: PickupChecklistEntry[];
  totalPieces: number;
  detectedSatuan: Array<{ itemId: string; name: string; price: number; quantity: number }>;
  note: string;
  aiTags: PickupAlertTag[];
  status: PickupQueueStatus;
}

export type AiInboxStatus =
  | 'MENUNGGU_FORM'
  | 'MENUNGGU_ADMIN'
  | 'DIBALAS_ADMIN'
  | 'DIJAWAB_OTOMATIS'
  | 'ESKALASI_OWNER'
  | 'DITOLAK_SOPAN'
  | 'MASUK_ANTREAN';

export interface LiveChatThreadMessage {
  id: string;
  sender: 'customer' | 'bot' | 'admin';
  senderName?: string;
  senderRole?: UserRole;
  text: string;
  timeLabel: string;
  dateTimeLabel?: string;
  createdAt?: string;
  state?: 'sent' | 'text' | 'guardrail' | 'error';
  richBlock?: ChatRichBlock;
  sourceMeta?: ChatMetaIntent;
}

export interface AiInboxMessage {
  id: string;
  initials: string;
  customerName: string;
  customerPhone: string;
  timeLabel: string;
  dateTimeLabel?: string;
  createdAt?: string;
  rawText: string;
  intent: AiIntentType;
  confidence: number;
  isFallback: boolean;
  status: AiInboxStatus;
  routeLabel: string;
  suggestedReply: string;
  extractedDraft?: AiParsedDraft;
  source?: 'WHATSAPP' | 'WEB_CHAT';
  sessionId?: string;
  messages?: LiveChatThreadMessage[];
  aiEnabled?: boolean;
  unreadByAdmin?: number;
  unreadByCustomer?: number;
  ownerNotified?: boolean;
}

// ---------------------------------------------------------------------------
// Asisten JB Laundry Chatbot Widget (Server-Driven UI Blocks & Chat Head)
// ---------------------------------------------------------------------------

export type ChatMetaIntent =
  | 'INFO_LAYANAN'
  | 'INFO_FAQ'
  | 'PEMESANAN'
  | 'LACAK_STATUS'
  | 'KELUHAN'
  | 'FALLBACK';

export type ChatPriceTableMode = 'kiloan' | 'satuan' | 'setrika_treatment';

export interface ChatPriceRow {
  label: string;
  price: string;
  highlighted?: boolean;
  dividerBefore?: boolean;
}

export interface ChatPrefillData {
  customerName?: string;
  pickupAddress?: string;
  locationType?: PickupLocationType;
  locationLabel?: string;
  speedLabel?: string;
  satuanLabel?: string;
  note?: string;
  tags: string[];
}

export type ChatRichBlock =
  | {
      kind: 'price_table';
      mode: ChatPriceTableMode;
      rows: ChatPriceRow[];
      footnote: string;
    }
  | {
      kind: 'action_card';
      variant: 'pickup_form' | 'pickup_prefilled' | 'whatsapp_handoff';
      title: string;
      description: string;
      ctaLabel: string;
      prefill?: ChatPrefillData;
      waUrl?: string;
    }
  | {
      kind: 'order_status';
      variant: 'in_progress' | 'ready' | 'not_found' | 'cancelled';
      orderId?: string;
      orderCode?: string;
      trackingCode?: string;
      statusLabel?: string;
      serviceText?: string;
      timeLabelKey?: 'Estimasi' | 'Selesai' | 'Masuk';
      timeText?: string;
      paymentLabelKey?: 'Tagihan' | 'Pembayaran';
      paymentText?: string;
      noteText?: string;
      waUrl?: string;
    }
  | {
      kind: 'complaint_ticket';
      ticketCode: string;
      summary: string;
      waUrl: string;
    };

export interface ChatQuickChipItem {
  id: string;
  label: string;
  prompt?: string;
  variant: 'default' | 'contextual';
  action?: 'OPEN_PICKUP' | 'SEND_PROMPT';
  prefill?: ChatPrefillData;
}

export interface ChatWidgetMessage {
  id: string;
  role: 'user' | 'bot' | 'admin';
  senderName?: string;
  senderRole?: UserRole;
  state?: 'sent' | 'text' | 'guardrail' | 'error';
  text: string;
  timeLabel: string;
  richBlock?: ChatRichBlock;
  sourceMeta?: ChatMetaIntent;
  retryPrompt?: string;
}

// ---------------------------------------------------------------------------
// AI Contextual WhatsApp Draft Message (POST /api/v1/ai/draft-message)
// ---------------------------------------------------------------------------

export type AiDraftMessageContext =
  | 'ORDER_CONFIRMATION'
  | 'READY_PICKUP'
  | 'PAYMENT_REMINDER'
  | 'CHURN_WINBACK';

export type AiDraftMessageSource =
  | 'FASTAPI_LLM'
  | 'FASTAPI_FALLBACK'
  | 'FALLBACK_RECEIPT'
  | 'LOCAL_TEMPLATE';

export interface GenerateAiDraftMessageRequest {
  context?: AiDraftMessageContext;
  order_id?: string;
  order_code?: string | null;
  customer_name?: string;
  customer_phone?: string | null;
  service_name?: string;
  total_price?: number;
  estimated_completion?: string;
  payment_status?: 'LUNAS' | 'BELUM_LUNAS';
  recency_hari?: number;
}

export interface AiDraftMessageData {
  context: AiDraftMessageContext;
  order_id: string | null;
  order_code: string | null;
  draft_text: string;
  wa_link: string | null;
  receipt_url: string | null;
  is_fallback: boolean;
  source: AiDraftMessageSource;
}
