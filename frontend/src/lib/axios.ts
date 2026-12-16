/**
 * Instance Axios Frontend
 *
 * ATURAN ARSITEKTUR KETAT:
 * Frontend DILARANG memanggil endpoint FastAPI (AI/DS) secara langsung.
 * Seluruh pemanggilan jaringan WAJIB melewati Backend Express.js (/api/v1/...)
 * yang bertindak sebagai Backend Gateway.
 *
 * Autentikasi web memakai cookie HttpOnly (`jbl_session`) lewat `withCredentials: true`
 * tanpa menyimpan JWT di localStorage.
 */

import axios, { AxiosError, AxiosInstance, AxiosResponse } from 'axios';

declare module 'axios' {
  export interface AxiosRequestConfig {
    returnFullResponse?: boolean;
  }
}

export const UNAUTHORIZED_EVENT = 'jb:auth:unauthorized';

export interface ApiFieldError {
  field?: string;
  message?: string;
}

export interface ApiErrorShape {
  message: string;
  status: string;
  errors: ApiFieldError[] | null;
  statusCode: number;
}

const apiBaseUrl: string = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';

export const apiClient: AxiosInstance = axios.create({
  baseURL: apiBaseUrl,
  timeout: 10000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

const AUTH_EXEMPT_401_PATHS = ['/auth/login', '/auth/logout', '/auth/me'];

apiClient.interceptors.response.use(
  (response: AxiosResponse) => (response.config.returnFullResponse ? response : response.data),
  (error: AxiosError<{ message?: string; status?: string; errors?: ApiFieldError[] | null }>) => {
    const statusCode = error.response?.status || (error.code === 'ECONNABORTED' ? 503 : 503);
    const customError: ApiErrorShape = {
      message:
        error.response?.data?.message ||
        (error.code === 'ECONNABORTED'
          ? 'Permintaan ke server melampaui batas waktu. Silakan coba lagi.'
          : 'Terjadi gangguan koneksi ke server backend.'),
      status: error.response?.data?.status || 'error',
      errors: error.response?.data?.errors || null,
      statusCode,
    };

    const requestUrl = error.config?.url || '';
    const isAuthExempt = AUTH_EXEMPT_401_PATHS.some((path) => requestUrl.includes(path));
    if (statusCode === 401 && !isAuthExempt && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: customError }));
    }

    return Promise.reject(customError);
  }
);

export default apiClient;
