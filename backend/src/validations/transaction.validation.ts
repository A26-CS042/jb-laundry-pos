/**
 * Skema Validasi Joi untuk Transaksi Pembayaran Kasir & Ledger Pembayaran
 * Proyek Capstone: A26-CS042 - JB Laundry POS
 */

import Joi from 'joi';
import AppError from '../utils/appError';
import { businessDate } from './dashboard.validation';

export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;

export const parseIdempotencyKey = (rawHeader: string | string[] | undefined): string | null => {
  if (rawHeader === undefined) return null;
  const trimmed = Array.isArray(rawHeader) ? '' : rawHeader.trim();
  if (Array.isArray(rawHeader) || !IDEMPOTENCY_KEY_PATTERN.test(trimmed)) {
    throw new AppError(400, 'Header Idempotency-Key tidak valid.', [
      {
        field: 'Idempotency-Key',
        message: 'Idempotency-Key harus 8-100 karakter huruf, angka, tanda hubung (-), atau garis bawah (_).',
      },
    ]);
  }
  return trimmed;
};

export const createTransaction = Joi.object({
  order_id: Joi.string().uuid().required().messages({
    'string.empty': 'ID pesanan tidak boleh kosong.',
    'string.guid': 'Format ID pesanan harus berupa UUID yang valid.',
    'any.required': 'ID pesanan (order_id) wajib disertakan untuk pembayaran.',
  }),
  payment_method: Joi.string()
    .valid('CASH', 'QRIS', 'BCA_TRANSFER')
    .required()
    .messages({
      'string.empty': 'Metode pembayaran tidak boleh kosong.',
      'any.only': 'Metode pembayaran tidak valid. Hanya menerima CASH, QRIS, atau BCA_TRANSFER.',
      'any.required': 'Metode pembayaran wajib dipilih (CASH, QRIS, atau BCA_TRANSFER).',
    }),
  amount: Joi.number().integer().positive().required().messages({
    'number.base': 'Nominal pembayaran harus berupa angka numerik.',
    'number.integer': 'Nominal pembayaran harus berupa bilangan bulat.',
    'number.positive': 'Nominal pembayaran harus bernilai lebih dari Rp 0.',
    'any.required': 'Nominal pembayaran wajib diisi.',
  }),
  notes: Joi.string().trim().allow(null, '').max(255).messages({
    'string.max': 'Catatan transaksi pembayaran maksimal 255 karakter.',
  }),
});

export const listTransactionsQuery = Joi.object({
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
  from: businessDate,
  to: businessDate,
  payment_method: Joi.string()
    .valid('CASH', 'QRIS', 'BCA_TRANSFER')
    .messages({
      'any.only': 'Metode pembayaran tidak valid. Hanya menerima CASH, QRIS, atau BCA_TRANSFER.',
    }),
  order_id: Joi.string().uuid().messages({
    'string.guid': 'Format order_id harus berupa UUID yang valid.',
  }),
  recorded_by: Joi.string().uuid().messages({
    'string.guid': 'Format recorded_by harus berupa UUID yang valid.',
  }),
  q: Joi.string().trim().allow('').max(100).messages({
    'string.base': 'Kata kunci pencarian (q) harus berupa teks.',
    'string.max': 'Kata kunci pencarian (q) maksimal 100 karakter.',
  }),
  include_cancelled: Joi.boolean().truthy('true').falsy('false').default(false).messages({
    'boolean.base': 'Parameter include_cancelled harus bernilai boolean (true/false).',
  }),
});

export default {
  createTransaction,
  listTransactionsQuery,
};
