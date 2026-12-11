import { Request, Response } from 'express';
import * as customerService from '../services/customer.service';
import { success } from '../utils/response';

// Semua respons modul pelanggan memuat nomor HP lengkap, jadi tidak boleh disimpan cache browser/proxy.
const noStore = (res: Response): void => {
  res.set('Cache-Control', 'no-store');
};

export const list = async (req: Request, res: Response): Promise<void> => {
  const { items, meta } = await customerService.listCustomers(req.query as unknown as customerService.ListCustomersQuery);
  noStore(res);
  success(res, {
    statusCode: 200,
    message: items.length ? 'Direktori pelanggan berhasil dimuat.' : 'Belum ada pelanggan untuk filter ini.',
    data: items,
    meta,
  });
};

export const churnRisk = async (req: Request, res: Response): Promise<void> => {
  const { as_of, customer } = await customerService.getCustomerChurnRisk(req.params.phone);
  const isFallback = customer.prediction?.is_fallback ?? false;
  let message = 'Prediksi risiko churn pelanggan berhasil dihitung.';
  if (customer.is_new_customer) message = 'Pelanggan baru: belum ada riwayat order untuk dihitung risiko churn.';
  else if (isFallback) message = 'Prediksi risiko churn memakai aturan fallback lokal.';

  noStore(res);
  success(res, {
    statusCode: 200,
    message,
    data: customer,
    meta: { as_of, is_fallback: isFallback },
  });
};

export const churnRiskList = async (req: Request, res: Response): Promise<void> => {
  const { items, meta } = await customerService.listChurnRisk(req.query as unknown as customerService.ChurnRiskListQuery);
  let message = 'Daftar prioritas retensi pelanggan berhasil dimuat.';
  if (!items.length) message = 'Belum ada pelanggan yang memenuhi filter risiko churn.';
  else if (meta.is_fallback) message = 'Sebagian atau seluruh prediksi churn memakai aturan fallback lokal.';

  noStore(res);
  success(res, {
    statusCode: 200,
    message,
    data: items,
    meta,
  });
};
