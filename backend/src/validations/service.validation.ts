/**
 * Skema Validasi Joi untuk Katalog Layanan JB Laundry
 * Tim A26-CS042
 */

import Joi from 'joi';

export const createService = Joi.object({
  code: Joi.string().trim().uppercase().min(2).max(20).required().messages({
    'string.empty': 'Kode layanan tidak boleh kosong.',
    'string.min': 'Kode layanan minimal 2 karakter.',
    'string.max': 'Kode layanan maksimal 20 karakter.',
    'any.required': 'Kode layanan unik wajib diisi (misal: CKR, CKE).',
  }),
  name: Joi.string().trim().min(3).max(100).required().messages({
    'string.empty': 'Nama layanan tidak boleh kosong.',
    'string.min': 'Nama layanan minimal 3 karakter.',
    'any.required': 'Nama layanan wajib diisi.',
  }),
  category: Joi.string().valid('KILOAN', 'SATUAN').required().messages({
    'any.only': 'Kategori layanan harus berupa KILOAN atau SATUAN.',
    'any.required': 'Kategori layanan wajib ditentukan.',
  }),
  package_type: Joi.string().valid('REGULER', 'EXPRESS', 'KILAT', 'SATUAN').required().messages({
    'any.only': 'Tipe paket harus berupa REGULER, EXPRESS, KILAT, atau SATUAN.',
    'any.required': 'Tipe paket layanan wajib diisi.',
  }),
  unit: Joi.string().valid('KG', 'PCS').required().messages({
    'any.only': 'Satuan hitung harus berupa KG atau PCS.',
    'any.required': 'Satuan hitung layanan wajib ditentukan.',
  }),
  price: Joi.number().integer().positive().required().messages({
    'number.base': 'Harga layanan harus berupa angka numerik.',
    'number.integer': 'Harga layanan harus berupa bilangan bulat.',
    'number.positive': 'Harga layanan harus bernilai lebih dari Rp 0.',
    'any.required': 'Harga tarif layanan wajib diisi.',
  }),
  default_duration_hours: Joi.number().integer().positive().required().messages({
    'number.base': 'Durasi standar harus berupa angka.',
    'number.positive': 'Durasi standar harus lebih dari 0 jam.',
    'any.required': 'Durasi pengerjaan default (jam) wajib diisi.',
  }),
  is_active: Joi.boolean().default(true),
});

export const updateService = Joi.object({
  name: Joi.string().trim().min(3).max(100),
  price: Joi.number().integer().positive().messages({
    'number.positive': 'Harga layanan harus bernilai lebih dari Rp 0.',
  }),
  default_duration_hours: Joi.number().integer().positive(),
  is_active: Joi.boolean(),
}).min(1).messages({
  'object.min': 'Minimal satu bidang harus dikirimkan untuk memperbarui layanan.',
});

export default {
  createService,
  updateService,
};
