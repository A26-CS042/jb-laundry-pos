/**
 * Kontrak Tipe Data Integrasi AI & Data Science (FastAPI Microservice)
 * Sesuai tinjauan arsitektur dan kontrak endpoint Devano Abinaya Fathan
 */

export type WhatsAppIntent = 'PEMESANAN' | 'TANYA_STATUS' | 'TANYA_TARIF' | 'KELUHAN';
export type ServiceCode = 'CKR' | 'CKE' | 'CKK' | 'CKLR' | 'SPR' | 'BC' | 'SPT' | 'JAS';

export interface ParsedWhatsAppEntities {
  customer_name: string | null;
  service_code: ServiceCode | string;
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

export interface ParseChatApiResponse {
  status: 'success' | 'fallback';
  message: string;
  data: ParseChatData;
  meta: {
    log_id: string | null;
    is_fallback: boolean;
  };
}

export interface PredictTurnaroundRequest {
  service_package: string;
  weight_kg: number;
  queue_count?: number;
}

export interface PredictTurnaroundResponse {
  status: string;
  predicted_hours: number;
  confidence_interval?: [number, number] | null;
}

export interface PredictDemandRequest {
  date: string;
}

export interface PredictDemandResponse {
  status: string;
  predicted_total_kg: number | null;
  predicted_orders: number | null;
}
