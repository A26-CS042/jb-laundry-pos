/**
 * Kalkulasi tagihan pesanan sesuai rumus model 3-dimensi DS (Project Hub):
 * - BIASA        : round(weight_kg x tarif_laundry) + biaya flat layanan tambahan
 *                  (KHUSUS + varian setrika: round(weight_kg x tarif_setrika))
 * - SATUAN       : total = satuan_price (input manual kasir)
 * - BIASA_SATUAN : biaya kiloan BIASA + satuan_price
 *
 * Fungsi di file ini murni (tanpa akses DB) agar mudah diuji; tarif dan aturan
 * pembulatan dimuat dari DB oleh tariff.service.
 */

import { AdditionalService, ClothingType, LaundryType, PricingUnit } from '@prisma/client';
import AppError from '../utils/appError';

export type RoundingMode = 'NEAREST' | 'FLOOR';

export interface RoundingRule {
  mode: RoundingMode;
  unit: number;
}

export interface TariffEntry {
  pricing_unit: PricingUnit;
  price: number;
  default_duration_hours?: number | null;
}

export interface TariffTable {
  laundry: Partial<Record<LaundryType, TariffEntry>>;
  additional: Partial<Record<AdditionalService, TariffEntry>>;
}

export interface PriceInput {
  clothing_type: ClothingType;
  laundry_type: LaundryType;
  additional_service: AdditionalService;
  weight_kg: number;
  satuan_price: number;
}

export interface PriceBreakdown {
  price_per_kg: number;
  kiloan_subtotal: number;
  additional_fee: number;
  satuan_price: number;
  total_price: number;
}

export const IRONING_SERVICES: ReadonlySet<AdditionalService> = new Set<AdditionalService>([
  'SETRIKA',
  'SETRIKA_EXPRESS',
  'SETRIKA_KILAT',
]);

type SlaSource = { default_duration_hours?: number | null } | undefined;

/**
 * Mode "Cuci Saja / Cuci Kering" (REGULER + LAINNYA) mengambil tarif & SLA dari layanan tambahan
 * PER_KG (`LAINNYA`), sesuai pemetaan Frontend (`WASH_ONLY`) dan AI Service tanpa mengubah enum DS.
 */
export const isWashOnlyReguler = (laundryType: LaundryType, additionalService: AdditionalService): boolean =>
  laundryType === 'REGULER' && additionalService === 'LAINNYA';

/**
 * SLA standar (jam) sebuah pesanan. KHUSUS (setrika saja) mengikuti varian setrika yang dipilih,
 * REGULER + LAINNYA (Cuci Saja / Cuci Kering) mengikuti SLA LAINNYA jika tersedia,
 * dan jenis laundry lain mengikuti SLA jenis laundry-nya.
 */
export const resolveSlaHours = (
  laundryType: LaundryType,
  laundry: SlaSource,
  additional: SlaSource,
  additionalService?: AdditionalService
): number | null => {
  let hours: number | null | undefined;
  if (laundryType === 'KHUSUS') {
    hours = additional?.default_duration_hours;
  } else if (additionalService && isWashOnlyReguler(laundryType, additionalService) && additional?.default_duration_hours) {
    hours = additional.default_duration_hours;
  } else {
    hours = laundry?.default_duration_hours;
  }
  return hours && hours > 0 ? hours : null;
};

/**
 * Hitung dalam satuan seperseratus kg agar 2,35 kg x Rp7.000 tidak terkena
 * galat floating point sebelum dibulatkan.
 */
export const roundKiloanPrice = (weightKg: number, pricePerKg: number, rule: RoundingRule): number => {
  const raw = Math.round(weightKg * 100) * pricePerKg;
  const unit = rule.unit * 100;
  const steps = rule.mode === 'FLOOR' ? Math.floor(raw / unit) : Math.floor((raw + unit / 2) / unit);
  return steps * rule.unit;
};

const requireTariff = (entry: TariffEntry | undefined, field: string, code: string): TariffEntry => {
  if (!entry) {
    throw new AppError(422, `Tarif untuk ${field} '${code}' belum tersedia atau tidak aktif.`, [
      { field, message: `Tarif '${code}' tidak ditemukan di katalog layanan aktif.` },
    ]);
  }
  return entry;
};

export const calculateOrderPrice = (input: PriceInput, tariffs: TariffTable, rule: RoundingRule): PriceBreakdown => {
  if (input.clothing_type === 'SATUAN') {
    // Pastikan layanan kiloan/tambahan yang dipilih tetap aktif meski order bertipe SATUAN.
    requireTariff(tariffs.laundry[input.laundry_type], 'laundry_type', input.laundry_type);
    requireTariff(tariffs.additional[input.additional_service], 'additional_service', input.additional_service);

    return {
      price_per_kg: 0,
      kiloan_subtotal: 0,
      additional_fee: 0,
      satuan_price: input.satuan_price,
      total_price: input.satuan_price,
    };
  }

  const additional = requireTariff(
    tariffs.additional[input.additional_service],
    'additional_service',
    input.additional_service
  );

  let pricePerKg: number;
  let additionalFee: number;

  if (input.laundry_type === 'KHUSUS') {
    if (!IRONING_SERVICES.has(input.additional_service)) {
      throw new AppError(422, 'Layanan KHUSUS hanya untuk jasa setrika saja.', [
        { field: 'additional_service', message: 'Pilih SETRIKA, SETRIKA_EXPRESS, atau SETRIKA_KILAT untuk laundry_type KHUSUS.' },
      ]);
    }
    requireTariff(tariffs.laundry.KHUSUS, 'laundry_type', 'KHUSUS');
    pricePerKg = additional.price;
    additionalFee = 0;
  } else {
    const laundryEntry = requireTariff(tariffs.laundry[input.laundry_type], 'laundry_type', input.laundry_type);
    if (
      isWashOnlyReguler(input.laundry_type, input.additional_service) &&
      additional.pricing_unit === 'PER_KG' &&
      additional.price > 0
    ) {
      pricePerKg = additional.price;
      additionalFee = 0;
    } else {
      pricePerKg = laundryEntry.price;
      // Varian setrika (PER_KG) di luar KHUSUS/LAINNYA hanya label; biaya tambahan dihitung dari layanan PER_ORDER.
      additionalFee = additional.pricing_unit === 'PER_ORDER' ? additional.price : 0;
    }
  }

  const kiloanSubtotal = roundKiloanPrice(input.weight_kg, pricePerKg, rule);
  if (kiloanSubtotal <= 0) {
    throw new AppError(422, 'Biaya kiloan bernilai Rp0 setelah pembulatan. Periksa berat cucian dan tarif layanan.', [
      { field: 'weight_kg', message: 'Berat cucian terlalu kecil untuk dihitung sebagai layanan kiloan.' },
    ]);
  }

  const satuanPrice = input.clothing_type === 'BIASA_SATUAN' ? input.satuan_price : 0;

  return {
    price_per_kg: pricePerKg,
    kiloan_subtotal: kiloanSubtotal,
    additional_fee: additionalFee,
    satuan_price: satuanPrice,
    total_price: kiloanSubtotal + additionalFee + satuanPrice,
  };
};
