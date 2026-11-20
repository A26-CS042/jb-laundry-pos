/**
 * Skema Validasi Joi untuk Autentikasi & Akun Pengguna
 * Tim A26-CS042 - JB Laundry POS
 */

import Joi from 'joi';

export const register = Joi.object({
  name: Joi.string().trim().min(3).max(100).required().messages({
    'string.base': 'Nama lengkap harus berupa teks.',
    'string.empty': 'Nama lengkap tidak boleh kosong.',
    'string.min': 'Nama lengkap minimal memiliki panjang 3 karakter.',
    'string.max': 'Nama lengkap maksimal 100 karakter.',
    'any.required': 'Nama lengkap wajib diisi.',
  }),
  email: Joi.string().trim().email().required().messages({
    'string.base': 'Email harus berupa teks.',
    'string.empty': 'Alamat email tidak boleh kosong.',
    'string.email': 'Format alamat email tidak valid (contoh: staff@jblaundry.com).',
    'any.required': 'Alamat email wajib diisi.',
  }),
  password: Joi.string().min(6).max(50).required().messages({
    'string.base': 'Kata sandi harus berupa teks.',
    'string.empty': 'Kata sandi tidak boleh kosong.',
    'string.min': 'Kata sandi minimal memiliki panjang 6 karakter.',
    'string.max': 'Kata sandi maksimal 50 karakter.',
    'any.required': 'Kata sandi wajib diisi.',
  }),
  role: Joi.string().valid('OWNER', 'STAFF').default('STAFF').messages({
    'any.only': 'Peran pengguna (role) hanya boleh bernilai OWNER atau STAFF.',
  }),
});

export const login = Joi.object({
  email: Joi.string().trim().email().required().messages({
    'string.empty': 'Alamat email tidak boleh kosong.',
    'string.email': 'Format alamat email tidak valid.',
    'any.required': 'Alamat email wajib diisi untuk login.',
  }),
  password: Joi.string().required().messages({
    'string.empty': 'Kata sandi tidak boleh kosong.',
    'any.required': 'Kata sandi wajib diisi untuk login.',
  }),
});

export default {
  register,
  login,
};
