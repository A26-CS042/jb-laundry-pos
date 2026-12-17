import Joi from 'joi';

export const PUBLIC_SESSION_ID_REGEX = /^[a-zA-Z0-9._-]{12,120}$/;

const VALID_THREAD_STATUSES = [
  'MENUNGGU_FORM',
  'MENUNGGU_ADMIN',
  'DIBALAS_ADMIN',
  'DIJAWAB_OTOMATIS',
  'ESKALASI_OWNER',
  'DITOLAK_SOPAN',
  'MASUK_ANTREAN',
] as const;

export const publicSessionParamSchema = Joi.object({
  sessionId: Joi.string().pattern(PUBLIC_SESSION_ID_REGEX).required().messages({
    'string.pattern.base': 'Format sessionId percakapan tidak valid (minimal 12 karakter alfanumerik).',
    'any.required': 'sessionId percakapan wajib disertakan.',
  }),
});

export const adminSessionParamSchema = Joi.object({
  sessionId: Joi.string().trim().min(1).max(120).required().messages({
    'string.empty': 'ID atau sessionId percakapan wajib diisi.',
    'any.required': 'ID atau sessionId percakapan wajib disertakan.',
  }),
});

export const adminReplySchema = Joi.object({
  text: Joi.string().trim().min(1).max(4000).required().messages({
    'string.empty': 'Isi balasan tidak boleh kosong.',
    'string.max': 'Isi balasan maksimal 4000 karakter.',
    'any.required': 'Isi balasan wajib diisi.',
  }),
});

export const updateChatThreadSchema = Joi.object({
  ai_enabled: Joi.boolean(),
  status: Joi.string().valid(...VALID_THREAD_STATUSES).messages({
    'any.only': `status harus salah satu dari: ${VALID_THREAD_STATUSES.join(', ')}.`,
  }),
  owner_notified: Joi.boolean(),
  mark_read: Joi.boolean(),
})
  .min(1)
  .messages({
    'object.min': 'Sertakan minimal satu field pembaruan thread chat.',
  });

export const updateCustomerNameSchema = Joi.object({
  customer_name: Joi.string().trim().min(1).max(100).required().messages({
    'string.empty': 'Nama pelanggan tidak boleh kosong.',
    'string.max': 'Nama pelanggan maksimal 100 karakter.',
    'any.required': 'customer_name wajib diisi.',
  }),
});
