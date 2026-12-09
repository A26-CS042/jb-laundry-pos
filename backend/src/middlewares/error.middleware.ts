/**
 * Global Error Handler Middleware
 */

import { Request, Response, NextFunction } from 'express';
import { Prisma } from '@prisma/client';
import { error } from '../utils/response';
import AppError from '../utils/appError';

interface CustomError extends Error {
  code?: string;
  statusCode?: number;
  status?: number;
  type?: string;
  meta?: { target?: string[] };
  isAxiosError?: boolean;
  response?: { status?: number };
}

export const GENERIC_SERVER_ERROR_MESSAGE = 'Terjadi kesalahan internal pada server.';

export const errorHandler = (err: CustomError, _req: Request, res: Response, _next: NextFunction): Response => {
  if (err instanceof AppError) {
    if (err.statusCode >= 500) console.error('[ERROR] [Global Error Handler]:', err);
    return error(res, { statusCode: err.statusCode, message: err.message, errors: err.errors });
  }

  // Serialization failure yang tetap bentrok setelah retry di service (dua kasir mencatat bersamaan).
  if (err.code === 'P2034') {
    console.warn('[WARN] [Global Error Handler]: Konflik transaksi Serializable (P2034) setelah retry.');
    return error(res, {
      statusCode: 409,
      message: 'Data sedang diperbarui oleh kasir lain. Silakan muat ulang lalu coba kembali.',
    });
  }

  if (err.type === 'entity.too.large' || err.status === 413 || err.statusCode === 413) {
    console.warn('[WARN] [Global Error Handler]: Ukuran payload request melebihi batas maksimum.');
    return error(res, {
      statusCode: 413,
      message: 'Ukuran payload request melebihi batas maksimum yang diizinkan.',
    });
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    console.warn('[WARN] [Global Error Handler]: Format payload JSON pada request body tidak valid.');
    return error(res, {
      statusCode: 400,
      message: 'Format payload JSON pada request body tidak valid.',
    });
  }

  if (err.isAxiosError) {
    // Catat ringkasan aman saja agar err.config.headers (mis. FASTAPI_CUSTOM_HEADERS) tidak masuk log.
    console.error('[ERROR] [Global Error Handler] [Axios]:', {
      code: err.code,
      status: err.response?.status,
      message: err.message,
    });
    return error(res, {
      statusCode: 503,
      message: 'Layanan AI/Data Science sedang tidak dapat dijangkau. Silakan coba kembali atau gunakan estimasi standar.',
    });
  }

  console.error('[ERROR] [Global Error Handler]:', err);

  if (err instanceof Prisma.PrismaClientInitializationError) {
    return error(res, {
      statusCode: 503,
      message: 'Basis data sedang tidak dapat dijangkau. Silakan coba beberapa saat lagi.',
    });
  }

  if (err.code === 'P2002') {
    const targetField = err.meta?.target ? err.meta.target.join(', ') : 'bidang unik';
    return error(res, {
      statusCode: 409,
      message: `Data dengan ${targetField} tersebut sudah terdaftar di sistem.`,
      errors: [{ field: targetField, message: 'Nilai harus unik dan tidak boleh duplikat.' }],
    });
  }

  if (err.code === 'P2025') {
    return error(res, {
      statusCode: 404,
      message: 'Data yang dicari tidak ditemukan di basis data.',
    });
  }

  if (err.code === 'P2003') {
    return error(res, {
      statusCode: 400,
      message: 'Relasi data tidak valid. ID referensi yang dimasukkan tidak ditemukan.',
    });
  }

  const rawStatus = err.statusCode ?? err.status ?? 500;
  const statusCode = Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus <= 599 ? rawStatus : 500;
  const isProduction = process.env.NODE_ENV === 'production';
  const isDevelopment = process.env.NODE_ENV === 'development';
  const message =
    statusCode >= 500 && isProduction ? GENERIC_SERVER_ERROR_MESSAGE : err.message || GENERIC_SERVER_ERROR_MESSAGE;

  return error(res, {
    statusCode,
    message,
    errors: isDevelopment ? err.stack : undefined,
  });
};

export default errorHandler;
