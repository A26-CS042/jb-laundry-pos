/**
 * Controller Gateway AI & Data Science
 * Meneruskan permintaan dari client/frontend ke AiDsClientService tanpa memanggil FastAPI dari browser.
 */

import { Request, Response } from 'express';
import aiDsClient from '../services/aiDsClient.service';
import { DraftMessageInput, generateContextualDraft } from '../services/aiDraft.service';
import { PredictChurnRequest, WebsiteChatMessageInput } from '../types/aiDs.types';
import requireUserId from '../utils/requestUser';
import { success } from '../utils/response';

export const normalizeChatMessages = (body: {
  messages?: WebsiteChatMessageInput[];
  message?: string;
}): WebsiteChatMessageInput[] =>
  body.messages && body.messages.length > 0
    ? body.messages
    : [{ role: 'user', content: body.message as string }];

export const parseWhatsApp = async (req: Request, res: Response): Promise<void> => {
  const { raw_chat_text } = req.body as { raw_chat_text: string };

  const aiResponse = await aiDsClient.parseWhatsAppChat({
    rawChatText: raw_chat_text,
    requestedBy: requireUserId(req),
  });

  success(res, {
    statusCode: 200,
    message: aiResponse.message,
    data: aiResponse.data,
    meta: aiResponse.meta,
  });
};

export const predictChurn = async (req: Request, res: Response): Promise<void> => {
  const payload = req.body as PredictChurnRequest;
  const churnResponse = await aiDsClient.predictCustomerChurn(payload);

  success(res, {
    statusCode: 200,
    message: churnResponse.is_fallback
      ? 'Prediksi risiko churn memakai aturan fallback lokal.'
      : 'Prediksi risiko churn berhasil dihitung.',
    data: churnResponse,
    meta: { is_fallback: churnResponse.is_fallback },
  });
};

export const websiteChat = async (req: Request, res: Response): Promise<void> => {
  const body = req.body as {
    session_id?: string | null;
    customer_name?: string | null;
    messages?: WebsiteChatMessageInput[];
    message?: string;
  };
  const normalizedMessages = normalizeChatMessages(body);
  const requestedBy = req.user?.id ?? null;

  const chatData = await aiDsClient.sendWebsiteChat({
    sessionId: body.session_id || null,
    customerName: body.customer_name || null,
    messages: normalizedMessages,
    requestedBy,
  });

  success(res, {
    statusCode: 200,
    message: chatData.ai_paused
      ? 'Pesan diteruskan ke admin karena Asisten AI sedang dijeda.'
      : chatData.is_fallback
      ? 'Asisten chat menggunakan balasan fallback lokal.'
      : 'Balasan asisten chat berhasil dimuat.',
    data: chatData,
    meta: { is_fallback: chatData.is_fallback },
  });
};

export const draftMessage = async (req: Request, res: Response): Promise<void> => {
  res.setHeader('Cache-Control', 'no-store');
  const draft = await generateContextualDraft(req.body as DraftMessageInput);

  success(res, {
    statusCode: 200,
    message: draft.is_fallback
      ? 'Draf pesan WhatsApp dibuat menggunakan template lokal.'
      : 'Draf pesan WhatsApp berhasil disusun.',
    data: draft,
    meta: { is_fallback: draft.is_fallback },
  });
};
