import { Request, Response } from 'express';
import * as transactionService from '../services/transaction.service';
import requireUserId from '../utils/requestUser';
import { success } from '../utils/response';

export const create = async (req: Request, res: Response): Promise<void> => {
  const result = await transactionService.recordPayment(
    req.body as transactionService.CreateTransactionInput,
    requireUserId(req)
  );
  success(res, {
    statusCode: 201,
    message:
      result.order.payment_status === 'PAID'
        ? `Pembayaran tercatat. Pesanan ${result.order.order_code} lunas.`
        : `Pembayaran tercatat. Sisa tagihan pesanan ${result.order.order_code}: Rp${result.order.amount_due.toLocaleString('id-ID')}.`,
    data: result,
  });
};
