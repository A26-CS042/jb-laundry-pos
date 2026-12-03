import { ApiValidationError } from '../types/api.types';

/**
 * Error bisnis yang sudah memiliki status HTTP dan pesan siap tampil ke kasir.
 * Ditangkap oleh error.middleware dan dikembalikan apa adanya.
 */
export class AppError extends Error {
  readonly statusCode: number;
  readonly errors?: ApiValidationError[];

  constructor(statusCode: number, message: string, errors?: ApiValidationError[]) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.errors = errors;
  }
}

export default AppError;
