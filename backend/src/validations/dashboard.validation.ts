/**
 * Skema Validasi Joi untuk Query Dasbor Rekap Kas
 * Tanggal memakai format YYYY-MM-DD dan dibaca di zona waktu outlet (WIB).
 */

import Joi from 'joi';
import { isValidDateString } from '../utils/dateRange';

export const businessDate = Joi.string()
  .custom((value: string, helpers) => (isValidDateString(value) ? value : helpers.error('any.invalid')))
  .messages({
    'string.base': 'Tanggal {{#label}} harus berupa teks YYYY-MM-DD.',
    'string.empty': 'Tanggal {{#label}} tidak boleh kosong.',
    'any.invalid': 'Tanggal {{#label}} harus berformat YYYY-MM-DD yang valid (contoh: 2026-11-27).',
  });

export const dateRangeQuery = Joi.object({
  from: businessDate,
  to: businessDate,
});

export const revenueTrendQuery = dateRangeQuery.keys({
  granularity: Joi.string().valid('day', 'week', 'month').default('day').messages({
    'any.only': 'granularity hanya boleh day, week, atau month.',
  }),
});

export const loadProjectionQuery = Joi.object({
  date: businessDate,
  days: Joi.number().integer().min(1).max(7).messages({
    'number.base': 'Parameter days harus berupa angka bulat 1 sampai 7.',
    'number.integer': 'Parameter days harus berupa angka bulat 1 sampai 7.',
    'number.min': 'Parameter days minimal 1 hari.',
    'number.max': 'Parameter days maksimal 7 hari.',
  }),
});

export default {
  dateRangeQuery,
  revenueTrendQuery,
  loadProjectionQuery,
};
