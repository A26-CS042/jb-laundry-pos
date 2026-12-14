import { Request, Response } from 'express';
import { getRoundingSettings, updateRoundingSettings } from '../services/tariff.service';
import { success } from '../utils/response';

export const get = async (_req: Request, res: Response): Promise<void> => {
  res.setHeader('Cache-Control', 'no-store');
  const settings = await getRoundingSettings();
  success(res, {
    statusCode: 200,
    message: 'Pengaturan pembulatan harga berhasil dimuat.',
    data: settings,
  });
};

export const update = async (req: Request, res: Response): Promise<void> => {
  res.setHeader('Cache-Control', 'no-store');
  const settings = await updateRoundingSettings(req.body);
  success(res, {
    statusCode: 200,
    message: 'Pengaturan pembulatan harga berhasil diperbarui.',
    data: settings,
  });
};
