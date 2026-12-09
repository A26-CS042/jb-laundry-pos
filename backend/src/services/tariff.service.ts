/**
 * Memuat tarif layanan (tabel services) dan aturan pembulatan (tabel settings).
 * Sengaja tanpa nilai default di kode: tarif dan pembulatan wajib dikelola di DB.
 */

import { AdditionalService, LaundryType, PrismaClient, Service } from '@prisma/client';
import prisma from '../config/prisma';
import AppError from '../utils/appError';
import { RoundingMode, RoundingRule, TariffTable } from './pricing.service';

type DbClient = Pick<PrismaClient, 'service' | 'setting'>;

export const ROUNDING_MODE_KEY = 'price_rounding_mode';
export const ROUNDING_UNIT_KEY = 'price_rounding_unit';

const ROUNDING_MODES: ReadonlyArray<RoundingMode> = ['NEAREST', 'FLOOR'];

export const getActiveServices = (db: DbClient = prisma): Promise<Service[]> =>
  db.service.findMany({
    where: { is_active: true },
    orderBy: [{ dimension: 'asc' }, { price: 'asc' }],
  });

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
