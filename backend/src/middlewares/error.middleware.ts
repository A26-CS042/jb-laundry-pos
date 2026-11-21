/**
 * Global Error Handler Middleware
 */

import { Request, Response, NextFunction } from 'express';
import { error } from '../utils/response';

interface CustomError extends Error {
  code?: string;
  statusCode?: number;
  status?: number;
  meta?: { target?: string[] };
  isAxiosError?: boolean;
}

export const errorHandler = (err: CustomError, _req: Request, res: Response, _next: NextFunction): Response => {
  console.error('[ERROR] [Global Error Handler]:', err);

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

  if (err.isAxiosError) {
    return error(res, {
      statusCode: 503,
      message: 'Layanan AI/Data Science sedang tidak dapat dijangkau. Silakan coba kembali atau gunakan estimasi standar.',
      errors: [{ message: err.message }],
    });
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return error(res, {
      statusCode: 400,
      message: 'Format payload JSON pada request body tidak valid.',
    });
  }

  const statusCode = err.statusCode || 500;
  const message = err.message || 'Terjadi kesalahan internal pada server.';

  return error(res, {
    statusCode,
    message,
    errors: process.env.NODE_ENV === 'development' ? err.stack : undefined,
  });
};

export default errorHandler;
