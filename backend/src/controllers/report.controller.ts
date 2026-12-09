import { Request, Response } from 'express';
import * as reportService from '../services/report.service';
import { success } from '../utils/response';

export const cash = async (req: Request, res: Response): Promise<void> => {
  const data = await reportService.getCashReport(req.query as { from?: string; to?: string });
  res.set('Cache-Control', 'no-store');
  success(res, {
    statusCode: 200,
    message: data.empty_message ?? `Laporan kas ${data.report.period.label} siap dicetak.`,
    data,
  });
};
