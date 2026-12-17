import { Request, Response } from 'express';
import * as chatInboxService from '../services/chatInbox.service';
import requireUserId from '../utils/requestUser';
import { success } from '../utils/response';

export const getInbox = async (_req: Request, res: Response): Promise<void> => {
  const items = await chatInboxService.listChatInbox();
  success(res, {
    statusCode: 200,
    message: 'Kotak masuk chat pelanggan berhasil dimuat.',
    data: items,
    meta: { total: items.length },
  });
};

export const replyToThread = async (req: Request, res: Response): Promise<void> => {
  const { sessionId } = req.params as { sessionId: string };
  const { text } = req.body as { text: string };
  const updated = await chatInboxService.sendAdminReply(sessionId, requireUserId(req), text);
  success(res, {
    statusCode: 201,
    message: 'Balasan admin berhasil dikirim ke pelanggan.',
    data: updated,
  });
};

export const updateThread = async (req: Request, res: Response): Promise<void> => {
  const { sessionId } = req.params as { sessionId: string };
  const updated = await chatInboxService.updateChatThread(sessionId, req.body);
  success(res, {
    statusCode: 200,
    message: 'Status percakapan pelanggan berhasil diperbarui.',
    data: updated,
  });
};

export const getPublicSession = async (req: Request, res: Response): Promise<void> => {
  const { sessionId } = req.params as { sessionId: string };
  const thread = await chatInboxService.getThreadBySessionId(sessionId);
  success(res, {
    statusCode: 200,
    message: thread ? 'Riwayat percakapan berhasil dimuat.' : 'Belum ada riwayat percakapan pada sesi ini.',
    data: thread,
  });
};

export const markPublicSessionRead = async (req: Request, res: Response): Promise<void> => {
  const { sessionId } = req.params as { sessionId: string };
  await chatInboxService.markCustomerSessionRead(sessionId);
  success(res, {
    statusCode: 200,
    message: 'Status pesan belum dibaca diperbarui.',
    data: { session_id: sessionId },
  });
};

export const updatePublicSessionName = async (req: Request, res: Response): Promise<void> => {
  const { sessionId } = req.params as { sessionId: string };
  const { customer_name } = req.body as { customer_name: string };
  const thread = await chatInboxService.updateCustomerSessionName(sessionId, customer_name);
  success(res, {
    statusCode: 200,
    message: 'Nama pelanggan berhasil diperbarui.',
    data: thread,
  });
};
