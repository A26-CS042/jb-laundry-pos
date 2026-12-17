/**
 * Skema Validasi Joi untuk Pesanan Kasir (model 3-dimensi DS) & Parser WhatsApp
 * Proyek Capstone: A26-CS042 - JB Laundry POS
 */

import Joi from 'joi';
import { AdditionalService, ClothingType, LaundryType, OrderSource, OrderStatus, PaymentStatus } from '@prisma/client';
import { businessDate } from './dashboard.validation';

const CLOTHING_TYPES = Object.values(ClothingType);
const LAUNDRY_TYPES = Object.values(LaundryType);
const ADDITIONAL_SERVICES = Object.values(AdditionalService);
const ORDER_STATUSES = Object.values(OrderStatus);
const ORDER_SOURCES = Object.values(OrderSource);
const ORDER_SORT_FIELDS = ['created_at', 'estimated_completion_at', 'total_price'];
const IRONING_SERVICES = [AdditionalService.SETRIKA, AdditionalService.SETRIKA_EXPRESS, AdditionalService.SETRIKA_KILAT];

// Selaras dengan batas operasional Kasir POS & Antrean Pick-Up di frontend (MAX_LAUNDRY_WEIGHT_KG = 50).
const MAX_WEIGHT_KG = 50;
const MAX_SATUAN_PRICE = 100_000_000;

const receiptSatuanItemSchema = Joi.object({
  id: Joi.string().trim().min(1).max(60).required(),
  name: Joi.string().trim().min(1).max(120).required(),
  quantity: Joi.number().integer().min(1).max(500).required(),
  unit_price: Joi.number().integer().min(1).max(MAX_SATUAN_PRICE).required(),
  subtotal: Joi.number().integer().min(1).max(MAX_SATUAN_PRICE).required(),
  size: Joi.string().valid('K', 'B', 'J').optional(),
  sprei_type: Joi.string().valid('BIASA', 'RAMPLE').optional(),
  // Tidak membatasi angka maksimum sarung bantal sesuai kebutuhan fleksibel UMKM.
  pillowcase_count: Joi.number().integer().min(0).optional(),
});

export const createOrder = Joi.object({
  customer_name: Joi.string().trim().min(2).max(100).required().messages({
    'string.empty': 'Nama pelanggan tidak boleh kosong.',
    'string.min': 'Nama pelanggan minimal memiliki 2 karakter.',
    'string.max': 'Nama pelanggan maksimal 100 karakter.',
    'any.required': 'Nama pelanggan wajib diisi.',
  }),
  customer_phone: Joi.string()
    .trim()
    .pattern(/^(?:\+62|62|0)[0-9]{8,15}$/)
    .required()
    .messages({
      'string.empty': 'Nomor telepon WhatsApp pelanggan tidak boleh kosong.',
      'string.pattern.base': 'Nomor telepon WhatsApp tidak valid. Gunakan format lokal (08xxx) atau internasional (+628xxx).',
      'any.required': 'Nomor telepon WhatsApp pelanggan wajib diisi untuk pengiriman nota digital.',
    }),
  pickup_address: Joi.string().trim().allow(null, '').max(255).messages({
    'string.max': 'Alamat jemput maksimal 255 karakter.',
  }),
  order_source: Joi.string().valid('WALK_IN', 'WHATSAPP').default('WALK_IN').messages({
    'any.only': 'Sumber order hanya boleh WALK_IN atau WHATSAPP.',
  }),

  clothing_type: Joi.string()
    .valid(...CLOTHING_TYPES)
    .required()
    .messages({
      'any.only': `Jenis pakaian (clothing_type) harus salah satu dari: ${CLOTHING_TYPES.join(', ')}.`,
      'any.required': 'Jenis pakaian (clothing_type) wajib dipilih.',
    }),
  laundry_type: Joi.string()
    .valid(...LAUNDRY_TYPES)
    .required()
    .messages({
      'any.only': `Jenis layanan laundry (laundry_type) harus salah satu dari: ${LAUNDRY_TYPES.join(', ')}.`,
      'any.required': 'Jenis layanan laundry (laundry_type) wajib dipilih.',
    }),
  additional_service: Joi.when('laundry_type', {
    is: LaundryType.KHUSUS,
    then: Joi.string()
      .valid(...IRONING_SERVICES)
      .required()
      .messages({
        'any.only': 'Layanan KHUSUS (setrika saja) wajib memilih SETRIKA, SETRIKA_EXPRESS, atau SETRIKA_KILAT.',
        'any.required': 'Layanan KHUSUS (setrika saja) wajib memilih SETRIKA, SETRIKA_EXPRESS, atau SETRIKA_KILAT.',
      }),
    otherwise: Joi.string()
      .valid(...ADDITIONAL_SERVICES)
      .default(AdditionalService.TIDAK_ADA)
      .messages({
        'any.only': `Layanan tambahan (additional_service) harus salah satu dari: ${ADDITIONAL_SERVICES.join(', ')}.`,
      }),
  }),

  weight_kg: Joi.when('clothing_type', {
    is: ClothingType.SATUAN,
    then: Joi.number().valid(0).allow(null).default(0).messages({
      'any.only': 'Berat cucian harus 0 untuk jenis pakaian SATUAN.',
    }),
    otherwise: Joi.number().positive().max(MAX_WEIGHT_KG).precision(2).required().messages({
      'number.base': 'Berat cucian harus berupa angka.',
      'number.positive': 'Berat cucian kiloan harus lebih dari 0 kg.',
      'number.max': `Berat cucian maksimal ${MAX_WEIGHT_KG} kg.`,
      'any.required': 'Berat cucian wajib diisi untuk jenis pakaian BIASA / BIASA_SATUAN.',
    }),
  }),
  satuan_price: Joi.when('clothing_type', {
    is: Joi.valid(ClothingType.SATUAN, ClothingType.BIASA_SATUAN),
    then: Joi.number().integer().positive().max(MAX_SATUAN_PRICE).required().messages({
      'number.base': 'Nominal satuan harus berupa angka.',
      'number.integer': 'Nominal satuan harus berupa bilangan bulat Rupiah.',
      'number.positive': 'Nominal satuan harus lebih dari Rp0.',
      'number.max': 'Nominal satuan melebihi batas wajar.',
      'any.required': 'Nominal satuan (satuan_price) wajib diisi untuk jenis pakaian SATUAN / BIASA_SATUAN.',
    }),
    otherwise: Joi.number().valid(0).allow(null).default(0).messages({
      'any.only': 'Nominal satuan (satuan_price) hanya berlaku untuk jenis pakaian SATUAN / BIASA_SATUAN.',
    }),
  }),

  notes: Joi.string().trim().allow(null, '').max(500).messages({
    'string.max': 'Catatan khusus cucian maksimal 500 karakter.',
  }),
  raw_whatsapp_text: Joi.string().allow(null, ''),
  ai_intent_result: Joi.string().max(50).allow(null, ''),
  ai_extracted_metadata: Joi.object({
    satuan_items: Joi.array().items(receiptSatuanItemSchema).max(50).optional(),
    dry_clean_items: Joi.array().items(receiptSatuanItemSchema).max(50).optional(),
  })
    .unknown(true)
    .allow(null),
});

