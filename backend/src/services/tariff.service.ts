/**
 * Memuat tarif layanan (tabel services) dan aturan pembulatan (tabel settings).
 * Sengaja tanpa nilai default di kode: tarif dan pembulatan wajib dikelola di DB.
 */

import { AdditionalService, LaundryType, Prisma, PrismaClient, Service } from '@prisma/client';
import prisma from '../config/prisma';
import AppError from '../utils/appError';
import { RoundingMode, RoundingRule, TariffTable } from './pricing.service';

type DbClient = Pick<PrismaClient, 'service' | 'setting'>;

export const ROUNDING_MODE_KEY = 'price_rounding_mode';
export const ROUNDING_UNIT_KEY = 'price_rounding_unit';

export const ROUNDING_MODES: ReadonlyArray<RoundingMode> = ['NEAREST', 'FLOOR'];
export const ALLOWED_ROUNDING_UNITS: ReadonlyArray<number> = [1, 100, 500, 1000];

export const NON_DEACTIVATABLE_TARIFF_KEYS: ReadonlySet<string> = new Set([
  'LAUNDRY_TYPE:REGULER',
  'LAUNDRY_TYPE:KHUSUS',
  'ADDITIONAL_SERVICE:TIDAK_ADA',
  'ADDITIONAL_SERVICE:LAINNYA',
]);

export const ZERO_PRICE_LOCKED_TARIFF_KEYS: ReadonlySet<string> = new Set([
  'LAUNDRY_TYPE:KHUSUS',
  'ADDITIONAL_SERVICE:TIDAK_ADA',
  'ADDITIONAL_SERVICE:LAINNYA',
]);

export interface UpdateServiceInput {
  name?: string;
  price?: number;
  default_duration_hours?: number | null;
  is_active?: boolean;
}

export interface UpdateRoundingSettingsInput {
  price_rounding_mode?: RoundingMode;
  price_rounding_unit?: number;
}

export const listServices = (
  options: { includeInactive?: boolean } = {},
  db: DbClient = prisma
): Promise<Service[]> =>
  db.service.findMany({
    where: options.includeInactive ? undefined : { is_active: true },
    orderBy: [{ dimension: 'asc' }, { price: 'asc' }],
  });

export const getActiveServices = (db: DbClient = prisma): Promise<Service[]> =>
  listServices({ includeInactive: false }, db);

export const validateServiceUpdate = (
  service: Pick<Service, 'dimension' | 'code' | 'pricing_unit'>,
  payload: UpdateServiceInput
): void => {
  const tariffKey = `${service.dimension}:${service.code}`;

  if (payload.is_active === false && NON_DEACTIVATABLE_TARIFF_KEYS.has(tariffKey)) {
    const message = `Layanan dasar ${service.code} tidak boleh dinonaktifkan karena dibutuhkan sebagai jalur dasar POS.`;
    throw new AppError(422, message, [{ field: 'is_active', message }]);
  }

  if (payload.price !== undefined) {
    if (!Number.isInteger(payload.price)) {
      const message = 'Harga layanan harus berupa bilangan bulat Rupiah.';
      throw new AppError(422, message, [{ field: 'price', message }]);
    }

    if (ZERO_PRICE_LOCKED_TARIFF_KEYS.has(tariffKey)) {
      if (payload.price !== 0) {
        const message = `Harga layanan ${service.code} harus tetap Rp 0.`;
        throw new AppError(422, message, [{ field: 'price', message }]);
      }
    } else if (service.pricing_unit === 'PER_KG') {
      if (payload.price < 500 || payload.price > 500_000) {
        const message = 'Harga layanan PER_KG berbayar harus antara Rp 500 hingga Rp 500.000.';
        throw new AppError(422, message, [{ field: 'price', message }]);
      }
    } else if (service.pricing_unit === 'PER_ORDER') {
      if (payload.price < 0 || payload.price > 1_000_000) {
        const message = 'Harga layanan PER_ORDER berbayar harus antara Rp 0 hingga Rp 1.000.000.';
        throw new AppError(422, message, [{ field: 'price', message }]);
      }
    }
  }

  if (payload.default_duration_hours !== undefined && payload.default_duration_hours !== null) {
    if (
      !Number.isInteger(payload.default_duration_hours) ||
      payload.default_duration_hours < 1 ||
      payload.default_duration_hours > 720
    ) {
      const message = 'Durasi SLA layanan harus antara 1 hingga 720 jam atau null.';
      throw new AppError(422, message, [{ field: 'default_duration_hours', message }]);
    }
  }
};

