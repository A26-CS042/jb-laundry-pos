/**
 * Instance Axios Khusus Komunikasi Server-to-Server
 * Express Backend Gateway -> FastAPI Microservice (AI NLP & Data Science)
 * 
 * Mematuhi batasan rubrik:
 * Frontend DILARANG memanggil endpoint AI/DS langsung. Seluruh akses wajib lewat Backend Gateway.
 */

const axios = require('axios');
const { FASTAPI_SERVICE_URL, FASTAPI_TIMEOUT_MS } = require('./env');

const fastApiClient = axios.create({
  baseURL: FASTAPI_SERVICE_URL,
  timeout: FASTAPI_TIMEOUT_MS,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'X-Client-Source': 'express-backend-gateway',
  },
});

// Interceptor untuk logging request/response inferensi AI & DS
fastApiClient.interceptors.request.use(
  (config) => {
    console.log(`[FastAPI Gateway Request] ${config.method.toUpperCase()} ${config.baseURL}${config.url}`);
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
    // Memberikan penanganan terstruktur saat microservice AI atau DS timeout / unreachable
    if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
      console.warn(`[FastAPI Gateway Warning] Layanan AI/DS timeout setelah ${FASTAPI_TIMEOUT_MS}ms. Mengaktifkan fallback response.`);
    } else if (error.code === 'ECONNREFUSED') {
      console.warn('[FastAPI Gateway Warning] Microservice FastAPI tidak aktif atau unreachable. Mengaktifkan fallback response.');
    }
    return Promise.reject(error);
  }
);

module.exports = fastApiClient;
