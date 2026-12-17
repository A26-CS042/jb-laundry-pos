import { PaymentMethod, Prisma, PrismaClient, Transaction } from '@prisma/client';
import prisma from '../config/prisma';
import AppError from '../utils/appError';
import { resolveRange, toUtcBounds } from '../utils/dateRange';
import { normalizeOrderCode } from '../utils/orderCode';

export interface CreateTransactionInput {
  order_id: string;
  payment_method: PaymentMethod;
  amount: number;
  notes?: string | null;
}

export interface ListTransactionsQuery {
  page: number;
  limit: number;
  from?: string;
  to?: string;
  payment_method?: PaymentMethod;
  order_id?: string;
  recorded_by?: string;
  q?: string;
  include_cancelled?: boolean;
}

export interface PaymentRecordResult {
  replayed: boolean;
  transaction: Transaction;
  order: {
    id: string;
    order_code: string;
    total_price: number;
    amount_paid: number;
    amount_due: number;
    payment_status: string;
  };
}

type DbClient = Prisma.TransactionClient | PrismaClient;

const MAX_CONFLICT_ATTEMPTS = 8;
const DEFAULT_LEDGER_RANGE_DAYS = 30;

const formatRupiah = (value: number): string => `Rp${value.toLocaleString('id-ID')}`;

const isSerializationConflict = (err: unknown): boolean =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2034';

const isIdempotencyKeyConflict = (err: unknown): boolean => {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') {
    return false;
  }
  const target = Array.isArray(err.meta?.target) ? err.meta.target.join(',') : String(err.meta?.target ?? '');
  return target.includes('idempotency_key');
};

const waitBeforeConflictRetry = (attempt: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, attempt * 15 + Math.floor(Math.random() * 25)));

export const isSamePaymentPayload = (
  existing: Pick<Transaction, 'order_id' | 'payment_method' | 'amount'>,
  input: Pick<CreateTransactionInput, 'order_id' | 'payment_method' | 'amount'>
): boolean =>
  existing.order_id === input.order_id &&
  existing.payment_method === input.payment_method &&
  existing.amount === input.amount;

const resolveIdempotentReplay = async (
  idempotencyKey: string,
  input: CreateTransactionInput,
  db: DbClient
): Promise<PaymentRecordResult | null> => {
  const existing = await db.transaction.findUnique({
    where: { idempotency_key: idempotencyKey },
    include: {
      order: {
        include: { transactions: { select: { amount: true } } },
      },
    },
  });

  if (!existing) return null;

  if (!isSamePaymentPayload(existing, input)) {
    throw new AppError(409, 'Idempotency-Key sudah pernah digunakan untuk payload pembayaran yang berbeda.', [
      {
        field: 'Idempotency-Key',
        message: 'Gunakan Idempotency-Key baru untuk order, metode pembayaran, atau nominal yang berbeda.',
      },
    ]);
  }

  const { order, ...transaction } = existing;
  const amountPaid = order.transactions.reduce((total, t) => total + t.amount, 0);

  return {
    replayed: true,
    transaction,
    order: {
      id: order.id,
      order_code: order.order_code,
      total_price: order.total_price,
      amount_paid: amountPaid,
      amount_due: Math.max(order.total_price - amountPaid, 0),
      payment_status: order.payment_status,
    },
  };
};

/**
 * Mencatat pembayaran (boleh dicicil) dan menandai order PAID saat lunas.
 * Mendukung Idempotency-Key berbasis DB (tahan retry sekuensial & race P2002),
 * sementara Serializable mencegah pelunasan ganda antar-kasir.
 */
export const recordPayment = async (
  input: CreateTransactionInput,
  recordedBy: string | null,
  idempotencyKey: string | null = null
): Promise<PaymentRecordResult> => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await applyPayment(input, recordedBy, idempotencyKey);
    } catch (err: unknown) {
      if (idempotencyKey && isIdempotencyKeyConflict(err)) {
        const replayed = await resolveIdempotentReplay(idempotencyKey, input, prisma);
        if (replayed) return replayed;
      }
      if (isSerializationConflict(err) && attempt < MAX_CONFLICT_ATTEMPTS) {
        await waitBeforeConflictRetry(attempt);
        continue;
      }
      throw err;
    }
  }
};

const applyPayment = (
  input: CreateTransactionInput,
  recordedBy: string | null,
  idempotencyKey: string | null
): Promise<PaymentRecordResult> =>
  prisma.$transaction(
    async (tx) => {
      if (idempotencyKey) {
        const replayed = await resolveIdempotentReplay(idempotencyKey, input, tx);
        if (replayed) return replayed;
      }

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
          idempotency_key: idempotencyKey,
        },
      });

      const newAmountPaid = amountPaid + input.amount;
      const isPaidOff = newAmountPaid >= order.total_price;

      if (isPaidOff) {
        await tx.order.update({ where: { id: order.id }, data: { payment_status: 'PAID' } });
      }

      return {
        replayed: false,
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

export const listTransactions = async ({
  page,
  limit,
  from,
  to,
  payment_method,
  order_id,
  recorded_by,
  q,
  include_cancelled = false,
}: ListTransactionsQuery) => {
  const where: Prisma.TransactionWhereInput = {};

  if (payment_method) where.payment_method = payment_method;
  if (order_id) where.order_id = order_id;
  if (recorded_by) where.recorded_by = recorded_by;

  if (!include_cancelled) {
    where.order = { is: { order_status: { not: 'CANCELLED' } } };
  }

  if (from || to) {
    const { start, end } = toUtcBounds(resolveRange({ from, to }, DEFAULT_LEDGER_RANGE_DAYS));
    where.paid_at = { gte: start, lt: end };
  }

  const term = q?.trim();
  if (term) {
    const cleanCodeTerm = term.replace(/^#\s*/, '');
    const searchConditions: Prisma.TransactionWhereInput[] = [
      { notes: { contains: term, mode: 'insensitive' } },
      { order: { is: { order_code: { contains: cleanCodeTerm, mode: 'insensitive' } } } },
      { order: { is: { customer_name: { contains: term, mode: 'insensitive' } } } },
    ];
    const fullCode = normalizeOrderCode(term);
    if (fullCode) {
      searchConditions.push({ order: { is: { order_code: fullCode } } });
    }
    where.OR = searchConditions;
  }

  const [aggregate, items] = await prisma.$transaction([
    prisma.transaction.aggregate({
      where,
      _count: { _all: true },
      _sum: { amount: true },
    }),
    prisma.transaction.findMany({
      where,
      orderBy: [{ paid_at: 'desc' }, { created_at: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        order_id: true,
        payment_method: true,
        amount: true,
        paid_at: true,
        recorded_by: true,
        notes: true,
        idempotency_key: true,
        created_at: true,
        order: {
          select: {
            id: true,
            order_code: true,
            tracking_code: true,
            customer_name: true,
            order_status: true,
            payment_status: true,
            total_price: true,
          },
        },
        recorder: {
          select: {
            id: true,
            name: true,
            role: true,
          },
        },
      },
    }),
  ]);

  const total = aggregate._count._all;

  return {
    items,
    meta: {
      page,
      limit,
      total,
      total_pages: Math.ceil(total / limit),
      total_amount: aggregate._sum.amount ?? 0,
    },
  };
};
