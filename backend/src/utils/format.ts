import { BUSINESS_TIMEZONE } from '../config/env';

export const formatRupiah = (value: number): string => `Rp${value.toLocaleString('id-ID')}`;

export const formatWeightKg = (value: number): string =>
  `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(value)} kg`;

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
