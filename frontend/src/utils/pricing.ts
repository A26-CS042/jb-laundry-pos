import {
  KiloanWashMode,
  PackageTariff,
  PriceCalculationResult,
  RoundingRule,
  SatuanCatalogItem,
  SelectedSatuanItem,
  ServiceTab,
  SpeedPackage,
  TariffCatalog,
} from '../types/pos';

export const DRY_CLEAN_SURCHARGE_PER_ITEM = 14000;

/**
 * Tarif & aturan pembulatan resmi JB Laundry (selaras 100% dengan backend & Project Hub DS/AI):
 * - Cuci Saja / Cuci Kering (washOnly.REGULER -> REGULER + LAINNYA): Rp5.000/kg (48 jam)
 * - Cuci Saja Express/Kilat (washOnly.EXPRESS/KILAT): Express Rp10.000/kg, Kilat Rp12.000/kg
 * - Setrika Saja (ironOnly): Reguler Rp6.000/kg, Express Rp8.000/kg, Kilat Rp10.000/kg
 * - Cuci + Setrika Lengkap (complete): Reguler Rp7.000/kg, Express Rp10.000/kg, Kilat Rp12.000/kg
 * - Treatment Noda / Khusus (PER_ORDER): +Rp10.000 / nota
 * - Pembulatan default: NEAREST (half-up) ke Rp1.000 terdekat
 */
export const DEFAULT_TARIFF_CATALOG: TariffCatalog = {
  washOnly: {
    REGULER: {
      code: 'REGULER',
      label: 'Reguler',
      durationLabel: '2 hari',
      durationHours: 48,
      pricePerKg: 5000,
      isActive: true,
    },
    EXPRESS: {
      code: 'EXPRESS',
      label: 'Express',
      durationLabel: '24 jam',
      durationHours: 24,
      pricePerKg: 10000,
      isActive: true,
    },
    KILAT: {
      code: 'KILAT',
      label: 'Kilat',
      durationLabel: '12 jam',
      durationHours: 12,
      pricePerKg: 12000,
      isActive: true,
    },
  },
  ironOnly: {
    REGULER: {
      code: 'REGULER',
      label: 'Reguler',
      durationLabel: '3 hari',
      durationHours: 72,
      pricePerKg: 6000,
      isActive: true,
    },
    EXPRESS: {
      code: 'EXPRESS',
      label: 'Express',
      durationLabel: '24 jam',
      durationHours: 24,
      pricePerKg: 8000,
      isActive: true,
    },
    KILAT: {
      code: 'KILAT',
      label: 'Kilat',
      durationLabel: '12 jam',
      durationHours: 12,
      pricePerKg: 10000,
      isActive: true,
    },
  },
  complete: {
    REGULER: {
      code: 'REGULER',
      label: 'Reguler',
      durationLabel: '3 hari',
      durationHours: 72,
      pricePerKg: 7000,
      isActive: true,
    },
    EXPRESS: {
      code: 'EXPRESS',
      label: 'Express',
      durationLabel: '24 jam',
      durationHours: 24,
      pricePerKg: 10000,
      isActive: true,
    },
    KILAT: {
      code: 'KILAT',
      label: 'Kilat',
      durationLabel: '12 jam',
      durationHours: 12,
      pricePerKg: 12000,
      isActive: true,
    },
  },
  treatmentFee: 10000,
  treatmentActive: true,
  rounding: {
    mode: 'NEAREST',
    unit: 1000,
  },
  source: 'fallback',
};

/**
 * 10 item satuan resmi sesuai mockup Figma.
 */
export const SATUAN_CATALOG: SatuanCatalogItem[] = [
  { id: 'kemeja', name: 'Kemeja', price: 15000 },
  { id: 'celana', name: 'Celana', price: 15000 },
  { id: 'jas', name: 'Jas', price: 35000 },
  { id: 'gaun', name: 'Gaun / Gamis', price: 30000 },
  { id: 'sprei', name: 'Sprei', price: 20000, mobileFeatured: true },
  { id: 'bed-cover', name: 'Bed Cover', price: 45000, mobileFeatured: true },
  { id: 'selimut', name: 'Selimut', price: 30000, mobileFeatured: true },
  { id: 'gorden', name: 'Gorden', price: 35000, mobileFeatured: true },
  { id: 'tas', name: 'Tas', price: 40000 },
  { id: 'sepatu', name: 'Sepatu', price: 45000 },
];

