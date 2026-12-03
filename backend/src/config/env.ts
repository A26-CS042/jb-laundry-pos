/**
 * Konfigurasi Environment Variable
 * Proyek Capstone A26-CS042
 */

import dotenv from 'dotenv';

dotenv.config();

export const PORT: number = parseInt(process.env.PORT || '5000', 10);
export const NODE_ENV: string = process.env.NODE_ENV || 'development';
export const DATABASE_URL: string | undefined = process.env.DATABASE_URL;
export const FASTAPI_SERVICE_URL: string = process.env.FASTAPI_SERVICE_URL || 'http://localhost:8000';
export const FASTAPI_TIMEOUT_MS: number = parseInt(process.env.FASTAPI_TIMEOUT_MS || '2000', 10);
export const CLIENT_ORIGIN: string = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
// Outlet berada di Jakarta; dipakai untuk kode order harian & rekap kas per tanggal lokal.
export const BUSINESS_TIMEZONE: string = process.env.BUSINESS_TIMEZONE || 'Asia/Jakarta';
export const BUSINESS_NAME: string = process.env.BUSINESS_NAME || 'JB Laundry';
// Alamat publik aplikasi web; nota digital dibuka di `${PUBLIC_WEB_URL}/nota/:orderId`.
export const PUBLIC_WEB_URL: string = (process.env.PUBLIC_WEB_URL || CLIENT_ORIGIN).replace(/\/+$/, '');
