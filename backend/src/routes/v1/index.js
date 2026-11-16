/**
 * Base Router API v1
 * Menangani routing dengan konvensi URL baku /api/v1/<resource>
 */

const express = require('express');
const router = express.Router();

const validate = require('../../middlewares/validate.middleware');
const { parseWhatsAppChat } = require('../../validations/order.validation');
const aiDsClient = require('../../services/aiDsClient.service');
const { success, processing } = require('../../utils/response');
const prisma = require('../../config/prisma');

/**
 * GET /api/v1/health
 * Health check endpoint untuk memverifikasi kesiapan gateway backend
 */
router.get('/health', async (req, res) => {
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
  async (req, res, next) => {
    try {
      const { raw_chat_text } = req.body;
      const requestedBy = req.user?.id || null;

      const aiResponse = await aiDsClient.parseWhatsAppChat({
        rawChatText: raw_chat_text,
        requestedBy,
      });

      return success(res, {
        statusCode: 200,
        message: aiResponse.isFallback
          ? 'Teks berhasil diproses menggunakan parser lokal fallback.'
          : 'Teks pesan WhatsApp berhasil diurai oleh model AI NLP.',
        data: aiResponse.data,
        meta: {
          log_id: aiResponse.logId,
          is_fallback: aiResponse.isFallback,
        },
      });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * GET /api/v1/services
 * Mendapatkan katalog tarif layanan resmi JB Laundry
 */
router.get('/services', async (req, res, next) => {
  try {
    let services = [];
    try {
      services = await prisma.service.findMany({
        where: { is_active: true },
        orderBy: [{ category: 'asc' }, { price: 'asc' }],
      });
    } catch (dbErr) {
      console.warn('[Prisma Warning] Basis data belum diinisialisasi atau offline. Menggunakan katalog fallback mock.');
      services = [
        { code: 'CKR', name: 'Cuci Komplit Reguler', category: 'KILOAN', price: 7000, unit: 'KG' },
        { code: 'CKE', name: 'Cuci Komplit Express', category: 'KILOAN', price: 10000, unit: 'KG' },
        { code: 'CKK', name: 'Cuci Komplit Kilat', category: 'KILOAN', price: 15000, unit: 'KG' },
      ];
    }

    return success(res, {
      statusCode: 200,
      message: 'Katalog layanan resmi JB Laundry berhasil dimuat.',
      data: services,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
