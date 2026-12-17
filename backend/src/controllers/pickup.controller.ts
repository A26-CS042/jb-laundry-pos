import { Request, Response } from 'express';
import { PickupRequestStatus } from '@prisma/client';
import * as pickupService from '../services/pickup.service';
import { success } from '../utils/response';

export const createPickup = async (req: Request, res: Response): Promise<void> => {
  const created = await pickupService.createPickupRequest(req.body);
  success(res, {
    statusCode: 201,
    message: `Permintaan pick-up ${created.order_code} berhasil masuk antrean.`,
    data: created,
  });
};

export const listPickups = async (req: Request, res: Response): Promise<void> => {
  const status = req.query.status as PickupRequestStatus | undefined;
  const items = await pickupService.listPickupRequests(status);
  success(res, {
    statusCode: 200,
    message: 'Daftar antrean pick-up berhasil dimuat.',
    data: items,
    meta: { total: items.length },
  });
};

export const updatePickupStatus = async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params as { id: string };
  const { status } = req.body as { status: PickupRequestStatus };
  const updated = await pickupService.updatePickupRequestStatus(id, status);
  success(res, {
    statusCode: 200,
    message: `Status pick-up ${updated.order_code} diperbarui menjadi ${updated.status}.`,
    data: updated,
  });
};

export const removePickup = async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params as { id: string };
  await pickupService.deletePickupRequest(id);
  success(res, {
    statusCode: 200,
    message: 'Permintaan pick-up selesai dan dihapus dari antrean.',
    data: { id },
  });
};