/**
 * 10 item Dry Clean dengan harga masing-masing ditambah Rp14.000 dari Item Satuan.
 */
export const DRY_CLEAN_CATALOG: SatuanCatalogItem[] = SATUAN_CATALOG.map((item) => ({
  ...item,
  id: `dc-${item.id}`,
  price: item.price + DRY_CLEAN_SURCHARGE_PER_ITEM,
}));

export const QUICK_NOTE_CHIPS: string[] = [
  'Noda membandel',
  'Pisahkan warna putih',
  'Tanpa pewangi',
  'Lipat saja, tanpa gantung',
];

export function getTariffMapForMode(
  catalog: TariffCatalog,
  washMode: KiloanWashMode
): Record<SpeedPackage, PackageTariff> {
  if (washMode === 'WASH_ONLY') return catalog.washOnly;
  if (washMode === 'IRON_ONLY') return catalog.ironOnly;
  return catalog.complete;
}

const SPEED_PACKAGE_LIST: readonly SpeedPackage[] = ['REGULER', 'EXPRESS', 'KILAT'];

/**
 * Mengembalikan daftar paket waktu yang masih aktif untuk mode cuci tertentu.
 * Untuk mode COMPLETE / WASH_ONLY dijamin menyisakan minimal REGULER sebagai pengaman.
 */
export function getActiveSpeedPackages(
  catalog: TariffCatalog,
  washMode: KiloanWashMode
): SpeedPackage[] {
  const modeMap = getTariffMapForMode(catalog, washMode);
  const active = SPEED_PACKAGE_LIST.filter((pkg) => modeMap[pkg].isActive);
  if (active.length === 0 && washMode !== 'IRON_ONLY') {
    return ['REGULER'];
  }
  return active;
}

export function isWashModeAvailable(catalog: TariffCatalog, washMode: KiloanWashMode): boolean {
  return getActiveSpeedPackages(catalog, washMode).length > 0;
}

export function resolveSafeSpeedPackage(
  catalog: TariffCatalog,
  washMode: KiloanWashMode,
  current: SpeedPackage
): SpeedPackage {
  const modeMap = getTariffMapForMode(catalog, washMode);
  if (modeMap[current]?.isActive) {
    return current;
  }
  const active = getActiveSpeedPackages(catalog, washMode);
  return active[0] ?? 'REGULER';
}

export function getWashModeLabel(washMode: KiloanWashMode): string {
  if (washMode === 'WASH_ONLY') return 'Cuci Saja';
  if (washMode === 'IRON_ONLY') return 'Setrika Saja';
  return 'Cuci + Setrika Lengkap';
}

/**
 * Menghitung pembulatan nominal rupiah sesuai aturan (default: ribuan terdekat, half-up: >= Rp500 ke atas).
 */
export function roundPriceToRule(amount: number, rule: RoundingRule): number {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 0;
  }
  const unit = Math.max(1, rule.unit);
  const roundedAmount = Math.round(amount);
  const base = Math.floor(roundedAmount / unit) * unit;

  if (rule.mode === 'FLOOR') {
    return base;
  }

  const remainder = roundedAmount - base;
  return remainder * 2 >= unit ? base + unit : base;
}

/**
 * Menghitung pembulatan biaya kiloan menggunakan aritmetika integer (seperseratus kg),
 * identik dengan pricing.service.ts di backend (half-up: sisa >= setengah unit dibulatkan ke atas).
 */
export function roundKiloanPrice(weightKg: number, pricePerKg: number, rule: RoundingRule): number {
  if (!Number.isFinite(weightKg) || weightKg <= 0 || pricePerKg <= 0) {
    return 0;
  }
  const unit = Math.max(1, rule.unit);
  const rawHundredths = Math.round(weightKg * 100) * pricePerKg;
  const unitHundredths = unit * 100;
  const steps = Math.floor(rawHundredths / unitHundredths);

  if (rule.mode === 'FLOOR') {
    return steps * unit;
  }

  const remainderHundredths = rawHundredths - steps * unitHundredths;
  return remainderHundredths * 2 >= unitHundredths ? (steps + 1) * unit : steps * unit;
}

