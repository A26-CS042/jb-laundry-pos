import { Request, Response } from 'express';
import * as receiptService from '../services/receipt.service';
import { success } from '../utils/response';

export const trackOrder = async (req: Request, res: Response): Promise<void> => {
  const data = await receiptService.trackPublicOrder(req.params.code);
  res.set('Cache-Control', 'no-store');
  res.set('X-Robots-Tag', 'noindex, nofollow');
  success(res, {
    statusCode: 200,
    message: `Status pesanan ${data.tracking_code} berhasil dimuat.`,
    data,
  });
};

export const receipt = async (req: Request, res: Response): Promise<void> => {
  const data = await receiptService.getReceipt(req.params.id);
  // Nota berubah saat pembayaran dicatat dan memuat data pelanggan: jangan di-cache atau diindeks.
  res.set('Cache-Control', 'no-store');
  res.set('X-Robots-Tag', 'noindex, nofollow');
  success(res, {
    statusCode: 200,
    message: `Nota ${data.order_code} berhasil dimuat.`,
    data,
  });
};

export const whatsappLink = async (req: Request, res: Response): Promise<void> => {
  const data = await receiptService.getWhatsAppLink(req.params.id);
  res.set('Cache-Control', 'no-store');
  success(res, {
    statusCode: 200,
    message: 'Tautan WhatsApp nota siap dibuka.',
    data,
  });
};
