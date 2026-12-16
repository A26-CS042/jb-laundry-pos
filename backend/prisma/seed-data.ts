/**
 * Data awal tarif & pengaturan bisnis. Dipakai bersama oleh `prisma/seed.ts`
 * dan pengujian integrasi agar keduanya memakai tarif yang sama.
 * Sumber tarif: Project Hub (model 3-dimensi DS, 26 Nov 2026).
 */

import { PricingUnit, TariffDimension } from '@prisma/client';

export const tariffs: Array<{
  dimension: TariffDimension;
  code: string;
  name: string;
  pricing_unit: PricingUnit;
  price: number;
  default_duration_hours: number | null;
}> = [
  { dimension: 'LAUNDRY_TYPE', code: 'REGULER', name: 'Cuci Komplit Reguler', pricing_unit: 'PER_KG', price: 7000, default_duration_hours: 72 },
  { dimension: 'LAUNDRY_TYPE', code: 'EXPRESS', name: 'Cuci Komplit Express', pricing_unit: 'PER_KG', price: 10000, default_duration_hours: 24 },
  { dimension: 'LAUNDRY_TYPE', code: 'KILAT', name: 'Cuci Komplit Kilat', pricing_unit: 'PER_KG', price: 12000, default_duration_hours: 12 },
  // KHUSUS = jasa setrika saja; tarif & durasi diambil dari varian setrika.
  { dimension: 'LAUNDRY_TYPE', code: 'KHUSUS', name: 'Khusus Setrika (Tanpa Cuci)', pricing_unit: 'PER_KG', price: 0, default_duration_hours: null },

  { dimension: 'ADDITIONAL_SERVICE', code: 'TIDAK_ADA', name: 'Tanpa Layanan Tambahan', pricing_unit: 'PER_ORDER', price: 0, default_duration_hours: null },
  // Rp6.000/kg masih menunggu konfirmasi final pemilik (Jun/Ags tercatat Rp5.000/kg).
  { dimension: 'ADDITIONAL_SERVICE', code: 'SETRIKA', name: 'Setrika', pricing_unit: 'PER_KG', price: 6000, default_duration_hours: null },
  { dimension: 'ADDITIONAL_SERVICE', code: 'SETRIKA_EXPRESS', name: 'Setrika Express', pricing_unit: 'PER_KG', price: 8000, default_duration_hours: null },
  { dimension: 'ADDITIONAL_SERVICE', code: 'SETRIKA_KILAT', name: 'Setrika Kilat', pricing_unit: 'PER_KG', price: 10000, default_duration_hours: null },
  { dimension: 'ADDITIONAL_SERVICE', code: 'TREATMENT', name: 'Treatment Noda / Khusus', pricing_unit: 'PER_ORDER', price: 10000, default_duration_hours: null },
  // Cuci Kering / Cuci Saja (tanpa setrika): dipetakan lewat REGULER + LAINNYA sesuai standar DS & AI RAG.
  { dimension: 'ADDITIONAL_SERVICE', code: 'LAINNYA', name: 'Cuci Kering / Cuci Saja (Tanpa Setrika)', pricing_unit: 'PER_KG', price: 5000, default_duration_hours: 48 },
];

export const settings: Array<{ key: string; value: string; description: string }> = [
  {
    key: 'price_rounding_mode',
    value: 'NEAREST',
    description: 'Mode pembulatan biaya kiloan: NEAREST (ke ribuan terdekat) atau FLOOR (ke bawah).',
  },
  {
    key: 'price_rounding_unit',
    value: '1000',
    description: 'Kelipatan pembulatan biaya kiloan dalam Rupiah.',
  },
];