export interface CalculatePosPriceParams {
  serviceTab: ServiceTab;
  washMode: KiloanWashMode;
  speedPackage: SpeedPackage;
  weightKg: number;
  selectedSatuan: SelectedSatuanItem[];
  selectedDryClean?: SelectedSatuanItem[];
  catalog: TariffCatalog;
  hasTreatment?: boolean;
  customSatuanPrice?: number;
  customDryCleanPrice?: number;
  /** Default true agar pratinjau pembulatan kiloan selalu selaras dengan kalkulasi backend. */
  applyRounding?: boolean;
}

/**
 * Menghitung pratinjau rincian biaya tagihan secara otomatis di sisi klien.
 */
export function calculatePosPrice({
  serviceTab,
  washMode,
  speedPackage,
  weightKg,
  selectedSatuan,
  selectedDryClean = [],
  catalog,
  hasTreatment = false,
  customSatuanPrice = 0,
  customDryCleanPrice = 0,
  applyRounding = true,
}: CalculatePosPriceParams): PriceCalculationResult {
  const activeTariffMap = getTariffMapForMode(catalog, washMode);
  const activeTariff = activeTariffMap[speedPackage];

  const validWeight = serviceTab === 'KILOAN' && Number.isFinite(weightKg) && weightKg > 0 ? weightKg : 0;
  const pricePerKg = serviceTab === 'KILOAN' ? activeTariff.pricePerKg : 0;
  const rawKiloanPrice = validWeight > 0 ? Math.round((Math.round(validWeight * 100) * pricePerKg) / 100) : 0;
  const kiloanSubtotal =
    validWeight > 0
      ? applyRounding
        ? roundKiloanPrice(validWeight, pricePerKg, catalog.rounding)
        : rawKiloanPrice
      : 0;

  const additionalFee =
    serviceTab === 'KILOAN' && washMode === 'COMPLETE' && hasTreatment && catalog.treatmentActive
      ? catalog.treatmentFee
      : 0;

  const presetSatuanSubtotal = selectedSatuan.reduce((sum, entry) => sum + entry.subtotal, 0);
  const manualSatuan = Number.isFinite(customSatuanPrice) && customSatuanPrice > 0 ? Math.round(customSatuanPrice) : 0;
  const satuanSubtotal = presetSatuanSubtotal + manualSatuan;

  const presetDryCleanSubtotal = selectedDryClean.reduce((sum, entry) => sum + entry.subtotal, 0);
  const manualDryClean = Number.isFinite(customDryCleanPrice) && customDryCleanPrice > 0 ? Math.round(customDryCleanPrice) : 0;
  const dryCleanSubtotal = presetDryCleanSubtotal + manualDryClean;

  const combinedSatuanPrice = satuanSubtotal + dryCleanSubtotal;

  const subtotalRaw = rawKiloanPrice + additionalFee + combinedSatuanPrice;
  const totalPrice = kiloanSubtotal + additionalFee + combinedSatuanPrice;
  const roundingDelta = totalPrice - subtotalRaw;

  return {
    pricePerKg,
    rawKiloanPrice,
    kiloanSubtotal,
    additionalFee,
    satuanSubtotal,
    dryCleanSubtotal,
    combinedSatuanPrice,
    subtotalRaw,
    roundingDelta,
    totalPrice,
    durationHours: activeTariff.durationHours,
  };
}

/**
 * Menghasilkan 2 chip nominal cepat di atas total tagihan.
 */
export function getQuickCashDenominations(totalPrice: number): number[] {
  if (totalPrice <= 0) {
    return [50000, 100000];
  }

  const standardBills = [10000, 20000, 50000, 100000, 150000, 200000, 250000, 300000, 400000, 500000, 1000000];
  const higher = standardBills.filter((bill) => bill > totalPrice);

  if (higher.length >= 2) {
    return [higher[0], higher[1]];
  }

  const step50k = Math.ceil((totalPrice + 1) / 50000) * 50000;
  return [step50k, step50k + 50000];
}
