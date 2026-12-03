/**
 * Skema Validasi Joi untuk Endpoint AI & Chatbot Gateway
 * Selaras dengan app/schemas/churn.py & app/schemas/chatbot.py di ai-service.
 */

import Joi from 'joi';

export const predictChurnSchema = Joi.object({
  frequency: Joi.number().integer().min(1).required().messages({
    'number.base': 'frequency harus berupa angka.',
    'number.integer': 'frequency harus berupa bilangan bulat.',
    'number.min': 'frequency minimal 1.',
    'any.required': 'frequency wajib diisi.',
  }),
  total_belanja_rp: Joi.number().min(0).required().messages({
    'number.base': 'total_belanja_rp harus berupa angka.',
    'number.min': 'total_belanja_rp tidak boleh negatif.',
    'any.required': 'total_belanja_rp wajib diisi.',
  }),
  rata_belanja_rp: Joi.number().min(0).required().messages({
    'number.base': 'rata_belanja_rp harus berupa angka.',
    'number.min': 'rata_belanja_rp tidak boleh negatif.',
    'any.required': 'rata_belanja_rp wajib diisi.',
  }),
  total_berat_kg: Joi.number().min(0).required().messages({
    'number.base': 'total_berat_kg harus berupa angka.',
    'number.min': 'total_berat_kg tidak boleh negatif.',
    'any.required': 'total_berat_kg wajib diisi.',
  }),
  rata_berat_kg: Joi.number().min(0).required().messages({
    'number.base': 'rata_berat_kg harus berupa angka.',
    'number.min': 'rata_berat_kg tidak boleh negatif.',
    'any.required': 'rata_berat_kg wajib diisi.',
  }),
  rasio_express_kilat: Joi.number().min(0).max(1).default(0).messages({
    'number.base': 'rasio_express_kilat harus berupa angka.',
    'number.min': 'rasio_express_kilat minimal 0.',
    'number.max': 'rasio_express_kilat maksimal 1.',
  }),
  rasio_satuan: Joi.number().min(0).max(1).default(0).messages({
    'number.base': 'rasio_satuan harus berupa angka.',
    'number.min': 'rasio_satuan minimal 0.',
    'number.max': 'rasio_satuan maksimal 1.',
  }),
  freq_layanan_tambahan: Joi.number().integer().min(0).default(0).messages({
    'number.base': 'freq_layanan_tambahan harus berupa angka.',
    'number.integer': 'freq_layanan_tambahan harus berupa bilangan bulat.',
    'number.min': 'freq_layanan_tambahan tidak boleh negatif.',
  }),
  rata_jeda_hari: Joi.number().min(-1).default(-1).messages({
    'number.base': 'rata_jeda_hari harus berupa angka.',
    'number.min': 'rata_jeda_hari minimal -1.',
  }),
  recency_hari: Joi.number().integer().min(0).required().messages({
    'number.base': 'recency_hari harus berupa angka.',
    'number.integer': 'recency_hari harus berupa bilangan bulat.',
    'number.min': 'recency_hari tidak boleh negatif.',
    'any.required': 'recency_hari wajib diisi.',
  }),
  tenure_hari: Joi.number().integer().min(0).required().messages({
    'number.base': 'tenure_hari harus berupa angka.',
    'number.integer': 'tenure_hari harus berupa bilangan bulat.',
    'number.min': 'tenure_hari tidak boleh negatif.',
    'any.required': 'tenure_hari wajib diisi.',
  }),
});

const chatMessageItem = Joi.object({
  role: Joi.string().valid('user', 'assistant').required().messages({
    'any.only': 'Role pesan chatbot hanya boleh user atau assistant.',
    'any.required': 'Role pesan wajib diisi.',
  }),
  content: Joi.string().trim().min(1).max(4000).required().messages({
    'string.empty': 'Konten pesan chatbot tidak boleh kosong.',
    'string.max': 'Konten pesan maksimal 4000 karakter.',
    'any.required': 'Konten pesan wajib diisi.',
  }),
});

export const websiteChatSchema = Joi.object({
  session_id: Joi.string().trim().max(128).allow(null, ''),
  messages: Joi.array()
    .items(chatMessageItem)
    .min(1)
    .max(50)
    .custom((value: Array<{ role: string }>, helpers) => {
      if (value.length > 0 && value[value.length - 1].role !== 'user') {
        return helpers.error('any.invalid');
      }
      return value;
    })
    .messages({
      'array.min': 'Daftar messages minimal berisi 1 pesan.',
      'array.max': 'Daftar messages maksimal 50 pesan.',
      'any.invalid': 'Pesan terakhir dalam messages[] harus berasal dari role user.',
    }),
  message: Joi.string().trim().min(1).max(4000).messages({
    'string.empty': 'Pesan chatbot tidak boleh kosong.',
    'string.max': 'Pesan chatbot maksimal 4000 karakter.',
  }),
})
  .or('messages', 'message')
  .messages({
    'object.missing': 'Sertakan messages[] atau message untuk dikirim ke asisten chat.',
  });

export default {
  predictChurnSchema,
  websiteChatSchema,
};
