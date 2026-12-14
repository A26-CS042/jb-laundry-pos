import { Request, Response } from 'express';
import * as transactionService from '../services/transaction.service';
import requireUserId from '../utils/requestUser';
import { success } from '../utils/response';
import { parseIdempotencyKey } from '../validations/transaction.validation';

export const create = async (req: Request, res: Response): Promise<void> => {
  const idempotencyKey = parseIdempotencyKey(req.headers['idempotency-key']);
  const { replayed, transaction, order } = await transactionService.recordPayment(
    req.body as transactionService.CreateTransactionInput,
    requireUserId(req),
    idempotencyKey
  );

  if (replayed) {
    res.setHeader('Idempotency-Replayed', 'true');
  }

  success(res, {
    statusCode: replayed ? 200 : 201,
    message:
      order.payment_status === 'PAID'
        ? `Pembayaran tercatat. Pesanan ${order.order_code} lunas.`
        : `Pembayaran tercatat. Sisa tagihan pesanan ${order.order_code}: Rp${order.amount_due.toLocaleString('id-ID')}.`,
    data: { transaction, order },
  });
};

export const list = async (req: Request, res: Response): Promise<void> => {
  res.setHeader('Cache-Control', 'no-store');
  const rawQuery = req.query as unknown as Omit<transactionService.ListTransactionsQuery, 'include_cancelled'> & {
    include_cancelled?: boolean | string;
  };
  const includeCancelled =
    rawQuery.include_cancelled === true ||
    String(rawQuery.include_cancelled ?? '').toLowerCase() === 'true';

  const { items, meta } = await transactionService.listTransactions({
    ...rawQuery,
    include_cancelled: includeCancelled,
  });

  success(res, {
    statusCode: 200,
    message: items.length
      ? 'Riwayat transaksi pembayaran berhasil dimuat.'
      : 'Belum ada transaksi pembayaran untuk filter ini.',
    data: items,
    meta,
  });
};
