/**
 * Standard API Response Types
 */

export interface ApiValidationError {
  field?: string;
  message: string;
}

export interface ApiResponse<T = unknown> {
  status: 'success' | 'error' | 'processing';
  message: string;
  data?: T;
  errors?: ApiValidationError[] | string | null;
  meta?: Record<string, unknown> | null;
}
