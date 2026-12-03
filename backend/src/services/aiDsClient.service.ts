/**
 * AI & Data Science Client Service
 * Menjembatani Express Backend Gateway -> FastAPI Microservice (AI & DS)
 * 
 * Mematuhi Rubrik & Kontrak API Devano Abinaya Fathan:
 * 1. Backend Gateway Pattern: Seluruh request AI & DS wajib lewat Express.
 * 2. Persistensi Riwayat AI: Mencatat hasil inferensi ke database (ai_parsing_logs).
 * 3. Graceful Fallback: Jika FastAPI down atau timeout, sistem tetap beroperasi
 *    dengan pesan terstruktur dan kalkulasi default.
 */

import { Prisma } from '@prisma/client';
import fastApiClient from '../config/axios';
import prisma from '../config/prisma';
import {
  WhatsAppIntent,
  ServiceCode,
  ParseChatData,
  ParseChatApiResponse,
  PredictTurnaroundRequest,
  PredictDemandRequest,
} from '../types/aiDs.types';

export interface ParseChatParams {
  rawChatText: string;
  requestedBy?: string | null;
}

export interface TurnaroundPredictionResult {
  predictedHours: number;
  confidenceInterval: [number, number] | null;
  isFallback: boolean;
  warning?: string;
}

export interface DemandPredictionResult {
  predictedTotalKg: number | null;
  predictedOrders: number | null;
  isFallback: boolean;
  warning?: string;
}

export class AiDsClientService {
  /**
   * 1. Parsing Pesan WhatsApp (Intent Classification & Named Entity Recognition)
   * Memanggil FastAPI endpoint: POST /api/v1/parse-chat
   */
  async parseWhatsAppChat({ rawChatText, requestedBy = null }: ParseChatParams): Promise<ParseChatApiResponse> {
    let parsedData: ParseChatData;
    let isFallback = false;
    let serverMessage = 'Teks pesan WhatsApp berhasil diurai oleh model AI NLP.';

    try {
      // 1. Panggil endpoint FastAPI AI sesuai kontrak terbaru
      const response = await fastApiClient.post<{
        status: string;
        message?: string;
        data: ParseChatData;
        meta?: { log_id?: string; is_fallback?: boolean };
      }>('/api/v1/parse-chat', {
        text: rawChatText,
      });

      if (response.data?.data) {
        parsedData = response.data.data;
        serverMessage = response.data.message || serverMessage;
      } else {
        throw new Error('Format respons FastAPI tidak memuat objek data');
      }
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      console.warn(`[WARN] [AI Service Fallback Triggered] Gagal menghubungi layanan AI: ${errorMessage}`);
      isFallback = true;
      serverMessage = 'Layanan AI NLP sedang offline. Menggunakan parser fallback lokal.';

      // Fallback parser cerdas berbasis keyword & regex
      const lower = rawChatText.toLowerCase();

      // Penentuan intent baku
      let detectedIntent: WhatsAppIntent = 'PEMESANAN';
      if (lower.includes('status') || lower.includes('selesai')) {
        detectedIntent = 'TANYA_STATUS';
      } else if (lower.includes('harga') || lower.includes('tarif')) {
        detectedIntent = 'TANYA_TARIF';
      } else if (lower.includes('komplain') || lower.includes('rusak')) {
        detectedIntent = 'KELUHAN';
      }

      // Penentuan kode layanan & nama layanan
      let serviceCode: ServiceCode = 'CKR';
      let serviceName = 'Cuci Komplit Reguler';
      if (lower.includes('kilat')) {
        serviceCode = 'CKK';
        serviceName = 'Cuci Komplit Kilat';
      } else if (lower.includes('express') || lower.includes('cepat')) {
        serviceCode = 'CKE';
        serviceName = 'Cuci Komplit Express';
      }

      // Ekstraksi berat estimasi jika terdeteksi pola angka + kg
      const weightMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*kg/);
      const estimatedWeight = weightMatch ? parseFloat(weightMatch[1].replace(',', '.')) : 3.0;

      parsedData = {
        intent: detectedIntent,
        confidence: 0.65,
        entities: {
          customer_name: 'Pelanggan WhatsApp (Auto-Fallback)',
          service_code: serviceCode,
          service_name: serviceName,
          estimated_weight_kg: estimatedWeight,
          pickup_address: null,
          needs_manual_review: true,
          notes: 'Dihasilkan oleh fallback parser lokal karena microservice AI sedang tidak merespons.',
        },
      };
    }

