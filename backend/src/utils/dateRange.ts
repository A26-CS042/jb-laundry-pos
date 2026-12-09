/**
 * Tanggal bisnis (YYYY-MM-DD) selalu dibaca di zona waktu outlet, bukan UTC:
 * transaksi jam 00:30 WIB harus masuk rekap hari itu, bukan hari sebelumnya.
 */

import { BUSINESS_TIMEZONE } from '../config/env';
import AppError from './appError';

export type Granularity = 'day' | 'week' | 'month';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export const MAX_RANGE_DAYS = 366;

const parts = (dateStr: string): [number, number, number] => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return [y, m, d];
};

const fromUtcDate = (date: Date): string => date.toISOString().slice(0, 10);

export const isValidDateString = (value: string): boolean => {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = parts(value);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
};

export const toBusinessDateString = (instant: Date, timeZone: string = BUSINESS_TIMEZONE): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);

export const addDays = (dateStr: string, days: number): string => {
  const [y, m, d] = parts(dateStr);
  return fromUtcDate(new Date(Date.UTC(y, m - 1, d) + days * DAY_MS));
};

export const diffDays = (from: string, to: string): number => {
  const [fy, fm, fd] = parts(from);
  const [ty, tm, td] = parts(to);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / DAY_MS);
};

const offsetMinutes = (instant: Date, timeZone: string): number => {
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const get = (type: string): number => Number(p.find((x) => x.type === type)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((asUtc - instant.getTime()) / 60_000);
};

/** Instan UTC untuk pukul 00:00 tanggal bisnis, contoh 2026-11-27 WIB -> 2026-11-26T17:00:00Z. */
export const startOfBusinessDay = (dateStr: string, timeZone: string = BUSINESS_TIMEZONE): Date => {
  const [y, m, d] = parts(dateStr);
  const guess = Date.UTC(y, m - 1, d);
  return new Date(guess - offsetMinutes(new Date(guess), timeZone) * 60_000);
};

export interface DateRange {
  from: string;
  to: string;
}

/** Batas query [start, end) dalam UTC untuk rentang tanggal bisnis inklusif. */
export const toUtcBounds = (range: DateRange, timeZone: string = BUSINESS_TIMEZONE): { start: Date; end: Date } => ({
  start: startOfBusinessDay(range.from, timeZone),
  end: startOfBusinessDay(addDays(range.to, 1), timeZone),
});

/**
 * Melengkapi from/to yang kosong (default: `defaultDays` hari terakhir sampai hari ini)
 * dan menolak rentang terbalik atau terlalu panjang.
 */
export const resolveRange = (
  query: Partial<DateRange>,
  defaultDays: number,
  now: Date = new Date(),
  timeZone: string = BUSINESS_TIMEZONE
): DateRange => {
  const to = query.to ?? toBusinessDateString(now, timeZone);
  const from = query.from ?? addDays(to, -(defaultDays - 1));

  if (diffDays(from, to) < 0) {
    throw new AppError(400, 'Rentang tanggal tidak valid.', [
      { field: 'to', message: 'Tanggal akhir (to) tidak boleh sebelum tanggal awal (from).' },
    ]);
  }
  if (diffDays(from, to) + 1 > MAX_RANGE_DAYS) {
    throw new AppError(400, 'Rentang tanggal terlalu panjang.', [
      { field: 'from', message: `Rentang maksimal ${MAX_RANGE_DAYS} hari.` },
    ]);
  }
  return { from, to };
};

/** Awal periode: hari itu sendiri, Senin pada minggu itu, atau tanggal 1 bulan itu. */
export const bucketStart = (dateStr: string, granularity: Granularity): string => {
  if (granularity === 'day') return dateStr;
  const [y, m, d] = parts(dateStr);
  if (granularity === 'month') return fromUtcDate(new Date(Date.UTC(y, m - 1, 1)));
  const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDays(dateStr, -((dayOfWeek + 6) % 7));
};

export const listBuckets = (range: DateRange, granularity: Granularity): string[] => {
  const buckets: string[] = [];
  let current = bucketStart(range.from, granularity);
  while (diffDays(current, range.to) >= 0) {
    buckets.push(current);
    if (granularity === 'day') current = addDays(current, 1);
    else if (granularity === 'week') current = addDays(current, 7);
    else {
      const [y, m] = parts(current);
      current = fromUtcDate(new Date(Date.UTC(y, m, 1)));
    }
  }
  return buckets;
};
