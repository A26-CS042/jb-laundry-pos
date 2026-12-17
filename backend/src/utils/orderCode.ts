import crypto from 'node:crypto';
import { BUSINESS_TIMEZONE } from '../config/env';

export const ORDER_CODE_PREFIX = 'JBL';
export const TRACKING_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const TRACKING_CODE_RANDOM_LENGTH = 5;

/**
 * Menghasilkan kode lacak 8 karakter (JBL + 5 karakter acak bebas ambigu) secara kriptografis.
 * Panjang alfabet 32 membagi habis 256 (256 % 32 === 0), sehingga `byte & 31` bebas modulo bias.
 */
export const generateTrackingCode = (): string => {
  const bytes = crypto.randomBytes(TRACKING_CODE_RANDOM_LENGTH);
  let suffix = '';
  for (let i = 0; i < TRACKING_CODE_RANDOM_LENGTH; i += 1) {
    suffix += TRACKING_CODE_ALPHABET[bytes[i] & 31];
  }
  return `${ORDER_CODE_PREFIX}${suffix}`;
};

/** Tanggal lokal outlet dalam format YYYYMMDD (bukan UTC, agar order jam 00:30 WIB tidak tercatat kemarin). */
export const businessDateKey = (date: Date, timeZone: string = BUSINESS_TIMEZONE): string => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
  return parts.replace(/-/g, '');
};

export const orderCodePrefix = (date: Date, timeZone?: string): string =>
  `${ORDER_CODE_PREFIX}-${businessDateKey(date, timeZone)}-`;

/**
 * Menghasilkan batas atas eksklusif sargable untuk query range B-Tree (`prefix <= code < upperBound`),
 * mengganti tanda hubung akhir `'-'` (ASCII 45) menjadi `'.'` (ASCII 46).
 */
export const orderCodeUpperBound = (prefix: string): string => {
  const lastCode = prefix.charCodeAt(prefix.length - 1);
  return `${prefix.slice(0, -1)}${String.fromCharCode(lastCode + 1)}`;
};

/** Menghasilkan kode berikutnya dari kode terakhir hari yang sama, contoh JBL-20261127-007 -> JBL-20261127-008. */
export const nextOrderCode = (prefix: string, lastCode: string | null): string => {
  const lastSeq = lastCode ? parseInt(lastCode.slice(prefix.length), 10) : 0;
  const nextSeq = (Number.isNaN(lastSeq) ? 0 : lastSeq) + 1;
  return `${prefix}${String(nextSeq).padStart(3, '0')}`;
};

// Pelanggan bisa mengetik "#JBL-20261127-001", huruf kecil, spasi ganda, atau spasi di sekitar tanda hubung.
// Kode tetap wajib utuh sehingga potongan kode atau wildcard tidak pernah dicocokkan ke pesanan.
const ORDER_CODE_SEP_RE = '(?:\\s*-\\s*|\\s+)';
const ORDER_CODE_INPUT_RE = new RegExp(
  `^#?\\s*${ORDER_CODE_PREFIX}${ORDER_CODE_SEP_RE}(\\d{8})${ORDER_CODE_SEP_RE}(\\d{3,6})$`,
  'i'
);

/** Menormalkan kode nota ketikan pelanggan ke bentuk baku, contoh "#jbl-20261127-001" -> "JBL-20261127-001". */
export const normalizeOrderCode = (input: string): string | null => {
  const match = ORDER_CODE_INPUT_RE.exec(input.trim());
  return match ? `${ORDER_CODE_PREFIX}-${match[1]}-${match[2]}` : null;
};

const ORDER_CODE_INLINE_SEP_RE = '(?:[ \\t]*-[ \\t]*|[ \\t]+)';
const ORDER_CODE_EMBEDDED_RE = new RegExp(
  `(?<![A-Za-z0-9_#])#?[ \\t]*${ORDER_CODE_PREFIX}${ORDER_CODE_INLINE_SEP_RE}(\\d{8})${ORDER_CODE_INLINE_SEP_RE}(\\d{3,6})(?![A-Za-z0-9_%])`,
  'i'
);

/** Mengekstrak kode nota utuh pertama dari teks bebas (untuk keperluan pencatatan internal kasir). */
export const extractOrderCodeFromText = (text: string): string | null => {
  const match = ORDER_CODE_EMBEDDED_RE.exec(text);
  return match ? `${ORDER_CODE_PREFIX}-${match[1]}-${match[2]}` : null;
};

const TRACKING_CODE_INPUT_RE = new RegExp(
  `^#?\\s*${ORDER_CODE_PREFIX}(?:[\\s-])?([${TRACKING_CODE_ALPHABET}]{${TRACKING_CODE_RANDOM_LENGTH}})$`,
  'i'
);

/** Menormalkan kode lacak 8 karakter ketikan pelanggan (mis. "#jbl7k9m2" / "jbl-7k9m2") -> "JBL7K9M2". */
export const normalizeTrackingCode = (input: string): string | null => {
  const match = TRACKING_CODE_INPUT_RE.exec(input.trim());
  return match ? `${ORDER_CODE_PREFIX}${match[1].toUpperCase()}` : null;
};

const TRACKING_CODE_EMBEDDED_RE = new RegExp(
  `(?<![A-Za-z0-9_#])#?${ORDER_CODE_PREFIX}([${TRACKING_CODE_ALPHABET}]{${TRACKING_CODE_RANDOM_LENGTH}})(?![A-Za-z0-9_%-])`,
  'i'
);

/** Mengekstrak kode lacak 8 karakter utuh pertama dari teks bebas (tidak mencocokkan order_code sekuensial). */
export const extractTrackingCodeFromText = (text: string): string | null => {
  const match = TRACKING_CODE_EMBEDDED_RE.exec(text);
  return match ? `${ORDER_CODE_PREFIX}${match[1].toUpperCase()}` : null;
};
