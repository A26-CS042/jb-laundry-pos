/**
 * Skema Validasi Joi untuk Modul Pelanggan & Prediksi Risiko Churn
 * Proyek Capstone: A26-CS042 - JB Laundry POS
 */

import Joi from 'joi';

export const CUSTOMER_SORT_FIELDS = ['last_order_at', 'total_spent', 'order_count'] as const;
export const CHURN_RISK_LEVELS = ['HIGH', 'MEDIUM', 'LOW'] as const;

// Setiap kandidat dievaluasi model FastAPI; batas 20 menjaga respons dasbor tetap di bawah 3 detik.
export const MAX_CHURN_RISK_LIMIT = 20;
const DEFAULT_CHURN_RISK_LIMIT = 10;
const MAX_RECENCY_DAYS = 3650;

export const listCustomersQuery = Joi.object({
  page: Joi.number().integer().min(1).default(1).messages({
    'number.base': 'Parameter page harus berupa angka.',
    'number.integer': 'Parameter page harus berupa bilangan bulat.',
    'number.min': 'Parameter page minimal 1.',
  }),
  limit: Joi.number().integer().min(1).max(100).default(20).messages({
    'number.base': 'Parameter limit harus berupa angka.',
    'number.integer': 'Parameter limit harus berupa bilangan bulat.',
    'number.min': 'Parameter limit minimal 1.',
    'number.max': 'Parameter limit maksimal 100.',
  }),
  search: Joi.string().trim().allow('').max(100).messages({
    'string.base': 'Kata kunci pencarian (search) harus berupa teks.',
    'string.max': 'Kata kunci pencarian (search) maksimal 100 karakter.',
  }),
  sort_by: Joi.string()
    .valid(...CUSTOMER_SORT_FIELDS)
    .default('last_order_at')
    .messages({ 'any.only': `sort_by harus salah satu dari: ${CUSTOMER_SORT_FIELDS.join(', ')}.` }),
  sort_order: Joi.string().valid('asc', 'desc').default('desc').messages({
    'any.only': 'sort_order hanya boleh asc atau desc.',
  }),
});

export const customerPhoneParam = Joi.object({
  phone: Joi.string()
    .trim()
    .pattern(/^(?:\+62|62|0)[0-9]{8,15}$/)
    .required()
    .messages({
      'string.empty': 'Nomor HP pelanggan wajib disertakan.',
      'string.pattern.base': 'Nomor HP pelanggan tidak valid. Gunakan format lokal (08xxx) atau internasional (628xxx / +628xxx).',
      'any.required': 'Nomor HP pelanggan wajib disertakan.',
    }),
});

export const churnRiskListQuery = Joi.object({
  limit: Joi.number().integer().min(1).max(MAX_CHURN_RISK_LIMIT).default(DEFAULT_CHURN_RISK_LIMIT).messages({
    'number.base': 'Parameter limit harus berupa angka.',
    'number.integer': 'Parameter limit harus berupa bilangan bulat.',
    'number.min': 'Parameter limit minimal 1.',
    'number.max': `Parameter limit maksimal ${MAX_CHURN_RISK_LIMIT}.`,
  }),
  min_recency_days: Joi.number().integer().min(0).max(MAX_RECENCY_DAYS).default(0).messages({
    'number.base': 'Parameter min_recency_days harus berupa angka.',
    'number.integer': 'Parameter min_recency_days harus berupa bilangan bulat.',
    'number.min': 'Parameter min_recency_days minimal 0.',
    'number.max': `Parameter min_recency_days maksimal ${MAX_RECENCY_DAYS}.`,
  }),
  risk_level: Joi.string()
    .valid(...CHURN_RISK_LEVELS)
    .messages({ 'any.only': `risk_level harus salah satu dari: ${CHURN_RISK_LEVELS.join(', ')}.` }),
});

export default {
  listCustomersQuery,
  customerPhoneParam,
  churnRiskListQuery,
};
