/**
 * Standard API Response Helper
 */

import { Response } from 'express';
import { ApiResponse, ApiValidationError } from '../types/api.types';

interface SuccessOptions<T> {
  statusCode?: number;
  message?: string;
  data?: T;
  meta?: Record<string, unknown> | null;
}

interface ErrorOptions {
  statusCode?: number;
  message?: string;
  errors?: ApiValidationError[] | string | null;
}

interface ProcessingOptions<T> {
  statusCode?: number;
  message?: string;
  data?: T;
}

export const success = <T>(
  res: Response,
  { statusCode = 200, message = 'Berhasil', data = null as unknown as T, meta = null }: SuccessOptions<T>
): Response => {
  const responseBody: ApiResponse<T> = {
    status: 'success',
    message,
    data,
  };

  if (meta) {
    responseBody.meta = meta;
  }

  return res.status(statusCode).json(responseBody);
};

export const error = (
  res: Response,
  { statusCode = 500, message = 'Terjadi kesalahan pada server', errors = null }: ErrorOptions
): Response => {
  const responseBody: ApiResponse = {
    status: 'error',
    message,
  };

  if (errors) {
    responseBody.errors = errors;
  }

  return res.status(statusCode).json(responseBody);
};

export const processing = <T>(
  res: Response,
  { statusCode = 202, message = 'Sedang diproses', data = null as unknown as T }: ProcessingOptions<T>
): Response => {
  return res.status(statusCode).json({
    status: 'processing',
    message,
    data,
  });
};

export default {
  success,
  error,
  processing,
};
