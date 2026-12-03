import { BUSINESS_TIMEZONE } from '../config/env';

export const ORDER_CODE_PREFIX = 'JBL';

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

/** Menghasilkan kode berikutnya dari kode terakhir hari yang sama, contoh JBL-20261127-007 -> JBL-20261127-008. */
export const nextOrderCode = (prefix: string, lastCode: string | null): string => {
  const lastSeq = lastCode ? parseInt(lastCode.slice(prefix.length), 10) : 0;
  const nextSeq = (Number.isNaN(lastSeq) ? 0 : lastSeq) + 1;
  return `${prefix}${String(nextSeq).padStart(3, '0')}`;
};
