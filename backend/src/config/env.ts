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
// `*` pada pola origin hanya mewakili satu label hostname (huruf kecil, angka, tanda hubung),
// jadi tidak bisa diisi titik, path, query, atau userinfo seperti `https://a@evil.domain-umkm.com`.
const WILDCARD_HOST_LABEL = '[a-z0-9-]+';
const SUBDOMAIN_WILDCARD_PATTERN = /^https?:\/\/\*\.([a-z0-9-]+\.)+[a-z0-9-]+(:\d+)?$/i;
const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

const isValidOriginPattern = (entry: string): boolean => {
  if (entry === '*' || entry.toLowerCase() === 'null') {
    return false;
  }
  if (entry.includes('*')) {
    return SUBDOMAIN_WILDCARD_PATTERN.test(entry);
  }
  return true;
};

/**
 * Mem-parsing daftar origin CORS yang dipisahkan koma menjadi array yang bersih.
 * Pola wildcard terbuka (`*`, `https://*`, `null`) ditolak karena `credentials: true` aktif.
 */
export const parseClientOrigins = (raw?: string): string[] => {
  if (!raw || !raw.trim()) {
    return [DEFAULT_CLIENT_ORIGIN];
  }

  const rawEntries = raw
    .split(',')
    .map((entry) => entry.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (rawEntries.length === 0) {
    return [DEFAULT_CLIENT_ORIGIN];
  }

  const validOrigins: string[] = [];
  for (const entry of rawEntries) {
    if (!isValidOriginPattern(entry)) {
      console.warn(
        `[WARN] [Config] CLIENT_ORIGIN menolak pola wildcard/tidak valid "${entry}" saat credentials aktif; entri diabaikan.`
      );
      continue;
    }
    validOrigins.push(entry);
  }

  return validOrigins;
};

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Memeriksa apakah origin request diizinkan oleh daftar origin/subdomain wildcard (mis. https://*.domain-umkm.com).
 * Wildcard terbuka `*` dan origin `null` selalu ditolak karena `credentials: true` aktif.
 */
export const isOriginAllowed = (origin: string | undefined, allowedOrigins: string[]): boolean => {
  if (!origin) {
    return true;
  }

  const normalizedOrigin = origin.trim().replace(/\/+$/, '');
  if (normalizedOrigin.toLowerCase() === 'null') {
    return false;
  }

  for (const pattern of allowedOrigins) {
    if (!isValidOriginPattern(pattern)) {
      continue;
    }

    if (!pattern.includes('*')) {
      if (pattern === normalizedOrigin) {
        return true;
      }
      continue;
    }

    const regexPattern = `^${pattern.split('*').map(escapeRegex).join(WILDCARD_HOST_LABEL)}$`;
    if (new RegExp(regexPattern).test(normalizedOrigin)) {
      return true;
    }
  }

  return false;
};

const isPublicHttpsOrigin = (origin: string): boolean => {
  try {
    const { protocol, hostname } = new URL(origin);
    return protocol === 'https:' && !LOOPBACK_HOSTNAMES.has(hostname) && !hostname.endsWith('.localhost');
  } catch {
    return false;
  }
};

/**
 * Fallback PUBLIC_WEB_URL saat env tidak diisi: origin https non-localhost diutamakan agar tautan
 * nota di production tidak diam-diam mengarah ke localhost; pola wildcard dilewati karena bukan URL.
 */
export const resolveDefaultPublicWebUrl = (origins: string[]): string => {
  const concreteOrigins = origins.filter((origin) => !origin.includes('*'));
  return concreteOrigins.find(isPublicHttpsOrigin) ?? concreteOrigins[0] ?? DEFAULT_CLIENT_ORIGIN;
};

/**
 * Jumlah hop reverse proxy yang dipercaya Express (`trust proxy`) agar req.ip dibaca dari
 * X-Forwarded-For yang ditulis proxy Vercel, bukan dari header kiriman klien.
 * Default 1 bila env VERCEL terisi atau NODE_ENV=production, selain itu 0. Hanya angka yang
 * diterima: `true` (percaya semua hop) ditolak karena membuat IP klien mudah dipalsukan.
 */
export const resolveTrustProxy = (
  raw: string | undefined,
  runtime: { vercel?: string; nodeEnv: string }
): number => {
  const behindProxy = Boolean(runtime.vercel?.trim()) || runtime.nodeEnv === 'production';
  const fallback = behindProxy ? 1 : 0;
  const value = raw?.trim();
  if (!value) {
    return fallback;
  }
  if (/^\d+$/.test(value)) {
    return parseInt(value, 10);
  }
  console.warn(`[WARN] [Config] TRUST_PROXY harus berupa angka hop (0, 1, 2, ...); memakai default ${fallback}.`);
  return fallback;
};

const MIN_JWT_SECRET_LENGTH = 32;

/**
 * JWT_SECRET sengaja tanpa nilai default: secret bawaan yang ikut ter-commit membuat siapa pun bisa
 * memalsukan token pemilik. Kosong atau kurang dari 32 karakter dianggap belum diisi, sehingga
 * endpoint terproteksi menolak dengan 500 sementara endpoint publik (nota, chat) tetap berjalan.
 */
export const resolveJwtSecret = (raw: string | undefined): string | null => {
  const value = raw?.trim();
  if (!value) {
    return null;
  }
  if (value.length < MIN_JWT_SECRET_LENGTH) {
    console.warn(
      `[WARN] [Config] JWT_SECRET minimal ${MIN_JWT_SECRET_LENGTH} karakter; login dinonaktifkan sampai secret diganti.`
    );
    return null;
  }
  return value;
};

export type AuthCookieSameSite = 'lax' | 'strict' | 'none';

export interface AuthCookieConfig {
  name: string;
  sameSite: AuthCookieSameSite;
  secure: boolean;
  domain?: string;
}

const DEFAULT_AUTH_COOKIE_NAME = 'jbl_session';
const SAME_SITE_VALUES: readonly AuthCookieSameSite[] = ['lax', 'strict', 'none'];

/**
 * Atribut cookie sesi diatur lewat env agar pindah domain production cukup dari panel Vercel.
 * Default lokal `SameSite=Lax` tanpa `Secure`; `Secure` otomatis aktif di production. Browser
 * menolak `SameSite=None` tanpa `Secure`, jadi kombinasi itu dipaksa `Secure`.
 */
export const resolveAuthCookieConfig = (
  raw: { name?: string; sameSite?: string; secure?: string; domain?: string },
  nodeEnv: string
): AuthCookieConfig => {
  let name = raw.name?.trim() || DEFAULT_AUTH_COOKIE_NAME;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(name)) {
    console.warn(`[WARN] [Config] AUTH_COOKIE_NAME tidak valid; memakai ${DEFAULT_AUTH_COOKIE_NAME}.`);
    name = DEFAULT_AUTH_COOKIE_NAME;
  }

  const sameSiteRaw = raw.sameSite?.trim().toLowerCase();
  let sameSite: AuthCookieSameSite = 'lax';
  if (sameSiteRaw) {
    if ((SAME_SITE_VALUES as readonly string[]).includes(sameSiteRaw)) {
      sameSite = sameSiteRaw as AuthCookieSameSite;
    } else {
      console.warn('[WARN] [Config] AUTH_COOKIE_SAMESITE harus lax, strict, atau none; memakai lax.');
    }
  }

  const secureDefault = nodeEnv === 'production';
  const secureRaw = raw.secure?.trim().toLowerCase();
  let secure = secureDefault;
  if (secureRaw === 'true' || secureRaw === 'false') {
    secure = secureRaw === 'true';
  } else if (secureRaw) {
    console.warn(`[WARN] [Config] AUTH_COOKIE_SECURE harus true atau false; memakai ${secureDefault}.`);
  }
  if (sameSite === 'none' && !secure) {
    console.warn('[WARN] [Config] AUTH_COOKIE_SAMESITE=none mewajibkan Secure; AUTH_COOKIE_SECURE dipaksa true.');
    secure = true;
  }

  const domain = raw.domain?.trim() || undefined;
  if (domain && !/^\.?[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*$/.test(domain)) {
    console.warn('[WARN] [Config] AUTH_COOKIE_DOMAIN tidak valid; cookie dibatasi ke host backend.');
    return { name, sameSite, secure };
  }

  return domain ? { name, sameSite, secure, domain } : { name, sameSite, secure };
};

export const REQUEST_BODY_LIMIT = '256kb';

/**
 * Mem-parsing bilangan bulat positif dari env; fallback bila kosong atau tidak valid.
 */
export const resolvePositiveInt = (raw: string | undefined, fallback: number, envName: string): number => {
  const value = raw?.trim();
  if (!value) {
    return fallback;
  }
  if (/^\d+$/.test(value)) {
    const parsed = parseInt(value, 10);
    if (parsed > 0) {
      return parsed;
    }
  }
  console.warn(`[WARN] [Config] ${envName} harus berupa bilangan bulat positif; memakai default ${fallback}.`);
  return fallback;
};

export const MAX_FASTAPI_LLM_TIMEOUT_MS = 7000;

export const resolveClampedPositiveInt = (
  raw: string | undefined,
  fallback: number,
  max: number,
  envName: string
): number => {
  const parsed = resolvePositiveInt(raw, fallback, envName);
  if (parsed > max) {
    console.warn(`[WARN] [Config] ${envName}=${parsed} melebihi batas maksimum ${max}ms; dibatasi menjadi ${max}ms.`);
    return max;
  }
  return parsed;
};

export const normalizeServiceUrl = (raw: string | undefined, fallback = 'http://localhost:8000'): string => {
  const trimmed = raw?.trim().replace(/\/+$/, '');
  return trimmed || fallback;
};

export const PORT: number = parseInt(process.env.PORT || '5000', 10);
export const NODE_ENV: string = process.env.NODE_ENV || 'development';
export const TRUST_PROXY: number = resolveTrustProxy(process.env.TRUST_PROXY, {
  vercel: process.env.VERCEL,
  nodeEnv: NODE_ENV,
});
export const DATABASE_URL: string | undefined = process.env.DATABASE_URL;
export const FASTAPI_SERVICE_URL: string = normalizeServiceUrl(process.env.FASTAPI_SERVICE_URL);
export const FASTAPI_TIMEOUT_MS: number = resolvePositiveInt(
  process.env.FASTAPI_TIMEOUT_MS,
  2000,
  'FASTAPI_TIMEOUT_MS'
);
export const FASTAPI_CHAT_TIMEOUT_MS: number = resolvePositiveInt(
  process.env.FASTAPI_CHAT_TIMEOUT_MS,
  9000,
  'FASTAPI_CHAT_TIMEOUT_MS'
);
export const FASTAPI_LLM_TIMEOUT_MS: number = resolveClampedPositiveInt(
  process.env.FASTAPI_LLM_TIMEOUT_MS,
  6000,
  MAX_FASTAPI_LLM_TIMEOUT_MS,
  'FASTAPI_LLM_TIMEOUT_MS'
);
export const FASTAPI_CUSTOM_HEADERS: Record<string, string> = parseFastApiCustomHeaders(
  process.env.FASTAPI_CUSTOM_HEADERS
);
export const CLIENT_ORIGINS: string[] = parseClientOrigins(process.env.CLIENT_ORIGIN);
export const CLIENT_ORIGIN: string = process.env.CLIENT_ORIGIN || DEFAULT_CLIENT_ORIGIN;
if (NODE_ENV === 'production' && CLIENT_ORIGINS.length === 0) {
  console.warn(
    '[WARN] [Config] CLIENT_ORIGIN tidak memiliki origin valid; seluruh request lintas-origin browser akan ditolak.'
  );
}
// Outlet berada di Jakarta; dipakai untuk kode order harian & rekap kas per tanggal lokal.
export const BUSINESS_TIMEZONE: string = process.env.BUSINESS_TIMEZONE || 'Asia/Jakarta';
export const BUSINESS_NAME: string = process.env.BUSINESS_NAME || 'JB Laundry';
// Alamat publik aplikasi web; nota digital dibuka di `${PUBLIC_WEB_URL}/nota/:orderId`.
export const PUBLIC_WEB_URL: string = (
  process.env.PUBLIC_WEB_URL || resolveDefaultPublicWebUrl(CLIENT_ORIGINS)
).replace(/\/+$/, '');

if (NODE_ENV === 'production' && !isPublicHttpsOrigin(PUBLIC_WEB_URL)) {
  console.warn(
    `[WARN] [Config] PUBLIC_WEB_URL=${PUBLIC_WEB_URL} bukan URL https publik; tautan nota tidak bisa dibuka pelanggan.`
  );
}

export const RATE_LIMIT_LOGIN_WINDOW_MS: number = resolvePositiveInt(
  process.env.RATE_LIMIT_LOGIN_WINDOW_MS,
  15 * 60 * 1000,
  'RATE_LIMIT_LOGIN_WINDOW_MS'
);
export const RATE_LIMIT_LOGIN_MAX: number = resolvePositiveInt(
  process.env.RATE_LIMIT_LOGIN_MAX,
  20,
  'RATE_LIMIT_LOGIN_MAX'
);
export const RATE_LIMIT_CHAT_WINDOW_MS: number = resolvePositiveInt(
  process.env.RATE_LIMIT_CHAT_WINDOW_MS,
  60 * 1000,
  'RATE_LIMIT_CHAT_WINDOW_MS'
);
export const RATE_LIMIT_CHAT_MAX: number = resolvePositiveInt(
  process.env.RATE_LIMIT_CHAT_MAX,
  30,
  'RATE_LIMIT_CHAT_MAX'
);
export const RATE_LIMIT_API_WINDOW_MS: number = resolvePositiveInt(
  process.env.RATE_LIMIT_API_WINDOW_MS,
  60 * 1000,
  'RATE_LIMIT_API_WINDOW_MS'
);
export const RATE_LIMIT_API_MAX: number = resolvePositiveInt(
  process.env.RATE_LIMIT_API_MAX,
  200,
  'RATE_LIMIT_API_MAX'
);

export const JWT_SECRET: string | null = resolveJwtSecret(process.env.JWT_SECRET);
export const AUTH_COOKIE: AuthCookieConfig = resolveAuthCookieConfig(
  {
    name: process.env.AUTH_COOKIE_NAME,
    sameSite: process.env.AUTH_COOKIE_SAMESITE,
    secure: process.env.AUTH_COOKIE_SECURE,
    domain: process.env.AUTH_COOKIE_DOMAIN,
  },
  NODE_ENV
);
