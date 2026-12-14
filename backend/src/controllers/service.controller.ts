import { Service } from '@prisma/client';
import { Request, Response } from 'express';
import { getRoundingRule, listServices, updateServiceById } from '../services/tariff.service';
import { success } from '../utils/response';

const toTariff = (s: Service) => ({
  id: s.id,
  dimension: s.dimension,
  code: s.code,
  name: s.name,
  pricing_unit: s.pricing_unit,
  price: s.price,
  default_duration_hours: s.default_duration_hours,
  is_active: s.is_active,
});

export const list = async (req: Request, res: Response): Promise<void> => {
  const includeInactive =
    req.query.include_inactive === (true as unknown) ||
    String(req.query.include_inactive ?? '').toLowerCase() === 'true';

  const [services, rounding] = await Promise.all([listServices({ includeInactive }), getRoundingRule()]);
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

export const update = async (req: Request, res: Response): Promise<void> => {
  const updated = await updateServiceById(req.params.id, req.body);
  success(res, {
    statusCode: 200,
    message: 'Tarif layanan berhasil diperbarui.',
    data: toTariff(updated),
  });
};
