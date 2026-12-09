import { BUSINESS_TIMEZONE } from '../config/env';

export const formatRupiah = (value: number): string => `Rp${value.toLocaleString('id-ID')}`;

export const formatWeightKg = (value: number): string =>
  `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(value)} kg`;

export const PAYMENT_METHOD_LABELS: Record<'CASH' | 'QRIS' | 'BCA_TRANSFER', string> = {
  CASH: 'Tunai',
  QRIS: 'QRIS',
  BCA_TRANSFER: 'Transfer BCA',
};

/** Tanggal bisnis YYYY-MM-DD -> "6 Oktober 2026" (atau "Selasa, 6 Okt 2026" dengan withWeekday). */
export const formatBusinessDate = (dateStr: string, withWeekday = false): string => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'UTC',
    ...(withWeekday ? { weekday: 'long', month: 'short' } : { month: 'long' }),
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(Date.UTC(y, m - 1, d)));
};

/** Contoh: "06/10/2026 00.35" (zona waktu outlet), untuk tabel laporan. */
export const formatShortDateTime = (instant: Date, timeZone: string = BUSINESS_TIMEZONE): string =>
  new Intl.DateTimeFormat('id-ID', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
    .format(instant)
    .replace(',', '');

/** Contoh: "Senin, 30 November 2026 pukul 10.00 WIB" (zona waktu outlet). */
export const formatDateTimeId = (date: Date, timeZone: string = BUSINESS_TIMEZONE): string =>
  new Intl.DateTimeFormat('id-ID', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(date);
