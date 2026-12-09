/**
 * Lifecycle status pesanan (PATCH /orders/:id/status).
 *
 * Aturan transisi dipisah sebagai fungsi murni agar mudah diuji. Perubahan di DB
 * berjalan Serializable karena guard pembatalan & penyelesaian membaca pembayaran
 * yang bisa sedang dicatat kasir lain lewat POST /transactions (write-skew).
 */

import { OrderStatus, PaymentStatus, Prisma, UserRole } from '@prisma/client';
import prisma from '../config/prisma';
import AppError from '../utils/appError';
import { formatRupiah } from '../utils/format';
import { serializeOrderSummary, sumPaid } from './order.service';

const MAX_CONFLICT_ATTEMPTS = 3;

/** Mundur satu langkah (READY -> PROCESSING, PROCESSING -> RECEIVED) diizinkan untuk membatalkan salah klik. */
export const ORDER_STATUS_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  RECEIVED: ['PROCESSING', 'READY', 'CANCELLED'],
  PROCESSING: ['RECEIVED', 'READY', 'COMPLETED', 'CANCELLED'],
  READY: ['PROCESSING', 'COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

const STATUS_LABELS: Record<OrderStatus, string> = {
  RECEIVED: 'diterima',
  PROCESSING: 'diproses',
  READY: 'siap',
  COMPLETED: 'selesai',
  CANCELLED: 'dibatalkan',
};

export interface StatusChangeCheck {
  orderCode: string;
  current: OrderStatus;
  next: OrderStatus;
  paymentStatus: PaymentStatus;
  totalPrice: number;
  amountPaid: number;
  role: UserRole;
  allowUnpaidCompletion: boolean;
}

/**
 * @returns `false` bila status tujuan sama dengan status sekarang (no-op), `true` bila boleh diubah.
 * @throws AppError 409 bila bertentangan dengan status/pembayaran saat ini, 403 bila butuh hak pemilik.
 */
export const assertStatusChange = (check: StatusChangeCheck): boolean => {
  const { orderCode, current, next } = check;
  if (next === current) return false;

  const allowed = ORDER_STATUS_TRANSITIONS[current];
  if (allowed.length === 0) {
    throw new AppError(409, `Pesanan ${orderCode} sudah ${STATUS_LABELS[current]} sehingga statusnya tidak dapat diubah lagi.`);
  }
  if (!allowed.includes(next)) {
    throw new AppError(409, `Status pesanan ${orderCode} tidak dapat diubah dari ${current} ke ${next}.`, [
      { field: 'order_status', message: `Dari ${current} hanya boleh ke: ${allowed.join(', ')}.` },
    ]);
  }

  // Belum ada ledger refund: membatalkan pesanan berbayar akan menghapus kas historis dari dasbor & laporan PDF.
  if (next === 'CANCELLED' && check.amountPaid > 0) {
    throw new AppError(
      409,
      `Pesanan ${orderCode} sudah menerima pembayaran ${formatRupiah(check.amountPaid)} sehingga tidak dapat dibatalkan.`
    );
  }

  if (next === 'COMPLETED' && check.paymentStatus !== 'PAID') {
    if (!check.allowUnpaidCompletion) {
      const amountDue = Math.max(check.totalPrice - check.amountPaid, 0);
      throw new AppError(
        409,
        `Pesanan ${orderCode} belum lunas (sisa ${formatRupiah(amountDue)}). Lunasi dulu, atau minta pemilik usaha menyelesaikannya.`
      );
    }
    if (check.role !== 'OWNER') {
      throw new AppError(403, 'Akses ditolak: menyelesaikan pesanan yang belum lunas khusus pemilik usaha.');
    }
  }

  return true;
};

export interface UpdateOrderStatusInput {
  order_status: OrderStatus;
  allow_unpaid_completion?: boolean;
  reason?: string | null;
}

const isSerializationConflict = (err: unknown): boolean =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2034';

const applyStatusChange = (orderId: string, input: UpdateOrderStatusInput, role: UserRole) =>
  prisma.$transaction(
    async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { transactions: { select: { amount: true } } },
      });
      if (!order) {
        throw new AppError(404, 'Pesanan tidak ditemukan.');
      }

      const changed = assertStatusChange({
        orderCode: order.order_code,
        current: order.order_status,
        next: input.order_status,
        paymentStatus: order.payment_status,
        totalPrice: order.total_price,
        amountPaid: sumPaid(order.transactions),
        role,
        allowUnpaidCompletion: input.allow_unpaid_completion === true,
      });
      if (!changed) {
        return { changed, previous_status: order.order_status, order: serializeOrderSummary(order) };
      }

      const updated = await tx.order.update({
        where: { id: order.id },
        data: { order_status: input.order_status, status_reason: input.reason?.trim() || null },
        include: { transactions: { select: { amount: true } } },
      });
      return { changed, previous_status: order.order_status, order: serializeOrderSummary(updated) };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );

/** Transaksi yang kalah bentrok Serializable diulang dengan data terbaru; sisa bentrok menjadi 409 di error handler. */
export const updateOrderStatus = async (orderId: string, input: UpdateOrderStatusInput, role: UserRole) => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await applyStatusChange(orderId, input, role);
    } catch (err: unknown) {
      if (isSerializationConflict(err) && attempt < MAX_CONFLICT_ATTEMPTS) continue;
      throw err;
    }
  }
};
