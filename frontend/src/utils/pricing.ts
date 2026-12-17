import {
  KiloanWashMode,
  PackageTariff,
  PriceCalculationResult,
  RoundingRule,
  SatuanCatalogItem,
  SatuanItemKind,
  SatuanSizeCode,
  SelectedSatuanItem,
  SerializedReceiptSatuanItem,
  ServiceTab,
  SpeedPackage,
  SpreiType,
  TariffCatalog,
} from '../types/pos';

export const DRY_CLEAN_SURCHARGE_PER_ITEM = 14000;
export const MAX_SATUAN_PRICE = 100_000_000;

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
  { id: 'kemeja', name: 'Kemeja / Koko', price: 15000, kind: 'standard' },
  { id: 'celana', name: 'Celana', price: 15000, kind: 'standard' },
  { id: 'jas', name: 'Jas', price: 35000, kind: 'standard' },
  { id: 'gaun', name: 'Gaun / Gamis', price: 30000, kind: 'standard' },
  { id: 'sprei', name: 'Sprei', price: 20000, kind: 'sprei', mobileFeatured: true },
  { id: 'bed-cover', name: 'Bed Cover', price: 45000, kind: 'sized', mobileFeatured: true },
  { id: 'selimut', name: 'Selimut', price: 30000, kind: 'sized', mobileFeatured: true },
  { id: 'gorden', name: 'Gorden', price: 35000, kind: 'standard', mobileFeatured: true },
  { id: 'tas', name: 'Tas', price: 40000, kind: 'standard' },
  { id: 'sepatu', name: 'Sepatu', price: 45000, kind: 'standard' },
];

export const SATUAN_SIZE_OPTIONS: ReadonlyArray<{ value: SatuanSizeCode; label: string }> = [
  { value: 'K', label: 'K (Kecil)' },
  { value: 'B', label: 'B (Besar)' },
  { value: 'J', label: 'J (Jumbo)' },
];

export const SPREI_TYPE_OPTIONS: ReadonlyArray<{ value: SpreiType; label: string }> = [
  { value: 'BIASA', label: 'Sprei Biasa' },
  { value: 'RAMPLE', label: 'Sprei Rample' },
];

export function formatThousandsId(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '';
  return Math.round(amount).toLocaleString('id-ID');
}

export function parseFlexiblePillowcaseCount(raw?: string | null): number | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function formatSatuanItemDisplayName(params: {
  baseName: string;
  kind?: SatuanItemKind;
  spreiType?: SpreiType;
  pillowcaseCount?: number | null;
  size?: SatuanSizeCode | '';
}): string {
  const { baseName, kind, spreiType, pillowcaseCount, size } = params;
  if (kind === 'sprei') {
    const typeLabel = spreiType === 'RAMPLE' ? 'Sprei Rample' : 'Sprei Biasa';
    if (
      pillowcaseCount !== null &&
      pillowcaseCount !== undefined &&
      Number.isFinite(pillowcaseCount) &&
      pillowcaseCount >= 0
    ) {
      return `${typeLabel} (${pillowcaseCount} Sarung Bantal)`;
    }
    return typeLabel;
  }
  if (kind === 'sized') {
    if (size === 'K' || size === 'B' || size === 'J') {
      return `${baseName} [${size}]`;
    }
    return baseName;
  }
  return baseName;
}

export function serializeSelectedSatuanItems(
  entries: SelectedSatuanItem[]
): SerializedReceiptSatuanItem[] {
  return entries
    .filter((entry) => entry.quantity > 0 && entry.item.price > 0)
    .map((entry) => {
      const unitPrice = Math.round(entry.item.price);
      const quantity = Math.min(500, Math.max(1, Math.round(entry.quantity)));
      const subtotal = entry.subtotal > 0 ? Math.round(entry.subtotal) : quantity * unitPrice;
      const serialized: SerializedReceiptSatuanItem = {
        id: entry.item.id.trim().slice(0, 60),
        name: entry.item.name.trim().slice(0, 120),
        quantity,
        unit_price: unitPrice,
        subtotal,
      };
      if (entry.size === 'K' || entry.size === 'B' || entry.size === 'J') {
        serialized.size = entry.size;
      }
      if (entry.spreiType === 'BIASA' || entry.spreiType === 'RAMPLE') {
        serialized.sprei_type = entry.spreiType;
      }
      if (
        entry.pillowcaseCount !== null &&
        entry.pillowcaseCount !== undefined &&
        Number.isFinite(entry.pillowcaseCount) &&
        entry.pillowcaseCount >= 0
      ) {
        serialized.pillowcase_count = Math.round(entry.pillowcaseCount);
      }
      return serialized;
    });
}

export function deserializeReceiptSatuanItems(raw: unknown): SelectedSatuanItem[] {
  if (!Array.isArray(raw)) return [];
  const items: SelectedSatuanItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const record = entry as Record<string, unknown>;
    const id = typeof record.id === 'string' ? record.id.trim() : '';
    const name = typeof record.name === 'string' ? record.name.trim() : '';
    const quantity = typeof record.quantity === 'number' ? Math.round(record.quantity) : 0;
    const unitPrice = typeof record.unit_price === 'number' ? Math.round(record.unit_price) : 0;
    const subtotal =
      typeof record.subtotal === 'number' && record.subtotal > 0
        ? Math.round(record.subtotal)
        : quantity * unitPrice;
    if (!id || !name || quantity <= 0 || unitPrice <= 0) continue;

    const size =
      record.size === 'K' || record.size === 'B' || record.size === 'J' ? record.size : undefined;
    const spreiType =
      record.sprei_type === 'BIASA' || record.sprei_type === 'RAMPLE'
        ? record.sprei_type
        : undefined;
    const pillowcaseCount =
      typeof record.pillowcase_count === 'number' &&
      Number.isFinite(record.pillowcase_count) &&
      record.pillowcase_count >= 0
        ? Math.round(record.pillowcase_count)
        : undefined;

    items.push({
      item: { id, name, price: unitPrice },
      quantity,
      subtotal,
      ...(size ? { size } : {}),
      ...(spreiType ? { spreiType } : {}),
      ...(pillowcaseCount !== undefined ? { pillowcaseCount } : {}),
    });
  }
  return items;
}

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
