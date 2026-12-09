import { Request, Response } from 'express';
import { getActiveServices, getRoundingRule } from '../services/tariff.service';
import { success } from '../utils/response';

const toTariff = (s: Awaited<ReturnType<typeof getActiveServices>>[number]) => ({
  code: s.code,
  name: s.name,
  pricing_unit: s.pricing_unit,
  price: s.price,
  default_duration_hours: s.default_duration_hours,
});

export const list = async (_req: Request, res: Response): Promise<void> => {
  const [services, rounding] = await Promise.all([getActiveServices(), getRoundingRule()]);
  success(res, {
    statusCode: 200,
    message: 'Katalog tarif layanan JB Laundry berhasil dimuat.',
    data: {
      laundry_types: services.filter((s) => s.dimension === 'LAUNDRY_TYPE').map(toTariff),
      additional_services: services.filter((s) => s.dimension === 'ADDITIONAL_SERVICE').map(toTariff),
      rounding,
    },
  });
};
