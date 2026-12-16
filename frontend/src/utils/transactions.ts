export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;
export const MAX_LEDGER_RANGE_DAYS = 366;

const WIB_TIMEZONE = 'Asia/Jakarta';
const DAY_MS = 86_400_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const ID_SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agt',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

export function isValidIdempotencyKey(value?: string | null): value is string {
  return typeof value === 'string' && IDEMPOTENCY_KEY_PATTERN.test(value.trim());
}

/**
 * Menghasilkan Idempotency-Key unik yang selalu lolos pola ^[A-Za-z0-9_-]{8,100}$.
 */
export function generatePaymentIdempotencyKey(prefix = 'pay'): string {
  const cleanPrefix = prefix.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 16) || 'pay';

  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return `${cleanPrefix}_${globalThis.crypto.randomUUID()}`.slice(0, 100);
  }

  const timePart = Date.now().toString(36);
  const randPart = `${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`;
  const candidate = `${cleanPrefix}_${timePart}_${randPart}`.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 100);
  return candidate.length >= 8 ? candidate : `${candidate}00000000`.slice(0, 8);
}

/**
 * Mengambil tanggal bisnis (YYYY-MM-DD) menurut zona waktu outlet Asia/Jakarta (WIB).
 */
export function getWibTodayIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: WIB_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function parseIsoDateParts(isoDate: string): [number, number, number] {
  if (!DATE_RE.test(isoDate)) {
    const today = getWibTodayIso();
    const [y, m, d] = today.split('-').map(Number);
    return [y, m, d];
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  return [y, m, d];
}

/**
 * Menggeser tanggal YYYY-MM-DD sebanyak deltaDays dengan aritmetika kalender UTC murni.
 */
export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = parseIsoDateParts(isoDate);
  const shifted = new Date(Date.UTC(y, m - 1, d) + deltaDays * DAY_MS);
  return shifted.toISOString().slice(0, 10);
}

/**
 * Menghitung jumlah hari inklusif antara dua tanggal YYYY-MM-DD (UTC murni).
 */
export function countIsoDaysInclusive(fromIso: string, toIso: string): number {
  if (!DATE_RE.test(fromIso) || !DATE_RE.test(toIso)) return 1;
  const [fy, fm, fd] = parseIsoDateParts(fromIso);
  const [ty, tm, td] = parseIsoDateParts(toIso);
  const diff = Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / DAY_MS);
  return diff < 0 ? 1 : diff + 1;
}

/**
 * Memformat tanggal singkat Indonesia dari ISO YYYY-MM-DD (mis. "14 Des 2026").
 */
export function formatIsoDateShortId(isoDate: string): string {
  if (!DATE_RE.test(isoDate)) return isoDate;
  const [y, m, d] = parseIsoDateParts(isoDate);
  return `${d} ${ID_SHORT_MONTHS[m - 1] ?? ''} ${y}`.trim();
}

/**
 * Memformat timestamp pembayaran ISO ke tanggal & jam WIB (mis. "14 Des 2026 · 19.45 WIB").
 */
export function formatPaidAtWib(isoTimestamp: string): {
  dateLabel: string;
  timeLabel: string;
  fullLabel: string;
} {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return {
      dateLabel: '-',
      timeLabel: '-',
      fullLabel: '-',
    };
  }

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: WIB_TIMEZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(date);

  const getNum = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  const getStr = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? '00';

  const day = getNum('day');
  const monthIdx = Math.max(0, getNum('month') - 1);
  const year = getNum('year');
  const hour = getStr('hour').padStart(2, '0');
  const minute = getStr('minute').padStart(2, '0');

  const dateLabel = `${day} ${ID_SHORT_MONTHS[monthIdx] ?? ''} ${year}`.trim();
  const timeLabel = `${hour}.${minute} WIB`;

  return {
    dateLabel,
    timeLabel,
    fullLabel: `${dateLabel} · ${timeLabel}`,
  };
}
