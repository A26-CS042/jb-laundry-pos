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

import { Prisma } from '@prisma/client';
import fastApiClient from '../config/axios';
import { PUBLIC_WEB_URL } from '../config/env';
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
  WebsiteChatServerAction,
  WebsiteChatServerActionResult,
} from '../types/aiDs.types';
import { buildChatFallback, buildChurnFallback, parseLocally3D } from './aiFallback.service';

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
  server_action_result: WebsiteChatServerActionResult | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const lookupOrdersForChat = async (
  action: WebsiteChatServerAction
): Promise<Extract<WebsiteChatServerActionResult, { type: 'LOOKUP_ORDER' }>> => {
  const orderRef = action.order_id?.trim() ?? '';
  const customerName = action.customer_name?.trim() ?? '';

  if (!orderRef && !customerName) {
    return { type: 'LOOKUP_ORDER', found: false, orders: [] };
  }

  const where: Prisma.OrderWhereInput = orderRef
    ? UUID_RE.test(orderRef)
      ? { OR: [{ id: orderRef }, { order_code: { equals: orderRef, mode: 'insensitive' } }] }
      : { order_code: { equals: orderRef, mode: 'insensitive' } }
    : {
        customer_name: { contains: customerName, mode: 'insensitive' },
        order_status: { not: 'CANCELLED' },
      };

  try {
    // Hanya ambil ringkasan status publik; jangan sertakan nomor HP, alamat, atau catatan internal.
    const rows = await prisma.order.findMany({
      where,
      select: {
        id: true,
        order_code: true,
        customer_name: true,
        order_status: true,
        payment_status: true,
        total_price: true,
        created_at: true,
      },
      orderBy: { created_at: 'desc' },
      take: 3,
    });

    const orders = rows.map((row) => ({
      id: row.id,
      order_code: row.order_code,
      customer_name: row.customer_name,
      order_status: row.order_status,
      payment_status: row.payment_status,
      total_price: row.total_price,
      created_at: row.created_at.toISOString(),
      receipt_url: `${PUBLIC_WEB_URL}/nota/${row.id}`,
    }));

    return { type: 'LOOKUP_ORDER', found: orders.length > 0, orders };
  } catch (dbError: unknown) {
    const dbErrorMessage = dbError instanceof Error ? dbError.message : String(dbError);
    console.warn(`[WARN] [AI Chat Order Lookup] Gagal membaca status pesanan: ${dbErrorMessage}`);
    return { type: 'LOOKUP_ORDER', found: false, orders: [] };
  }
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
      return buildChurnFallback(payload);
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
   * Memanggil FastAPI endpoint: POST /api/v1/chat lalu mengeksekusi server_action ke PostgreSQL.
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

    let serverActionResult: WebsiteChatServerActionResult | null = null;
    let linkedOrderId: string | null = null;
    const serverAction = chatResponse.server_action ?? null;

    if (serverAction?.type === 'LOOKUP_ORDER') {
      serverActionResult = await lookupOrdersForChat(serverAction);
      linkedOrderId = serverActionResult.orders[0]?.id ?? null;
    }

    let savedLog: { id: string } | null = null;
    try {
      savedLog = await prisma.aiParsingLog.create({
        data: {
          raw_chat_text: latestUserMessage,
          detected_intent: String(resolvedIntent).slice(0, 50),
          confidence_score: chatResponse.message.meta?.classifier_confidence ?? null,
          extracted_entities: {
            source: 'WEBSITE_CHAT',
            session_id: chatResponse.session_id ?? sessionId,
            resolved_intents: chatResponse.message.meta?.resolved_intents ?? [],
            routing_zone: chatResponse.message.meta?.routing_zone ?? null,
            server_action: serverAction,
            server_action_result: serverActionResult,
          } as unknown as Prisma.InputJsonValue,
          is_fallback: isFallback,
          order_id: linkedOrderId,
          requested_by: requestedBy,
        },
        select: { id: true },
      });
    } catch (dbError: unknown) {
      const dbErrorMessage = dbError instanceof Error ? dbError.message : String(dbError);
      console.warn(`[WARN] [AI Chat Log] Gagal menyimpan log percakapan chatbot: ${dbErrorMessage}`);
    }

    if (serverAction?.type === 'CREATE_COMPLAINT') {
      serverActionResult = {
        type: 'CREATE_COMPLAINT',
        recorded: Boolean(savedLog?.id),
        log_id: savedLog?.id ?? null,
        order_id: serverAction.order_id ?? null,
        complaint_summary: serverAction.complaint_summary ?? null,
      };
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
      server_action_result: serverActionResult,
    };
  }
}

export const aiDsClient: AiDsClientService = new AiDsClientService();
export default aiDsClient;
