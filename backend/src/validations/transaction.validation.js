/**
 * Skema Validasi Joi untuk Transaksi Pembayaran Kasir & Rekap Kas
 * Proyek Capstone: A26-CS042 - JB Laundry POS
 * 
 * Aturan Pembayaran:
 * - payment_method wajib berupa: CASH, QRIS, atau BCA_TRANSFER.
 * - amount harus berupa bilangan bulat positif.
 */

const Joi = require('joi');

const createTransaction = Joi.object({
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

const generateDailyRecap = Joi.object({
  recap_date: Joi.date().iso().required().messages({
    'date.base': 'Format tanggal rekap harus berupa format tanggal ISO yang valid (YYYY-MM-DD).',
    'any.required': 'Tanggal rekapitulasi kas harian wajib ditentukan.',
  }),
});

module.exports = {
  createTransaction,
  generateDailyRecap,
};
