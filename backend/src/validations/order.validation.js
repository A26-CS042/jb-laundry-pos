/**
 * Skema Validasi Joi untuk Pesanan Kasir (Kiloan & Satuan) & Parser WhatsApp
 * Proyek Capstone: A26-CS042 - JB Laundry POS
 * 
 * Mematuhi kriteria validasi input:
 * 1. Berat kiloan (weight_kg) wajib angka positif > 0 kg.
 * 2. Satuan kuantitas minimal 1 pcs dan validasi item_details.
 * 3. Parser WhatsApp chat teks wajib minimal 3 karakter.
 */

const Joi = require('joi');

// Skema per item rincian satuan
const itemDetailSchema = Joi.object({
  service_id: Joi.string().uuid().required().messages({
    'string.empty': 'ID layanan satuan tidak boleh kosong.',
    'string.guid': 'Format ID layanan satuan harus berupa UUID yang valid.',
    'any.required': 'Setiap item satuan wajib menyertakan service_id yang sah.',
  }),
  item_name: Joi.string().trim().required().messages({
    'string.empty': 'Nama item cucian satuan tidak boleh kosong.',
    'any.required': 'Nama item cucian satuan wajib diisi.',
  }),
  quantity: Joi.number().integer().min(1).required().messages({
    'number.base': 'Kuantitas item harus berupa angka numerik.',
    'number.integer': 'Kuantitas item harus berupa bilangan bulat.',
    'number.min': 'Jumlah item satuan minimal 1 pcs.',
    'any.required': 'Jumlah kuantitas item satuan wajib diisi.',
  }),
  price_per_unit: Joi.number().integer().positive().required().messages({
    'number.positive': 'Harga satuan per unit harus berupa angka positif.',
    'any.required': 'Harga satuan per unit wajib diisi.',
  }),
});

// Skema pembuatan pesanan baru (POST /api/v1/orders)
const createOrder = Joi.object({
  customer_name: Joi.string().trim().min(2).max(100).required().messages({
    'string.empty': 'Nama pelanggan tidak boleh kosong.',
    'string.min': 'Nama pelanggan minimal memiliki 2 karakter.',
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
  service_id: Joi.string().uuid().required().messages({
    'string.empty': 'ID paket layanan tidak boleh kosong.',
    'string.guid': 'Format ID layanan harus berupa UUID yang valid.',
    'any.required': 'Paket layanan wajib dipilih.',
  }),
  category: Joi.string().valid('KILOAN', 'SATUAN').required().messages({
    'any.only': 'Kategori cucian harus berupa KILOAN atau SATUAN.',
    'any.required': 'Kategori cucian wajib ditentukan.',
  }),

  // Validasi bersyarat berdasarkan Kategori:
  // Jika KILOAN -> weight_kg WAJIB diisi dan bernilai positif (> 0 kg)
  weight_kg: Joi.when('category', {
    is: 'KILOAN',
    then: Joi.number().positive().precision(2).required().messages({
      'number.base': 'Berat cucian harus berupa angka numerik desimal/bulat.',
      'number.positive': 'Berat cucian kiloan harus berupa angka positif lebih dari 0 kg.',
      'any.required': 'Berat cucian wajib diisi untuk paket layanan kiloan.',
    }),
    otherwise: Joi.number().positive().allow(null),
  }),

  // Jika SATUAN -> quantity minimal 1 dan item_details opsional / array item
  quantity: Joi.when('category', {
    is: 'SATUAN',
    then: Joi.number().integer().min(1).required().messages({
      'number.base': 'Jumlah pakaian satuan harus berupa angka.',
      'number.integer': 'Jumlah pakaian satuan harus berupa bilangan bulat.',
      'number.min': 'Jumlah item pakaian satuan minimal 1 pcs.',
      'any.required': 'Jumlah item pakaian satuan wajib diisi.',
    }),
    otherwise: Joi.number().integer().allow(null),
  }),

  item_details: Joi.when('category', {
    is: 'SATUAN',
    then: Joi.array().items(itemDetailSchema).min(1).optional().messages({
      'array.min': 'Daftar rincian item satuan minimal memuat 1 item pakaian.',
    }),
    otherwise: Joi.any().allow(null),
  }),

  notes: Joi.string().trim().allow(null, '').max(500).messages({
    'string.max': 'Catatan khusus cucian maksimal 500 karakter.',
  }),

  // Bidang opsional jika bersumber dari ekstraksi AI WhatsApp Parser
  raw_whatsapp_text: Joi.string().allow(null, ''),
  ai_intent_result: Joi.string().allow(null, ''),
  ai_extracted_metadata: Joi.object().allow(null),
});

// Skema untuk input WhatsApp Chat Parser (POST /api/v1/ai/parse-whatsapp)
const parseWhatsAppChat = Joi.object({
  raw_chat_text: Joi.string().trim().min(3).required().messages({
    'string.base': 'Teks chat WhatsApp harus berupa string teks.',
    'string.empty': 'Teks chat WhatsApp tidak boleh kosong.',
    'string.min': 'Teks chat WhatsApp minimal memuat 3 karakter untuk diekstraksi oleh model AI.',
    'any.required': 'Teks chat WhatsApp pelanggan wajib disertakan.',
  }),
});

module.exports = {
  createOrder,
  parseWhatsAppChat,
};
