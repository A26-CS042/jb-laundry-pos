import { ManagedServiceItem, UpdateServiceTariffPayload } from '../services/posApi';
import { SpeedPackage, TariffCatalog } from '../types/pos';
import { DEFAULT_TARIFF_CATALOG } from './pricing';

const WASH_ONLY_TARIFFS_STORAGE_KEY = 'jb_laundry_wash_only_tariffs_v1';

export const LOCAL_WASH_ONLY_IDS = {
  REGULER: 'local-wash:REGULER',
  EXPRESS: 'local-wash:EXPRESS',
  KILAT: 'local-wash:KILAT',
} as const;

const CODE_TO_PACKAGE: Partial<Record<string, SpeedPackage>> = {
  WASH_REGULER: 'REGULER',
  WASH_EXPRESS: 'EXPRESS',
  WASH_KILAT: 'KILAT',
};

function createDefaultWashOnlyTariffs(): ManagedServiceItem[] {
  return [
    {
      id: LOCAL_WASH_ONLY_IDS.REGULER,
      dimension: 'LAUNDRY_TYPE',
      code: 'WASH_REGULER',
      name: 'Cuci Reguler',
      pricing_unit: 'PER_KG',
      price: DEFAULT_TARIFF_CATALOG.washOnly.REGULER.pricePerKg,
      default_duration_hours: DEFAULT_TARIFF_CATALOG.washOnly.REGULER.durationHours,
      is_active: true,
    },
    {
      id: LOCAL_WASH_ONLY_IDS.EXPRESS,
      dimension: 'LAUNDRY_TYPE',
      code: 'WASH_EXPRESS',
      name: 'Cuci Reguler Express',
      pricing_unit: 'PER_KG',
      price: DEFAULT_TARIFF_CATALOG.washOnly.EXPRESS.pricePerKg,
      default_duration_hours: DEFAULT_TARIFF_CATALOG.washOnly.EXPRESS.durationHours,
      is_active: true,
    },
    {
      id: LOCAL_WASH_ONLY_IDS.KILAT,
      dimension: 'LAUNDRY_TYPE',
      code: 'WASH_KILAT',
      name: 'Cuci Reguler Kilat',
      pricing_unit: 'PER_KG',
      price: DEFAULT_TARIFF_CATALOG.washOnly.KILAT.pricePerKg,
      default_duration_hours: DEFAULT_TARIFF_CATALOG.washOnly.KILAT.durationHours,
      is_active: true,
    },
  ];
}

export function isLocalWashOnlyServiceId(id: string): boolean {
  return id.startsWith('local-wash:');
}

function normalizeStoredItem(
  stored: Partial<ManagedServiceItem> | undefined,
  fallback: ManagedServiceItem
): ManagedServiceItem {
  if (!stored) return { ...fallback };
  const isBase = fallback.id === LOCAL_WASH_ONLY_IDS.REGULER;
  const price =
    typeof stored.price === 'number' &&
    Number.isInteger(stored.price) &&
    stored.price >= 500 &&
    stored.price <= 500_000
      ? stored.price
      : fallback.price;
  const name =
    typeof stored.name === 'string' && stored.name.trim().length >= 3
      ? stored.name.trim().slice(0, 100)
      : fallback.name;
  const duration =
    stored.default_duration_hours === null
      ? null
      : typeof stored.default_duration_hours === 'number' &&
        Number.isInteger(stored.default_duration_hours) &&
        stored.default_duration_hours >= 1 &&
        stored.default_duration_hours <= 720
      ? stored.default_duration_hours
      : fallback.default_duration_hours;

  return {
    ...fallback,
    name,
    price,
    default_duration_hours: duration,
    is_active: isBase ? true : stored.is_active !== false,
  };
}

