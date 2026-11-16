/**
 * Konfigurasi Environment Variable
 * Proyek Capstone A26-CS042
 */

require('dotenv').config();

module.exports = {
  PORT: process.env.PORT || 5000,
  NODE_ENV: process.env.NODE_ENV || 'development',
  DATABASE_URL: process.env.DATABASE_URL,
  FASTAPI_SERVICE_URL: process.env.FASTAPI_SERVICE_URL || 'http://localhost:8000',
  FASTAPI_TIMEOUT_MS: parseInt(process.env.FASTAPI_TIMEOUT_MS, 10) || 5000,
  CLIENT_ORIGIN: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
};
