/**
 * Skema Validasi Joi untuk Katalog Tarif Layanan (model 3-dimensi DS)
 * Tim A26-CS042
 */

import Joi from 'joi';
import { AdditionalService, LaundryType } from '@prisma/client';

export const createService = Joi.object({
  dimension: Joi.string().valid('LAUNDRY_TYPE', 'ADDITIONAL_SERVICE').required().messages({
    'any.only': 'Dimensi tarif harus LAUNDRY_TYPE atau ADDITIONAL_SERVICE.',
    'any.required': 'Dimensi tarif wajib ditentukan.',
  }),
  code: Joi.when('dimension', {
    is: 'LAUNDRY_TYPE',
    then: Joi.string().valid(...Object.values(LaundryType)),
    otherwise: Joi.string().valid(...Object.values(AdditionalService)),
  })
    .required()
    .messages({
      'any.only': 'Kode tarif harus sesuai enum laundry_type atau additional_service.',
      'any.required': 'Kode tarif wajib diisi.',
    }),
  name: Joi.string().trim().min(3).max(100).required().messages({
    'string.empty': 'Nama layanan tidak boleh kosong.',
    'string.min': 'Nama layanan minimal 3 karakter.',
    'any.required': 'Nama layanan wajib diisi.',
  }),
  pricing_unit: Joi.string().valid('PER_KG', 'PER_ORDER').required().messages({
    'any.only': 'Satuan tarif harus PER_KG atau PER_ORDER.',
    'any.required': 'Satuan tarif wajib ditentukan.',
  }),
  price: Joi.number().integer().min(0).required().messages({
    'number.base': 'Harga layanan harus berupa angka numerik.',
    'number.integer': 'Harga layanan harus berupa bilangan bulat.',
    'number.min': 'Harga layanan tidak boleh negatif.',
    'any.required': 'Harga tarif layanan wajib diisi.',
  }),
  default_duration_hours: Joi.number().integer().positive().allow(null).messages({
    'number.positive': 'Durasi standar harus lebih dari 0 jam.',
  }),
  is_active: Joi.boolean().default(true),
});

export const updateService = Joi.object({
  name: Joi.string().trim().min(3).max(100),
  price: Joi.number().integer().min(0).messages({
    'number.min': 'Harga layanan tidak boleh negatif.',
  }),
  default_duration_hours: Joi.number().integer().positive().allow(null),
  is_active: Joi.boolean(),
})
  .min(1)
  .messages({
    'object.min': 'Minimal satu bidang harus dikirimkan untuk memperbarui layanan.',
  });

export default {
  createService,
  updateService,
};