export function loadWashOnlyTariffs(): ManagedServiceItem[] {
  const defaults = createDefaultWashOnlyTariffs();
  try {
    if (typeof localStorage === 'undefined') return defaults;
    const raw = localStorage.getItem(WASH_ONLY_TARIFFS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return defaults;
    return defaults.map((def) => {
      const match = parsed.find(
        (entry: Partial<ManagedServiceItem>) =>
          entry && (entry.id === def.id || entry.code === def.code)
      ) as Partial<ManagedServiceItem> | undefined;
      return normalizeStoredItem(match, def);
    });
  } catch {
    return defaults;
  }
}

export function saveWashOnlyTariffs(items: ManagedServiceItem[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(WASH_ONLY_TARIFFS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Abaikan error storage (mis. private mode)
  }
}

export function updateWashOnlyTariff(
  id: string,
  payload: UpdateServiceTariffPayload
): { data: ManagedServiceItem; message: string } {
  const list = loadWashOnlyTariffs();
  const idx = list.findIndex((item) => item.id === id);
  if (idx === -1) {
    throw {
      statusCode: 404,
      status: 'error',
      message: 'Layanan cuci tidak ditemukan.',
      errors: null,
    };
  }

  const current = list[idx];
  if (id === LOCAL_WASH_ONLY_IDS.REGULER && payload.is_active === false) {
    throw {
      statusCode: 422,
      status: 'error',
      message: 'Cuci Reguler adalah layanan utama sehingga tidak dapat dinonaktifkan.',
      errors: [
        {
          field: 'is_active',
          message: 'Cuci Reguler adalah layanan utama sehingga wajib aktif.',
        },
      ],
    };
  }

  if (payload.name !== undefined) {
    const trimmed = payload.name.trim();
    if (trimmed.length < 3 || trimmed.length > 100) {
      throw {
        statusCode: 422,
        status: 'error',
        message: 'Nama layanan harus 3–100 karakter.',
        errors: [{ field: 'name', message: 'Nama layanan harus 3–100 karakter.' }],
      };
    }
  }

  if (payload.price !== undefined) {
    if (!Number.isInteger(payload.price) || payload.price < 500 || payload.price > 500_000) {
      throw {
        statusCode: 422,
        status: 'error',
        message: 'Harga layanan per kg harus antara Rp500 hingga Rp500.000.',
        errors: [
          { field: 'price', message: 'Harga layanan per kg harus antara Rp500 hingga Rp500.000.' },
        ],
      };
    }
  }

  if (payload.default_duration_hours !== undefined && payload.default_duration_hours !== null) {
    if (
      !Number.isInteger(payload.default_duration_hours) ||
      payload.default_duration_hours < 1 ||
      payload.default_duration_hours > 720
    ) {
      throw {
        statusCode: 422,
        status: 'error',
        message: 'Lama pengerjaan harus antara 1 hingga 720 jam.',
        errors: [
          {
            field: 'default_duration_hours',
            message: 'Lama pengerjaan harus antara 1 hingga 720 jam.',
          },
        ],
      };
    }
  }

  const updated: ManagedServiceItem = {
    ...current,
    name: payload.name !== undefined ? payload.name.trim() : current.name,
    price: payload.price !== undefined ? payload.price : current.price,
    default_duration_hours:
      payload.default_duration_hours !== undefined
        ? payload.default_duration_hours
        : current.default_duration_hours,
    is_active:
      id === LOCAL_WASH_ONLY_IDS.REGULER
        ? true
        : payload.is_active !== undefined
        ? payload.is_active
        : current.is_active,
  };

  const nextList = list.map((item, i) => (i === idx ? updated : item));
  saveWashOnlyTariffs(nextList);

  return {
    data: updated,
    message: `Tarif layanan ${updated.name} berhasil diperbarui.`,
  };
}

export function applyWashOnlyOverridesToCatalog(
  catalog: TariffCatalog,
  formatDurationHours: (hours: number) => string
): TariffCatalog {
  const overrides = loadWashOnlyTariffs();
  for (const item of overrides) {
    const pkg = CODE_TO_PACKAGE[item.code];
    if (!pkg) continue;
    const hours =
      typeof item.default_duration_hours === 'number' && item.default_duration_hours > 0
        ? item.default_duration_hours
        : catalog.washOnly[pkg].durationHours;
    catalog.washOnly[pkg] = {
      ...catalog.washOnly[pkg],
      id: item.id,
      pricePerKg: item.price,
      durationHours: hours,
      durationLabel: formatDurationHours(hours),
      isActive: pkg === 'REGULER' ? true : item.is_active,
    };
  }
  return catalog;
}