export const updateServiceById = async (
  id: string,
  payload: UpdateServiceInput,
  db: DbClient = prisma
): Promise<Service> => {
  const existing = await db.service.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError(404, 'Layanan tidak ditemukan.');
  }

  validateServiceUpdate(existing, payload);

  const data: Prisma.ServiceUpdateInput = {};
  if (payload.name !== undefined) data.name = payload.name;
  if (payload.price !== undefined) data.price = payload.price;
  if (payload.default_duration_hours !== undefined) {
    data.default_duration_hours = payload.default_duration_hours;
  }
  if (payload.is_active !== undefined) data.is_active = payload.is_active;

  if (Object.keys(data).length === 0) {
    throw new AppError(400, 'Minimal satu bidang harus dikirimkan untuk memperbarui layanan.');
  }

  return db.service.update({
    where: { id },
    data,
  });
};

export const formatRoundingSettings = (rule: RoundingRule) => ({
  price_rounding_mode: rule.mode,
  price_rounding_unit: rule.unit,
});

export const getRoundingSettings = async (db: DbClient = prisma) =>
  formatRoundingSettings(await getRoundingRule(db));

export const updateRoundingSettings = async (
  payload: UpdateRoundingSettingsInput,
  db: PrismaClient = prisma
) => {
  if (payload.price_rounding_mode !== undefined && !ROUNDING_MODES.includes(payload.price_rounding_mode)) {
    const message = "Mode pembulatan harga harus bernilai 'NEAREST' atau 'FLOOR'.";
    throw new AppError(422, message, [{ field: 'price_rounding_mode', message }]);
  }

  if (
    payload.price_rounding_unit !== undefined &&
    (!Number.isInteger(payload.price_rounding_unit) ||
      !ALLOWED_ROUNDING_UNITS.includes(payload.price_rounding_unit))
  ) {
    const message = 'Unit pembulatan harga harus bernilai 1, 100, 500, atau 1000.';
    throw new AppError(422, message, [{ field: 'price_rounding_unit', message }]);
  }

  if (payload.price_rounding_mode === undefined && payload.price_rounding_unit === undefined) {
    throw new AppError(400, 'Minimal satu bidang pengaturan pembulatan harus dikirimkan.');
  }

  await db.$transaction(async (tx) => {
    if (payload.price_rounding_mode !== undefined) {
      await tx.setting.upsert({
        where: { key: ROUNDING_MODE_KEY },
        update: { value: payload.price_rounding_mode },
        create: {
          key: ROUNDING_MODE_KEY,
          value: payload.price_rounding_mode,
          description: 'Mode pembulatan harga kiloan (NEAREST atau FLOOR).',
        },
      });
    }

    if (payload.price_rounding_unit !== undefined) {
      await tx.setting.upsert({
        where: { key: ROUNDING_UNIT_KEY },
        update: { value: String(payload.price_rounding_unit) },
        create: {
          key: ROUNDING_UNIT_KEY,
          value: String(payload.price_rounding_unit),
          description: 'Unit pembulatan nominal kiloan dalam Rupiah (1, 100, 500, atau 1000).',
        },
      });
    }
  });

  return getRoundingSettings(db);
};

export const buildTariffTable = (services: Service[]): TariffTable => {
  const table: TariffTable = { laundry: {}, additional: {} };
  for (const s of services) {
    const entry = { pricing_unit: s.pricing_unit, price: s.price, default_duration_hours: s.default_duration_hours };
    if (s.dimension === 'LAUNDRY_TYPE') {
      table.laundry[s.code as LaundryType] = entry;
    } else {
      table.additional[s.code as AdditionalService] = entry;
    }
  }
  return table;
};

export const getRoundingRule = async (db: DbClient = prisma): Promise<RoundingRule> => {
  const rows = await db.setting.findMany({
    where: { key: { in: [ROUNDING_MODE_KEY, ROUNDING_UNIT_KEY] } },
  });
  const mode = rows.find((r) => r.key === ROUNDING_MODE_KEY)?.value as RoundingMode | undefined;
  const unit = Number(rows.find((r) => r.key === ROUNDING_UNIT_KEY)?.value);

  if (!mode || !ROUNDING_MODES.includes(mode) || !Number.isInteger(unit) || unit <= 0) {
    throw new AppError(
      500,
      `Pengaturan pembulatan harga belum valid. Pastikan '${ROUNDING_MODE_KEY}' (NEAREST/FLOOR) dan '${ROUNDING_UNIT_KEY}' (bilangan bulat > 0) ada di tabel settings.`
    );
  }

  return { mode, unit };
};

export const getPricingConfig = async (db: DbClient = prisma): Promise<{ tariffs: TariffTable; rounding: RoundingRule }> => {
  const [services, rounding] = await Promise.all([getActiveServices(db), getRoundingRule(db)]);
  return { tariffs: buildTariffTable(services), rounding };
};
