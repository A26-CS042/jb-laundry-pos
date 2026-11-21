/**
 * Base Router API v1
 * Menangani routing dengan konvensi URL baku /api/v1/<resource>
 */

import { Router, Request, Response, NextFunction } from 'express';
import validate from '../../middlewares/validate.middleware';
import { parseWhatsAppChat } from '../../validations/order.validation';
import aiDsClient from '../../services/aiDsClient.service';
import { success } from '../../utils/response';
import prisma from '../../config/prisma';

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
      const requestedBy = (req as Request & { user?: { id: string } }).user?.id || null;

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
 * GET /api/v1/services
 * Mendapatkan katalog tarif layanan resmi JB Laundry
 */
router.get('/services', async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    let services: Array<{
      id?: string;
      code: string;
      name: string;
      category: string;
      price: number;
      unit: string;
    }> = [];

    try {
      services = await prisma.service.findMany({
        where: { is_active: true },
        orderBy: [{ category: 'asc' }, { price: 'asc' }],
      });
    } catch (_dbErr: unknown) {
      console.warn('[WARN] [Prisma] Basis data belum terhubung. Menggunakan katalog fallback mock.');
      services = [
        { code: 'CKR', name: 'Cuci Komplit Reguler', category: 'KILOAN', price: 7000, unit: 'KG' },
        { code: 'CKE', name: 'Cuci Komplit Express', category: 'KILOAN', price: 10000, unit: 'KG' },
        { code: 'CKK', name: 'Cuci Komplit Kilat', category: 'KILOAN', price: 15000, unit: 'KG' },
        { code: 'CKLR', name: 'Cuci Kering Lipat Reguler', category: 'KILOAN', price: 5000, unit: 'KG' },
        { code: 'SPR', name: 'Cuci Sprei Satuan', category: 'SATUAN', price: 15000, unit: 'PCS' },
        { code: 'BC', name: 'Cuci Bed Cover Satuan', category: 'SATUAN', price: 25000, unit: 'PCS' },
        { code: 'SPT', name: 'Deep Clean Sepatu Satuan', category: 'SATUAN', price: 30000, unit: 'PCS' },
        { code: 'JAS', name: 'Dry Clean Jas / Blazer Satuan', category: 'SATUAN', price: 35000, unit: 'PCS' },
      ];
    }

    success(res, {
      statusCode: 200,
      message: 'Katalog layanan resmi JB Laundry berhasil dimuat.',
      data: services,
    });
  } catch (err: unknown) {
    next(err);
  }
});

export default router;
