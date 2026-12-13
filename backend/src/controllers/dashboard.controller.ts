import { Request, Response } from 'express';
import * as dashboardService from '../services/dashboard.service';
import { Granularity } from '../utils/dateRange';
import { success } from '../utils/response';

type RangeQuery = { from?: string; to?: string };

export const summary = async (req: Request, res: Response): Promise<void> => {
  const data = await dashboardService.getCashSummary(req.query as RangeQuery);
  success(res, {
    statusCode: 200,
    message: data.cash_in.transactions ? 'Rekap kas berhasil dimuat.' : 'Belum ada kas masuk pada rentang tanggal ini.',
    data,
  });
};

export const revenueTrend = async (req: Request, res: Response): Promise<void> => {
  const data = await dashboardService.getRevenueTrend(req.query as RangeQuery & { granularity: Granularity });
  success(res, {
    statusCode: 200,
    message: data.totals.cash_in_total || data.totals.orders ? 'Tren omzet berhasil dimuat.' : 'Belum ada transaksi pada rentang tanggal ini.',
    data,
  });
};

export const serviceDistribution = async (req: Request, res: Response): Promise<void> => {
  const data = await dashboardService.getServiceDistribution(req.query as RangeQuery);
  success(res, {
    statusCode: 200,
    message: data.by_laundry_type.length ? 'Distribusi layanan berhasil dimuat.' : 'Belum ada pesanan pada rentang tanggal ini.',
    data,
  });
};

export const loadProjection = async (req: Request, res: Response): Promise<void> => {
  const rawDays = req.query.days;
  const days = rawDays !== undefined && rawDays !== '' ? Number(rawDays) : undefined;
  const data = await dashboardService.getLoadProjection({
    date: req.query.date as string | undefined,
    ...(days !== undefined && Number.isFinite(days) ? { days } : {}),
  });
  success(res, {
    statusCode: 200,
    message: data.source === 'MODEL' ? 'Proyeksi beban harian dari model prediksi.' : (data.warning ?? 'Proyeksi beban harian.'),
    data,
    meta: { is_fallback: data.is_fallback },
  });
};
