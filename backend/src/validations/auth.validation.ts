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
  // Email disimpan huruf kecil supaya login tidak gagal hanya karena kapitalisasi.
  email: Joi.string().trim().lowercase().email().required().messages({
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
  // Akun OWNER tidak bisa dibuat lewat registrasi; pemilik hanya menambahkan akun kasir.
  role: Joi.string().valid('STAFF').default('STAFF').messages({
    'any.only': 'Akun baru hanya dapat dibuat dengan peran STAFF.',
  }),
});

export const login = Joi.object({
  email: Joi.string().trim().lowercase().email().required().messages({
    'string.base': 'Email harus berupa teks.',
    'string.empty': 'Alamat email tidak boleh kosong.',
    'string.email': 'Format alamat email tidak valid.',
    'any.required': 'Alamat email wajib diisi untuk login.',
  }),
  password: Joi.string().max(128).required().messages({
    'string.base': 'Kata sandi harus berupa teks.',
    'string.empty': 'Kata sandi tidak boleh kosong.',
    'string.max': 'Kata sandi maksimal 128 karakter.',
    'any.required': 'Kata sandi wajib diisi untuk login.',
  }),
  remember_me: Joi.boolean().default(false).messages({
    'boolean.base': 'remember_me harus bernilai true atau false.',
  }),
});

export default {
  register,
  login,
};