    // 2. Persistensi riwayat layanan Gen AI ke PostgreSQL
    let savedLog: { id: string } | null = null;
    try {
      savedLog = await prisma.aiParsingLog.create({
        data: {
          raw_chat_text: rawChatText,
          detected_intent: parsedData.intent,
          confidence_score: parsedData.confidence,
          extracted_entities: parsedData.entities as unknown as Prisma.InputJsonValue,
          is_fallback: isFallback,
          requested_by: requestedBy,
        },
        select: { id: true },
      });
    } catch (dbError: unknown) {
      const dbErrorMessage = dbError instanceof Error ? dbError.message : String(dbError);
      console.warn(`[WARN] [AI Log Persistence] Gagal menyimpan log inferensi AI ke basis data: ${dbErrorMessage}`);
    }

    // 3. Kembalikan format respons terstandarisasi
    return {
      status: isFallback ? 'fallback' : 'success',
      message: serverMessage,
      data: parsedData,
      meta: {
        log_id: savedLog?.id ?? null,
        is_fallback: isFallback,
      },
    };
  }

  /**
   * 2. Prediksi Turnaround Time (Target MAE < 4 jam dari Tim DS)
   * Memanggil FastAPI endpoint: POST /api/v1/predict-turnaround
   */
  async predictTurnaroundTime({
    service_package,
    weight_kg,
    queue_count = 0,
  }: PredictTurnaroundRequest): Promise<TurnaroundPredictionResult> {
    try {
      const response = await fastApiClient.post<{
        predicted_hours: number;
        confidence_interval?: [number, number] | null;
      }>('/api/v1/predict-turnaround', {
        service_package,
        weight_kg,
        queue_count,
      });

      return {
        predictedHours: response.data.predicted_hours,
        confidenceInterval: response.data.confidence_interval ?? null,
        isFallback: false,
      };
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      console.warn(`[WARN] [DS Service Fallback] Gagal memperoleh prediksi turnaround time: ${errorMessage}`);

      // SLA standar Project Hub: Reguler 72 jam, Express 24 jam, Kilat 12 jam.
      let baseHours = 72;
      if (service_package === 'EXPRESS') baseHours = 24;
      if (service_package === 'KILAT') baseHours = 12;

      const additionalHours = Math.ceil(queue_count * 0.5);
      const totalEstimatedHours = baseHours + additionalHours;

      return {
        predictedHours: totalEstimatedHours,
        confidenceInterval: null,
        isFallback: true,
        warning: 'Microservice Data Science tidak terjangkau. Estimasi dihitung menggunakan aturan standar operasional.',
      };
    }
  }

  /**
   * 3. Prediksi Beban Permintaan Harian (Demand Prediction dari Tim DS)
   * Memanggil FastAPI endpoint: POST /api/v1/predict-demand
   */
  async predictDailyDemand({ date }: PredictDemandRequest): Promise<DemandPredictionResult> {
    try {
      const response = await fastApiClient.post<{
        predicted_total_kg: number | null;
        predicted_orders: number | null;
      }>('/api/v1/predict-demand', {
        date,
      });

      return {
        predictedTotalKg: response.data.predicted_total_kg,
        predictedOrders: response.data.predicted_orders,
        isFallback: false,
      };
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      console.warn(`[WARN] [DS Demand Fallback] Microservice prediksi permintaan tidak merespons: ${errorMessage}`);
      return {
        predictedTotalKg: null,
        predictedOrders: null,
        isFallback: true,
        warning: 'Layanan prediksi permintaan harian sedang tidak aktif.',
      };
    }
  }
}

export const aiDsClient: AiDsClientService = new AiDsClientService();
export default aiDsClient;
