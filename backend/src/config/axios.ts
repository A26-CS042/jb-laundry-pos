/**
 * Instance Axios Khusus Komunikasi Server-to-Server
 * Express Backend Gateway -> FastAPI Microservice (AI NLP & Data Science)
 * 
 * Mematuhi batasan rubrik:
 * Frontend DILARANG memanggil endpoint AI/DS langsung. Seluruh akses wajib lewat Backend Gateway.
 */

import axios, { AxiosInstance } from 'axios';
import { FASTAPI_CUSTOM_HEADERS, FASTAPI_SERVICE_URL, FASTAPI_TIMEOUT_MS } from './env';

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
    console.log(`[INFO] [FastAPI Gateway Request] ${config.method?.toUpperCase()} ${config.baseURL}${config.url}`);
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
      console.warn(`[WARN] [FastAPI Gateway] Layanan AI/DS timeout setelah ${FASTAPI_TIMEOUT_MS}ms. Mengaktifkan fallback response.`);
    } else if (error.code === 'ECONNREFUSED') {
      console.warn('[WARN] [FastAPI Gateway] Microservice FastAPI tidak aktif atau unreachable. Mengaktifkan fallback response.');
    }
    return Promise.reject(error);
  }
);

export default fastApiClient;
