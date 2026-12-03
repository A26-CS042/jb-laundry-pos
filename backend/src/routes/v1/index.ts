/**
 * Base Router API v1
 * Menangani routing dengan konvensi URL baku /api/v1/<resource>
 */

import { Router, Request, Response, NextFunction } from 'express';
import validate from '../../middlewares/validate.middleware';
import { parseWhatsAppChat } from '../../validations/order.validation';
import aiDsClient from '../../services/aiDsClient.service';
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

router.use('/services', serviceRoutes);
router.use('/orders', orderRoutes);
router.use('/transactions', transactionRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/reports', reportRoutes);

export default router;
