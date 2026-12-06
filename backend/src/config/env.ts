/**
 * Konfigurasi Environment Variable
 * Proyek Capstone A26-CS042
 */

import dotenv from 'dotenv';

dotenv.config();

/**
 * Mem-parsing JSON object dari FASTAPI_CUSTOM_HEADERS menjadi header string key/value.
 * Mengabaikan nilai kosong/non-string dan tidak mencatat isi rahasia ke log bila format tidak valid.
 */
export const parseFastApiCustomHeaders = (raw?: string): Record<string, string> => {
  if (!raw || !raw.trim()) {
    return {};
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    console.warn('[WARN] [Config] FASTAPI_CUSTOM_HEADERS bukan JSON object valid; diabaikan.');
    return {};
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    console.warn('[WARN] [Config] FASTAPI_CUSTOM_HEADERS bukan JSON object valid; diabaikan.');
    return {};
  }

  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed)) {
    const trimmedKey = key.trim();
    if (trimmedKey && typeof value === 'string' && value.trim()) {
      headers[trimmedKey] = value.trim();
    }
  }
  return headers;
};

const DEFAULT_CLIENT_ORIGIN = 'http://localhost:5173';

/**
 * Mem-parsing daftar origin CORS yang dipisahkan koma menjadi array yang bersih.
 */
export const parseClientOrigins = (raw?: string): string[] => {
  if (!raw || !raw.trim()) {
    return [DEFAULT_CLIENT_ORIGIN];
  }

  const origins = raw
    .split(',')
    .map((entry) => entry.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  return origins.length > 0 ? origins : [DEFAULT_CLIENT_ORIGIN];
};

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Memeriksa apakah origin request diizinkan oleh daftar origin/wildcard (mis. https://*.vercel.app).
 */
export const isOriginAllowed = (origin: string | undefined, allowedOrigins: string[]): boolean => {
  if (!origin) {
    return true;
  }

  const normalizedOrigin = origin.trim().replace(/\/+$/, '');
  for (const pattern of allowedOrigins) {
    if (pattern === '*' || pattern === normalizedOrigin) {
      return true;
    }

    if (pattern.includes('*')) {
      const regexPattern = `^${pattern.split('*').map(escapeRegex).join('[^/]+')}$`;
      if (new RegExp(regexPattern).test(normalizedOrigin)) {
        return true;
      }
    }
  }

  return false;
};

export const PORT: number = parseInt(process.env.PORT || '5000', 10);
export const NODE_ENV: string = process.env.NODE_ENV || 'development';
export const DATABASE_URL: string | undefined = process.env.DATABASE_URL;
export const FASTAPI_SERVICE_URL: string = process.env.FASTAPI_SERVICE_URL || 'http://localhost:8000';
export const FASTAPI_TIMEOUT_MS: number = parseInt(process.env.FASTAPI_TIMEOUT_MS || '2000', 10);
export const FASTAPI_CUSTOM_HEADERS: Record<string, string> = parseFastApiCustomHeaders(
  process.env.FASTAPI_CUSTOM_HEADERS
);
export const CLIENT_ORIGINS: string[] = parseClientOrigins(process.env.CLIENT_ORIGIN);
export const CLIENT_ORIGIN: string = process.env.CLIENT_ORIGIN || DEFAULT_CLIENT_ORIGIN;
// Outlet berada di Jakarta; dipakai untuk kode order harian & rekap kas per tanggal lokal.
export const BUSINESS_TIMEZONE: string = process.env.BUSINESS_TIMEZONE || 'Asia/Jakarta';
export const BUSINESS_NAME: string = process.env.BUSINESS_NAME || 'JB Laundry';
const defaultPublicWebUrl =
  CLIENT_ORIGINS.find((origin) => !origin.includes('*')) || DEFAULT_CLIENT_ORIGIN;
// Alamat publik aplikasi web; nota digital dibuka di `${PUBLIC_WEB_URL}/nota/:orderId`.
export const PUBLIC_WEB_URL: string = (process.env.PUBLIC_WEB_URL || defaultPublicWebUrl).replace(/\/+$/, '');