export const listOrdersQuery = Joi.object({
  page: Joi.number().integer().min(1).default(1).messages({
    'number.base': 'Parameter page harus berupa angka.',
    'number.min': 'Parameter page minimal 1.',
  }),
  limit: Joi.number().integer().min(1).max(100).default(20).messages({
    'number.base': 'Parameter limit harus berupa angka.',
    'number.min': 'Parameter limit minimal 1.',
    'number.max': 'Parameter limit maksimal 100.',
  }),
  order_status: Joi.string()
    .valid(...ORDER_STATUSES)
    .messages({ 'any.only': `order_status harus salah satu dari: ${ORDER_STATUSES.join(', ')}.` }),
  payment_status: Joi.string()
    .valid(...Object.values(PaymentStatus))
    .messages({ 'any.only': `payment_status harus salah satu dari: ${Object.values(PaymentStatus).join(', ')}.` }),
  order_source: Joi.string()
    .valid(...ORDER_SOURCES)
    .messages({ 'any.only': `order_source harus salah satu dari: ${ORDER_SOURCES.join(', ')}.` }),
  q: Joi.string().trim().allow('').max(100).messages({
    'string.base': 'Kata kunci pencarian (q) harus berupa teks.',
    'string.max': 'Kata kunci pencarian (q) maksimal 100 karakter.',
  }),
  // Rentang tanggal dibuat (WIB); batas maksimal 366 hari dicek di service lewat resolveRange().
  from: businessDate,
  to: businessDate,
  // Default urutan (created_at desc) diisi di service agar query lama tetap identik.
  sort_by: Joi.string()
    .valid(...ORDER_SORT_FIELDS)
    .messages({ 'any.only': `sort_by harus salah satu dari: ${ORDER_SORT_FIELDS.join(', ')}.` }),
  sort_order: Joi.string().valid('asc', 'desc').messages({
    'any.only': 'sort_order hanya boleh asc atau desc.',
  }),
});

export const updateOrderStatus = Joi.object({
  order_status: Joi.string()
    .valid(...ORDER_STATUSES)
    .required()
    .messages({
      'string.base': 'Status tujuan (order_status) harus berupa teks.',
      'string.empty': 'Status tujuan (order_status) tidak boleh kosong.',
      'any.only': `Status tujuan (order_status) harus salah satu dari: ${ORDER_STATUSES.join(', ')}.`,
      'any.required': 'Status tujuan (order_status) wajib diisi.',
    }),
  allow_unpaid_completion: Joi.boolean().default(false).messages({
    'boolean.base': 'allow_unpaid_completion harus bernilai true atau false.',
  }),
  reason: Joi.string().trim().allow(null, '').max(255).messages({
    'string.base': 'Alasan perubahan status (reason) harus berupa teks.',
    'string.max': 'Alasan perubahan status (reason) maksimal 255 karakter.',
  }),
});

export const orderIdParam = Joi.object({
  id: Joi.string().uuid().required().messages({
    'string.guid': 'Format ID pesanan harus berupa UUID yang valid.',
    'any.required': 'ID pesanan wajib disertakan.',
  }),
});

export const parseWhatsAppChat = Joi.object({
  raw_chat_text: Joi.string().trim().min(3).required().messages({
    'string.base': 'Teks chat WhatsApp harus berupa string teks.',
    'string.empty': 'Teks chat WhatsApp tidak boleh kosong.',
    'string.min': 'Teks chat WhatsApp minimal memuat 3 karakter untuk diekstraksi oleh model AI.',
    'any.required': 'Teks chat WhatsApp pelanggan wajib disertakan.',
  }),
});

export default {
  createOrder,
  listOrdersQuery,
  updateOrderStatus,
  orderIdParam,
  parseWhatsAppChat,
};
