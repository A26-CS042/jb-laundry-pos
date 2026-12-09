import { PaymentMethod, Prisma } from '@prisma/client';
import prisma from '../config/prisma';
import AppError from '../utils/appError';

export interface CreateTransactionInput {
  order_id: string;
  payment_method: PaymentMethod;
  amount: number;
  notes?: string | null;
}

const MAX_CONFLICT_ATTEMPTS = 3;

const formatRupiah = (value: number): string => `Rp${value.toLocaleString('id-ID')}`;

const isSerializationConflict = (err: unknown): boolean =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2034';

/**
 * Mencatat pembayaran (boleh dicicil) dan menandai order PAID saat lunas.
 * Serializable mencegah dua kasir mencatat pelunasan yang sama secara bersamaan
 * hingga kas tercatat ganda. Transaksi yang kalah diulang dengan data terbaru,
 * sehingga cicilan yang sah tetap tercatat dan pelunasan ganda ditolak sebagai 409.
 */
export const recordPayment = async (input: CreateTransactionInput, recordedBy: string | null) => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await applyPayment(input, recordedBy);
    } catch (err: unknown) {
      if (isSerializationConflict(err) && attempt < MAX_CONFLICT_ATTEMPTS) continue;
      throw err;
    }
  }
};

const applyPayment = (input: CreateTransactionInput, recordedBy: string | null) =>
  prisma.$transaction(
    async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: input.order_id },
        include: { transactions: { select: { amount: true } } },
      });

      if (!order) {
        throw new AppError(404, 'Pesanan untuk pembayaran ini tidak ditemukan.', [
          { field: 'order_id', message: 'ID pesanan tidak terdaftar.' },
        ]);
      }
      if (order.order_status === 'CANCELLED') {
        throw new AppError(409, 'Pesanan yang sudah dibatalkan tidak dapat menerima pembayaran.');
      }

      const amountPaid = order.transactions.reduce((total, t) => total + t.amount, 0);
      const amountDue = order.total_price - amountPaid;

      if (order.payment_status === 'PAID' || amountDue <= 0) {
        throw new AppError(409, `Pesanan ${order.order_code} sudah lunas.`);
      }
      // Kembalian tunai diberikan langsung oleh kasir; yang dicatat hanya nominal tagihan
      // agar rekap kas harian tidak menggelembung.
      if (input.amount > amountDue) {
        throw new AppError(422, `Nominal pembayaran melebihi sisa tagihan ${formatRupiah(amountDue)}.`, [
          { field: 'amount', message: `Maksimal ${formatRupiah(amountDue)} untuk pesanan ${order.order_code}.` },
        ]);
      }

      const transaction = await tx.transaction.create({
        data: {
          order_id: order.id,
          payment_method: input.payment_method,
          amount: input.amount,
          notes: input.notes ? input.notes : null,
          recorded_by: recordedBy,
        },
      });

      const newAmountPaid = amountPaid + input.amount;
      const isPaidOff = newAmountPaid >= order.total_price;

      if (isPaidOff) {
        await tx.order.update({ where: { id: order.id }, data: { payment_status: 'PAID' } });
      }

      return {
        transaction,
        order: {
          id: order.id,
          order_code: order.order_code,
          total_price: order.total_price,
          amount_paid: newAmountPaid,
          amount_due: order.total_price - newAmountPaid,
          payment_status: isPaidOff ? 'PAID' : order.payment_status,
        },
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );
