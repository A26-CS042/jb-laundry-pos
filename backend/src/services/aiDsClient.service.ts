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
import { FASTAPI_CHAT_TIMEOUT_MS } from '../config/env';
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
import { buildChatFallback, buildChurnFallback, extractOrderReferenceFromText, parseLocally3D } from './aiFallback.service';
import { lookupOrderForChat } from './chatOrderLookup.service';
import {
  getThreadBySessionId,
  recordWebsiteChatTurn,
  SerializedChatThread,
} from './chatInbox.service';

/**
 * Jika upstream mengembalikan LOOKUP_ORDER tanpa order_id, coba ekstrak kode lacak 8 karakter
 * (JBLXXXXX) atau UUID dari pesan user terakhir sebelum lookup dijalankan.
 */
export const enrichChatServerAction = (
  serverAction: WebsiteChatServerAction | null,
  latestUserMessage: string
): WebsiteChatServerAction | null => {
  if (serverAction?.type !== 'LOOKUP_ORDER') {
    return serverAction;
  }
  const existingRef = typeof serverAction.order_id === 'string' ? serverAction.order_id.trim() : '';
  if (existingRef && extractOrderReferenceFromText(existingRef)) {
    return serverAction;
  }
  const extracted = extractOrderReferenceFromText(latestUserMessage);
  return extracted ? { ...serverAction, order_id: extracted } : serverAction;
};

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
  customerName?: string | null;
  messages: WebsiteChatMessageInput[];
  requestedBy?: string | null;
}

export interface WebsiteChatGatewayData extends WebsiteChatFastApiResponse {
  reply: string;
  intent: string;
  is_fallback: boolean;
  ai_paused?: boolean;
  ui_block: Record<string, unknown> | null;
  quick_replies: Array<{ label: string; prompt: string }>;
  server_action_result: WebsiteChatServerActionResult | null;
  thread?: SerializedChatThread | null;
}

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
        forecasts[0];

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
   * Memanggil FastAPI endpoint: POST /api/v1/chat lalu mengeksekusi server_action ke PostgreSQL,
   * sekaligus menyimpan thread 2-arah ke chat_threads / chat_messages bila sessionId tersedia.
   */
  async sendWebsiteChat({
    sessionId = null,
    customerName = null,
    messages,
    requestedBy = null,
  }: WebsiteChatParams): Promise<WebsiteChatGatewayData> {
    const cleanSessionId = sessionId?.trim() || null;
    const latestUserMessage = messages[messages.length - 1]?.content ?? '';

    // Jika admin sudah mengambil alih (ai_enabled = false), jangan panggil AI lagi; simpan pesan pelanggan saja.
    if (cleanSessionId) {
      try {
        const existingThread = await getThreadBySessionId(cleanSessionId);
        if (existingThread && existingThread.ai_enabled === false) {
          const updatedThread = await recordWebsiteChatTurn({
            sessionId: cleanSessionId,
            customerName,
            customerText: latestUserMessage,
            botMessage: null,
            routeLabel: 'Web Chat Pelanggan -> Ditangani Admin Langsung',
          });

          return {
            status: 'paused',
            session_id: cleanSessionId,
            ai_paused: true,
            reply: '',
            intent: updatedThread.intent,
            is_fallback: false,
            ui_block: null,
            quick_replies: [],
            server_action: null,
            server_action_result: null,
            thread: updatedThread,
            message: {
              role: 'assistant',
              text: '',
              blocks: [],
              meta: {
                routing_zone: 'admin_takeover',
                classifier_top_intent: updatedThread.intent,
                classifier_confidence: 1,
                classifier_margin: 1,
                classifier_entropy: 0,
                resolved_intents: [updatedThread.intent],
                source_label: 'Admin Langsung',
                rag_used: false,
                is_fallback: false,
                processing_time_ms: 0,
              },
              quick_replies: [],
            },
          };
        }
      } catch (dbErr: unknown) {
        const msg = dbErr instanceof Error ? dbErr.message : String(dbErr);
        console.warn(`[WARN] [Chat Thread Check] Gagal membaca status ai_enabled thread: ${msg}`);
      }
    }

    let chatResponse: WebsiteChatFastApiResponse;
    let isFallback = false;

    try {
      const response = await fastApiClient.post<WebsiteChatFastApiResponse>(
        '/api/v1/chat',
        {
          ...(cleanSessionId ? { session_id: cleanSessionId } : {}),
          messages,
        },
        { timeout: FASTAPI_CHAT_TIMEOUT_MS }
      );

      if (!response.data?.message || typeof response.data.message.text !== 'string') {
        throw new Error('Format respons chatbot FastAPI tidak memuat message.text');
      }

      chatResponse = response.data;
      isFallback = Boolean(chatResponse.message.meta?.is_fallback);
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      console.warn(`[WARN] [AI Chat Fallback] Gagal menghubungi endpoint /api/v1/chat: ${errorMessage}`);
      chatResponse = await buildChatFallback(cleanSessionId, messages);
      isFallback = true;
    }

    const resolvedIntent =
      chatResponse.message.meta?.resolved_intents?.[0] ??
      chatResponse.message.meta?.classifier_top_intent ??
      'CHAT';

    let serverActionResult: WebsiteChatServerActionResult | null = null;
    let linkedOrderId: string | null = null;
    const serverAction = enrichChatServerAction(chatResponse.server_action ?? null, latestUserMessage);

    if (serverAction?.type === 'LOOKUP_ORDER') {
      const lookup = await lookupOrderForChat(serverAction);
      serverActionResult = lookup.result;
      linkedOrderId = lookup.linkedOrderId;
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
            session_id: chatResponse.session_id ?? cleanSessionId,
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
    const primaryUiBlock = chatResponse.message.blocks?.[0] ?? null;

    let persistedThread: SerializedChatThread | null = null;
    if (cleanSessionId) {
      try {
        const storedPayload =
          primaryUiBlock || serverActionResult
            ? {
                __backend_chat_payload: true,
                raw_user_text: latestUserMessage,
                reply: chatResponse.message.text,
                intent: resolvedIntent,
                is_fallback: isFallback,
                ui_block: primaryUiBlock,
                server_action_result: serverActionResult,
                meta: chatResponse.message.meta,
              }
            : null;

        persistedThread = await recordWebsiteChatTurn({
          sessionId: cleanSessionId,
          customerName,
          customerText: latestUserMessage,
          rawIntent: resolvedIntent,
          confidence: chatResponse.message.meta?.classifier_confidence ?? null,
          isFallback,
          routeLabel:
            serverActionResult?.type === 'CREATE_COMPLAINT' && savedLog?.id
              ? `Web Chat · Tiket #KLP-${savedLog.id.slice(0, 6).toUpperCase()} -> Menunggu Admin`
              : undefined,
          botMessage: {
            text: chatResponse.message.text,
            state: String(resolvedIntent).toUpperCase() === 'OUT_OF_DOMAIN' ? 'guardrail' : 'text',
            richBlock: storedPayload,
            sourceMeta: String(resolvedIntent).toUpperCase().slice(0, 50),
          },
        });
      } catch (threadErr: unknown) {
        const threadMsg = threadErr instanceof Error ? threadErr.message : String(threadErr);
        console.warn(`[WARN] [Chat Thread Persistence] Gagal menyimpan thread percakapan: ${threadMsg}`);
      }
    }

    return {
      ...chatResponse,
      reply: chatResponse.message.text,
      intent: resolvedIntent,
      is_fallback: isFallback,
      ai_paused: false,
      ui_block: primaryUiBlock,
      quick_replies: quickRepliesList.map((label) => ({ label, prompt: label })),
      server_action_result: serverActionResult,
      thread: persistedThread,
    };
  }
}

export const aiDsClient: AiDsClientService = new AiDsClientService();
export default aiDsClient;
