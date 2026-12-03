/**
 * AI & Data Science Client Service
 * Menjembatani Express Backend Gateway -> FastAPI Microservice (AI & DS)
 *
 * Mematuhi arsitektur tim A26-CS042:
 * 1. Backend Gateway Pattern: Seluruh request AI & DS wajib lewat Express.
 * 2. Persistensi Riwayat AI: Mencatat hasil inferensi ke database (ai_parsing_logs).
 * 3. Graceful Fallback: Jika FastAPI down atau timeout, sistem tetap beroperasi
 *    dengan pesan terstruktur dan kalkulasi/heuristik default.
 */

import { AdditionalService, ClothingType, LaundryType, Prisma } from '@prisma/client';
import fastApiClient from '../config/axios';
import prisma from '../config/prisma';
import {
  DailyForecastItem,
  FastApiParseChatResponse,
  ParseChatApiResponse,
  ParseChatData,
  PredictChurnRequest,
  PredictChurnResponse,
  PredictDemandRequest,
  PredictDemandResponse,
  WebsiteChatFastApiResponse,
  WebsiteChatMessageInput,
  WhatsAppIntent,
} from '../types/aiDs.types';

export interface ParseChatParams {
  rawChatText: string;
  requestedBy?: string | null;
}

export interface DemandPredictionResult {
  predictedTotalKg: number | null;
  predictedOrders: number | null;
  predictedRevenueRp: number | null;
  dataSource: string | null;
  forecasts: DailyForecastItem[];
  isFallback: boolean;
  warning?: string;
}

export interface WebsiteChatParams {
  sessionId?: string | null;
  messages: WebsiteChatMessageInput[];
  requestedBy?: string | null;
}

export interface WebsiteChatGatewayData extends WebsiteChatFastApiResponse {
  reply: string;
  intent: string;
  is_fallback: boolean;
  ui_block: Record<string, unknown> | null;
  quick_replies: Array<{ label: string; prompt: string }>;
}

const LAUNDRY_KEYWORDS_RE =
  /laundry|londri|cuci|setrika|gosok|jemput|antar|pos|totebag|sprei|bed\s*cover|bedcover|sepatu|jas|kemeja|kaos|celana|handuk|kg|kilo|reguler|express|ekspres|kilat|nota|pesanan|order|komplain|keluhan|rusak|noda|harga|tarif/;

const detectLocalIntent = (rawText: string): WhatsAppIntent => {
  const lower = rawText.toLowerCase();
  if (/komplain|keluh|rusak|luntur|hilang|kecewa|bau|sobek/.test(lower)) {
    return 'KELUHAN';
  }
  if (/status|sudah selesai|udah jadi|kapan selesai|jadi belum|lacak/.test(lower)) {
    return 'TANYA_STATUS';
  }
  if (/harga|tarif|berapa|biaya|daftar layanan|bisa cuci/.test(lower)) {
    return 'TANYA_TARIF';
  }
  if (LAUNDRY_KEYWORDS_RE.test(lower)) {
    return 'PEMESANAN';
  }
  return 'OUT_OF_DOMAIN';
};

