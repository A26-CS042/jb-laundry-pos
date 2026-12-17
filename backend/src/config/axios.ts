/**
 * Instance Axios Khusus Komunikasi Server-to-Server
 * Express Backend Gateway -> FastAPI Microservice (AI NLP & Data Science)
 * 
 * Mematuhi batasan rubrik:
 * Frontend DILARANG memanggil endpoint AI/DS langsung. Seluruh akses wajib lewat Backend Gateway.
 */

import axios, { AxiosHeaders, AxiosInstance } from 'axios';
import { FASTAPI_CUSTOM_HEADERS, FASTAPI_SERVICE_URL, FASTAPI_TIMEOUT_MS } from './env';
import { getRequestId } from '../utils/requestContext';

/**
 * Menyusun header default server-to-server Express -> FastAPI ditambah header opsional dari .env.
 */
export const buildFastApiHeaders = (
  customHeaders: Record<string, string> = FASTAPI_CUSTOM_HEADERS
): Record<string, string> => ({
  'Content-Type': 'application/json',
  'Accept': 'application/json',
  'X-Client-Source': 'express-backend-gateway',
  ...customHeaders,
});

export const fastApiClient: AxiosInstance = axios.create({
  baseURL: FASTAPI_SERVICE_URL,
  timeout: FASTAPI_TIMEOUT_MS,
  headers: buildFastApiHeaders(),
});

fastApiClient.interceptors.request.use(
  (config) => {
    const requestId = getRequestId();
    if (requestId) {
      const headers = AxiosHeaders.from(config.headers);
      headers.set('X-Request-Id', requestId);
      config.headers = headers;
    }
    const reqTag = requestId ? ` [req=${requestId}]` : '';
    console.log(`[INFO] [FastAPI Gateway Request]${reqTag} ${config.method?.toUpperCase()} ${config.baseURL}${config.url}`);
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

fastApiClient.interceptors.response.use(
  (response) => {
    return response;
  },
  (error) => {
    if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
      const timeoutMs = error.config?.timeout ?? FASTAPI_TIMEOUT_MS;
      console.warn(`[WARN] [FastAPI Gateway] Layanan AI/DS timeout setelah ${timeoutMs}ms. Mengaktifkan fallback response.`);
    } else if (error.code === 'ECONNREFUSED') {
      console.warn('[WARN] [FastAPI Gateway] Microservice FastAPI tidak aktif atau unreachable. Mengaktifkan fallback response.');
    }
    return Promise.reject(error);
  }
);

export default fastApiClient;
