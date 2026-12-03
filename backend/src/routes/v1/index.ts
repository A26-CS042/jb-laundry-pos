/**
 * Base Router API v1
 * Menangani routing dengan konvensi URL baku /api/v1/<resource>
 */

import { Router, Request, Response, NextFunction } from 'express';
import validate from '../../middlewares/validate.middleware';
import { parseWhatsAppChat } from '../../validations/order.validation';
import { predictChurnSchema, websiteChatSchema } from '../../validations/ai.validation';
import aiDsClient from '../../services/aiDsClient.service';
import { PredictChurnRequest, WebsiteChatMessageInput } from '../../types/aiDs.types';
import { success } from '../../utils/response';
import serviceRoutes from './service.routes';
import orderRoutes from './order.routes';
import transactionRoutes from './transaction.routes';
import dashboardRoutes from './dashboard.routes';
import reportRoutes from './report.routes';

export const router: Router = Router();

/**
 * GET /api/v1/health
 * Health check endpoint untuk memverifikasi kesiapan gateway backend
 */
router.get('/health', (_req: Request, res: Response): Response => {
  return success(res, {
    statusCode: 200,
    message: 'Backend Express API Gateway JB Laundry siap melayani.',
    data: {
      service: 'JB Laundry Backend Gateway',
      environment: process.env.NODE_ENV || 'development',
      version: '1.0.0',
      uptime_seconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      gateway_pattern: 'Strict Server-to-Server Gateway (Frontend -> Express -> FastAPI)',
    },
  });
});

/**
 * POST /api/v1/ai/parse-whatsapp
 * Menerima teks pesan chat WhatsApp, memvalidasi dengan Joi,
 * lalu memanggil microservice AI & menyimpan riwayat ke ai_parsing_logs
 */
router.post(
  '/ai/parse-whatsapp',
  validate(parseWhatsAppChat),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { raw_chat_text } = req.body as { raw_chat_text: string };
      const requestedBy = req.user?.id ?? null;

      const aiResponse = await aiDsClient.parseWhatsAppChat({
        rawChatText: raw_chat_text,
        requestedBy,
      });

      success(res, {
        statusCode: 200,
        message: aiResponse.message,
        data: aiResponse.data,
        meta: aiResponse.meta,
      });
    } catch (err: unknown) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/ai/predict-churn
 * Memvalidasi 11 fitur perilaku pelanggan DS lalu meneruskan ke FastAPI /api/v1/predict-churn
 */
router.post(
  '/ai/predict-churn',
  validate(predictChurnSchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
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
    } catch (err: unknown) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/chat
 * Proxy chatbot website (CS042-57): menerima { messages[], session_id? } atau { message, session_id? }
 * dan meneruskan ke FastAPI POST /api/v1/chat dengan graceful fallback.
 */
router.post(
  '/chat',
  validate(websiteChatSchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as {
        session_id?: string | null;
        messages?: WebsiteChatMessageInput[];
        message?: string;
      };
      const normalizedMessages: WebsiteChatMessageInput[] =
        body.messages && body.messages.length > 0
          ? body.messages
          : [{ role: 'user', content: body.message as string }];

      const requestedBy = req.user?.id ?? null;
      const chatData = await aiDsClient.sendWebsiteChat({
        sessionId: body.session_id || null,
        messages: normalizedMessages,
        requestedBy,
      });

      success(res, {
        statusCode: 200,
        message: chatData.is_fallback
          ? 'Asisten chat menggunakan balasan fallback lokal.'
          : 'Balasan asisten chat berhasil dimuat.',
        data: chatData,
        meta: { is_fallback: chatData.is_fallback },
      });
    } catch (err: unknown) {
      next(err);
    }
  }
);

router.use('/services', serviceRoutes);
router.use('/orders', orderRoutes);
router.use('/transactions', transactionRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/reports', reportRoutes);

export default router;