const parseLocally3D = (rawChatText: string): ParseChatData => {
  const lower = rawChatText.toLowerCase();
  const intent = detectLocalIntent(rawChatText);

  let laundryType: LaundryType | null = 'REGULER';
  let additionalService: AdditionalService | null = 'TIDAK_ADA';
  let serviceName: string | null = 'Cuci Komplit Reguler';

  if (intent !== 'PEMESANAN') {
    laundryType = null;
    additionalService = null;
    serviceName = null;
  } else {
    if (/setrika\s*(?:aja|saja)|cuma\s*setrika|gosok\s*(?:aja|saja)/.test(lower)) {
      laundryType = 'KHUSUS';
      if (/kilat/.test(lower)) {
        additionalService = 'SETRIKA_KILAT';
        serviceName = 'Setrika Kilat';
      } else if (/express|ekspres|cepat/.test(lower)) {
        additionalService = 'SETRIKA_EXPRESS';
        serviceName = 'Setrika Express';
      } else {
        additionalService = 'SETRIKA';
        serviceName = 'Setrika';
      }
    } else {
      if (/kilat|12\s*jam/.test(lower)) {
        laundryType = 'KILAT';
        serviceName = 'Cuci Komplit Kilat';
      } else if (/express|ekspres|24\s*jam|cepat/.test(lower)) {
        laundryType = 'EXPRESS';
        serviceName = 'Cuci Komplit Express';
      }

      if (/treatment|noda/.test(lower)) {
        additionalService = 'TREATMENT';
        serviceName = `${serviceName} + Treatment`;
      } else if (/cuci\s*(?:aja|saja)|tanpa\s*setrika/.test(lower)) {
        additionalService = 'LAINNYA';
      }
    }
  }

  const hasSatuan = /bed\s*cover|bedcover|sprei|selimut|gorden|jas|sepatu|tas|boneka/.test(lower);
  const weightMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|kilo)/);
  const estimatedWeight = weightMatch ? parseFloat(weightMatch[1].replace(',', '.')) : null;

  let clothingType: ClothingType | null = null;
  if (intent === 'PEMESANAN') {
    if (hasSatuan && estimatedWeight && estimatedWeight > 0) {
      clothingType = 'BIASA_SATUAN';
    } else if (hasSatuan && !estimatedWeight) {
      clothingType = 'SATUAN';
    } else {
      clothingType = 'BIASA';
    }
  }

  let fallbackNote = 'Dihasilkan oleh parser fallback lokal karena layanan AI sedang tidak merespons.';
  if (intent === 'TANYA_STATUS') fallbackNote = 'Pelanggan menanyakan status pengerjaan cucian.';
  else if (intent === 'TANYA_TARIF') fallbackNote = 'Pelanggan menanyakan informasi tarif atau jenis layanan.';
  else if (intent === 'KELUHAN') fallbackNote = 'Perhatian: Pesan terdeteksi sebagai keluhan/komplain pelanggan.';
  else if (intent === 'OUT_OF_DOMAIN') fallbackNote = 'Pesan terdeteksi di luar topik operasional laundry (Out-of-Domain).';

  return {
    intent,
    confidence: 0.65,
    entities: {
      customer_name: null,
      clothing_type: clothingType,
      laundry_type: laundryType,
      additional_service: additionalService,
      service_name: serviceName,
      estimated_weight_kg: estimatedWeight,
      pickup_address: null,
      needs_manual_review: true,
      notes: fallbackNote,
    },
  };
};

const buildChatFallback = (sessionId: string | null, messages: WebsiteChatMessageInput[]): WebsiteChatFastApiResponse => {
  const lastText = messages[messages.length - 1]?.content ?? '';
  const intent = detectLocalIntent(lastText);

  let text =
    'Maaf, layanan asisten sedang sibuk. Anda tetap bisa mengisi Form Pick-Up di /pickup atau mengecek nota di /nota.';
  const blocks: Array<Record<string, unknown>> = [];
  let quickReplies = ['Buka Form Pick-Up', 'Daftar Tarif', 'Lacak Cucian'];
  let serverAction: WebsiteChatFastApiResponse['server_action'] = null;

  if (intent === 'TANYA_TARIF') {
    text =
      'Berikut daftar tarif resmi JB Laundry. Harga kiloan final dihitung setelah cucian ditimbang di outlet ya, Kak.';
    blocks.push({
      type: 'price_table',
      groups: [
        {
          items: [
            { label: 'Cuci Komplit Reguler', meta: '3 hari', price: 'Rp7.000/kg', highlighted: false },
            { label: 'Cuci Komplit Express', meta: '24 jam', price: 'Rp10.000/kg', highlighted: true },
            { label: 'Cuci Komplit Kilat', meta: '12 jam', price: 'Rp12.000/kg', highlighted: false },
            { label: 'Treatment Noda / Khusus', meta: 'Per nota', price: '+Rp10.000', highlighted: false },
          ],
        },
      ],
      footnote: 'Harga final setelah ditimbang di outlet.',
    });
    quickReplies = ['Mau pesan pick-up', 'Lacak cucian'];
  } else if (intent === 'PEMESANAN') {
    text = 'Siap, Kak! Supaya kasir bisa langsung jemput dan menimbang cucian, silakan isi Form Pick-Up berikut ya.';
    blocks.push({
      type: 'action_card',
      variant: 'pickup_form',
      title: 'Isi Form Pick-Up & Checklist Cucian',
      description: 'Catat nama, nomor WhatsApp, jenis totebag, dan jumlah potong pakaian sebelum dijemput.',
      cta_label: 'Buka Form Pick-Up',
      action: '/pickup',
      prefill: null,
    });
    quickReplies = ['Tanya daftar tarif', 'Lacak cucian'];
  } else if (intent === 'TANYA_STATUS') {
    text = 'Untuk mengecek status cucian, silakan buka halaman Nota Digital (/nota) atau masukkan kode nota Anda.';
    serverAction = { type: 'LOOKUP_ORDER' };
    quickReplies = ['Buka Form Pick-Up', 'Daftar Tarif'];
  } else if (intent === 'KELUHAN') {
    text =
      'Mohon maaf atas ketidaknyamanannya, Kak. Keluhan Anda sudah dicatat dan dapat langsung diteruskan ke pemilik JB Laundry.';
    blocks.push({
      type: 'complaint_card',
      title: 'Laporan Keluhan Diterima',
      description: 'Keluhan Kakak akan segera ditindaklanjuti oleh pemilik JB Laundry.',
      status_label: 'Diteruskan ke Pemilik Usaha',
      cta_whatsapp: true,
    });
    serverAction = { type: 'CREATE_COMPLAINT', complaint_summary: lastText.slice(0, 250) };
    quickReplies = ['Daftar Tarif', 'Buka Form Pick-Up'];
  } else {
    text =
      'Maaf, saya hanya dapat membantu informasi layanan, tarif, pemesanan pick-up, status cucian, dan keluhan di JB Laundry ya, Kak.';
    quickReplies = ['Daftar Tarif', 'Buka Form Pick-Up', 'Lacak Cucian'];
  }

  return {
    status: 'fallback',
    session_id: sessionId,
    message: {
      role: 'assistant',
      text,
      blocks,
      meta: {
        routing_zone: 'fallback_local',
        classifier_top_intent: intent,
        classifier_confidence: 0.65,
        classifier_margin: 0,
        classifier_entropy: 0,
        resolved_intents: [intent],
        source_label: 'Fallback Lokal Express',
        rag_used: false,
        retrieved_doc_ids: [],
        kb_source: 'local_fallback',
        is_fallback: true,
        processing_time_ms: 0,
      },
      quick_replies: quickReplies,
    },
    server_action: serverAction,
  };
};

