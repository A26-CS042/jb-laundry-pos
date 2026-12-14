/**
 * Kontrak Tipe Data Integrasi AI & Data Science (FastAPI Microservice)
 * Selaras dengan A26-CS042/ai-service (devano & nabil) & backend 3-dimensi DS.
 */

import { AdditionalService, ClothingType, LaundryType } from '@prisma/client';

export type WhatsAppIntent =
  | 'PEMESANAN'
  | 'TANYA_STATUS'
  | 'TANYA_TARIF'
  | 'KELUHAN'
  | 'OUT_OF_DOMAIN';

export interface ParsedWhatsAppEntities {
  customer_name: string | null;
  clothing_type: ClothingType | null;
  laundry_type: LaundryType | null;
  additional_service: AdditionalService | null;
  service_name: string | null;
  estimated_weight_kg: number | null;
  pickup_address: string | null;
  needs_manual_review: boolean;
  notes: string | null;
}

export interface ParseChatData {
  intent: WhatsAppIntent;
  confidence: number;
  entities: ParsedWhatsAppEntities;
}

export interface FastApiParseChatResponse {
  status: string;
  intent: WhatsAppIntent;
  confidence: number;
  entities: ParsedWhatsAppEntities;
  is_fallback?: boolean;
  processing_time_ms?: number;
  message?: string;
  data?: ParseChatData;
}

export interface ParseChatApiResponse {
  status: 'success' | 'fallback';
  message: string;
  data: ParseChatData;
  meta: {
    log_id: string | null;
    is_fallback: boolean;
  };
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

export interface DailyHistoryRecord {
  Tanggal: string;
  Total_Berat_kg: number;
  Total_Transaksi: number;
  Total_Omzet_Rp: number;
}

export interface PredictDemandRequest {
  n_days?: number;
  history?: DailyHistoryRecord[];
  as_of?: string;
  targetDate?: string;
}

export interface DailyForecastItem {
  Tanggal: string;
  Hari: string;
  Total_Berat_kg: number;
  Total_Berat_kg_low?: number;
  Total_Berat_kg_high?: number;
  Total_Transaksi: number;
  Total_Transaksi_low?: number;
  Total_Transaksi_high?: number;
  Total_Omzet_Rp: number;
  Total_Omzet_Rp_low?: number;
  Total_Omzet_Rp_high?: number;
}

export interface PredictDemandResponse {
  status: string;
  horizon_days: number;
  data_source: string;
  forecasts: DailyForecastItem[];
  is_fallback: boolean;
  processing_time_ms?: number;
}

export interface WebsiteChatMessageInput {
  role: 'user' | 'assistant';
  content: string;
}

export interface WebsiteChatRequest {
  session_id?: string | null;
  messages: WebsiteChatMessageInput[];
}

export interface WebsiteChatServerAction {
  type: 'LOOKUP_ORDER' | 'CREATE_COMPLAINT';
  order_id?: string | null;
  customer_name?: string | null;
  complaint_summary?: string | null;
}

export interface WebsiteChatAssistantMessage {
  role: 'assistant';
  text: string;
  blocks: Array<Record<string, unknown>>;
  meta: {
    routing_zone: string;
    classifier_top_intent: string;
    classifier_confidence: number;
    classifier_margin: number;
    classifier_entropy: number;
    resolved_intents: string[];
    source_label: string;
    rag_used: boolean;
    retrieved_doc_ids?: string[];
    kb_source?: string;
    is_fallback: boolean;
    processing_time_ms: number;
  };
  quick_replies: string[];
}

export interface WebsiteChatFastApiResponse {
  status: string;
  session_id: string | null;
  message: WebsiteChatAssistantMessage;
  server_action?: WebsiteChatServerAction | null;
}

/** Status tanpa data pribadi, untuk pencarian dengan kode lacak 8 karakter acak. */
export interface ChatOrderStatusItem {
  order_code: string;
  tracking_code: string;
  order_status: string;
  payment_status: string;
  created_at: string;
}

/** Hanya untuk pencarian dengan UUID order: pemegang UUID memang sudah bisa membuka nota publiknya. */
export interface ChatOrderReceiptItem extends ChatOrderStatusItem {
  id: string;
  customer_name: string;
  total_price: number;
  receipt_url: string;
}

export type ChatOrderLookupItem = ChatOrderStatusItem | ChatOrderReceiptItem;

export type ChatOrderLookupMatch = 'ORDER_ID' | 'TRACKING_CODE';

export type ChatOrderLookupReason =
  | 'ORDER_REFERENCE_REQUIRED'
  | 'INVALID_ORDER_REFERENCE'
  | 'NOT_FOUND'
  | 'LOOKUP_UNAVAILABLE';

export type WebsiteChatServerActionResult =
  | {
      type: 'LOOKUP_ORDER';
      found: boolean;
      matched_by: ChatOrderLookupMatch | null;
      reason: ChatOrderLookupReason | null;
      orders: ChatOrderLookupItem[];
    }
  | {
      type: 'CREATE_COMPLAINT';
      recorded: boolean;
      log_id: string | null;
      order_id: string | null;
      complaint_summary: string | null;
    };