export class AiDsClientService {
  /**
   * 1. Parsing Pesan WhatsApp (Intent Classification & 3D Entity Extraction)
   * Memanggil FastAPI endpoint: POST /api/v1/parse-chat (flat response ai-service)
   */
  async parseWhatsAppChat({ rawChatText, requestedBy = null }: ParseChatParams): Promise<ParseChatApiResponse> {
    let parsedData: ParseChatData;
    let isFallback = false;
    let serverMessage = 'Teks pesan WhatsApp berhasil diurai oleh model AI NLP.';

    try {
      const response = await fastApiClient.post<FastApiParseChatResponse>('/api/v1/parse-chat', {
        text: rawChatText,
      });

      const body = response.data;
      if (body && body.intent && body.entities) {
        parsedData = {
          intent: body.intent,
          confidence: body.confidence,
          entities: body.entities,
        };
        isFallback = Boolean(body.is_fallback);
      } else if (body?.data?.intent && body?.data?.entities) {
        parsedData = body.data;
        serverMessage = body.message || serverMessage;
      } else {
        throw new Error('Format respons FastAPI tidak memuat intent dan entities');
      }
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      console.warn(`[WARN] [AI Service Fallback Triggered] Gagal menghubungi layanan AI: ${errorMessage}`);
      isFallback = true;
      serverMessage = 'Layanan AI NLP sedang offline. Menggunakan parser fallback lokal.';
      parsedData = parseLocally3D(rawChatText);
    }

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
   * 2. Prediksi Risiko Churn Pelanggan (Kolaborasi DS & AI)
   * Memanggil FastAPI endpoint: POST /api/v1/predict-churn
   */
  async predictCustomerChurn(payload: PredictChurnRequest): Promise<PredictChurnResponse> {
    try {
      const response = await fastApiClient.post<PredictChurnResponse>('/api/v1/predict-churn', payload);
      if (typeof response.data?.is_churn === 'boolean') {
        return {
          status: response.data.status || 'success',
          is_churn: response.data.is_churn,
          churn_probability: response.data.churn_probability,
          risk_level: response.data.risk_level,
          recommended_action: response.data.recommended_action,
          is_fallback: Boolean(response.data.is_fallback),
        };
      }
      throw new Error('Format respons predict-churn tidak valid');
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      console.warn(`[WARN] [DS Churn Fallback] Gagal memperoleh prediksi churn: ${errorMessage}`);

      const isHigh = payload.recency_hari >= 30 || (payload.recency_hari >= 21 && payload.frequency <= 2);
      const isMedium = !isHigh && payload.recency_hari >= 14;

      if (isHigh) {
        return {
          status: 'fallback',
          is_churn: true,
          churn_probability: 0.8,
          risk_level: 'HIGH',
          recommended_action:
            'Pelanggan sudah lama tidak berkunjung. Kirim sapaan atau info layanan jemput via WhatsApp.',
          is_fallback: true,
        };
      }
      if (isMedium) {
        return {
          status: 'fallback',
          is_churn: true,
          churn_probability: 0.55,
          risk_level: 'MEDIUM',
          recommended_action: 'Follow-up ringan atau tawarkan jadwal pick-up rutin minggu ini.',
          is_fallback: true,
        };
      }
      return {
        status: 'fallback',
        is_churn: false,
        churn_probability: 0.2,
        risk_level: 'LOW',
        recommended_action: 'Pelanggan tergolong aktif. Pertahankan kualitas cuci dan ketepatan estimasi.',
        is_fallback: true,
      };
    }
  }

  /**
   * 3. Prediksi Beban Permintaan Harian (Demand Forecasting dari Tim DS)
   * Memanggil FastAPI endpoint: POST /api/v1/predict-demand ({ n_days, history, as_of })
   */
  async predictDailyDemand({
    n_days = 7,
    history,
    as_of,
    targetDate,
  }: PredictDemandRequest): Promise<DemandPredictionResult> {
    try {
      const requestBody: Record<string, unknown> = { n_days };
      if (history && history.length > 0) requestBody.history = history;
      if (as_of) requestBody.as_of = as_of;

      const response = await fastApiClient.post<PredictDemandResponse>('/api/v1/predict-demand', requestBody);
      const forecasts = response.data?.forecasts;
      if (!Array.isArray(forecasts) || forecasts.length === 0) {
        throw new Error('Format respons predict-demand tidak memuat forecasts[]');
      }

      const matched =
        (targetDate ? forecasts.find((item) => item.Tanggal === targetDate) : undefined) ??
        forecasts[forecasts.length - 1];

      return {
        predictedTotalKg: Math.round(matched.Total_Berat_kg * 100) / 100,
        predictedOrders: Math.round(matched.Total_Transaksi * 10) / 10,
        predictedRevenueRp: Math.round(matched.Total_Omzet_Rp),
        dataSource: response.data.data_source ?? null,
        forecasts,
        isFallback: Boolean(response.data.is_fallback),
      };
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      console.warn(`[WARN] [DS Demand Fallback] Microservice prediksi permintaan tidak merespons: ${errorMessage}`);
      return {
        predictedTotalKg: null,
        predictedOrders: null,
        predictedRevenueRp: null,
        dataSource: null,
        forecasts: [],
        isFallback: true,
        warning: 'Layanan prediksi permintaan harian sedang tidak aktif.',
      };
    }
  }

  /**
   * 4. Proxy Chatbot Website Multi-Turn (UDRIL + Adaptive FAISS RAG)
   * Memanggil FastAPI endpoint: POST /api/v1/chat
   */
  async sendWebsiteChat({ sessionId = null, messages, requestedBy = null }: WebsiteChatParams): Promise<WebsiteChatGatewayData> {
    let chatResponse: WebsiteChatFastApiResponse;
    let isFallback = false;

    try {
      const response = await fastApiClient.post<WebsiteChatFastApiResponse>('/api/v1/chat', {
        ...(sessionId ? { session_id: sessionId } : {}),
        messages,
      });

      if (!response.data?.message || typeof response.data.message.text !== 'string') {
        throw new Error('Format respons chatbot FastAPI tidak memuat message.text');
      }

      chatResponse = response.data;
      isFallback = Boolean(chatResponse.message.meta?.is_fallback);
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      console.warn(`[WARN] [AI Chat Fallback] Gagal menghubungi endpoint /api/v1/chat: ${errorMessage}`);
      chatResponse = buildChatFallback(sessionId, messages);
      isFallback = true;
    }

    const latestUserMessage = messages[messages.length - 1]?.content ?? '';
    const resolvedIntent =
      chatResponse.message.meta?.resolved_intents?.[0] ??
      chatResponse.message.meta?.classifier_top_intent ??
      'CHAT';

    try {
      await prisma.aiParsingLog.create({
        data: {
          raw_chat_text: latestUserMessage,
          detected_intent: String(resolvedIntent).slice(0, 50),
          confidence_score: chatResponse.message.meta?.classifier_confidence ?? null,
          extracted_entities: {
            source: 'WEBSITE_CHAT',
            session_id: chatResponse.session_id ?? sessionId,
            resolved_intents: chatResponse.message.meta?.resolved_intents ?? [],
            routing_zone: chatResponse.message.meta?.routing_zone ?? null,
            server_action: chatResponse.server_action ?? null,
          } as unknown as Prisma.InputJsonValue,
          is_fallback: isFallback,
          requested_by: requestedBy,
        },
      });
    } catch (dbError: unknown) {
      const dbErrorMessage = dbError instanceof Error ? dbError.message : String(dbError);
      console.warn(`[WARN] [AI Chat Log] Gagal menyimpan log percakapan chatbot: ${dbErrorMessage}`);
    }

    const quickRepliesList = Array.isArray(chatResponse.message.quick_replies)
      ? chatResponse.message.quick_replies
      : [];

    return {
      ...chatResponse,
      reply: chatResponse.message.text,
      intent: resolvedIntent,
      is_fallback: isFallback,
      ui_block: chatResponse.message.blocks?.[0] ?? null,
      quick_replies: quickRepliesList.map((label) => ({ label, prompt: label })),
    };
  }
}

export const aiDsClient: AiDsClientService = new AiDsClientService();
export default aiDsClient;
