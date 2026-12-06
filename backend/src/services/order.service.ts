import {
  AdditionalService,
  ClothingType,
  LaundryType,
  Order,
  OrderSource,
  OrderStatus,
  PaymentStatus,
  Prisma,
  Transaction,
} from '@prisma/client';
import prisma from '../config/prisma';
import AppError from '../utils/appError';
import { nextOrderCode, orderCodePrefix } from '../utils/orderCode';
import { calculateOrderPrice } from './pricing.service';
import { getPricingConfig } from './tariff.service';

const MAX_ORDER_CODE_ATTEMPTS = 10;

export interface CreateOrderInput {
  customer_name: string;
  customer_phone: string;
  pickup_address?: string | null;
  order_source: OrderSource;
  clothing_type: ClothingType;
  laundry_type: LaundryType;
  additional_service: AdditionalService;
  weight_kg: number | null;
  satuan_price: number | null;
  notes?: string | null;
  raw_whatsapp_text?: string | null;
  ai_intent_result?: string | null;
  ai_extracted_metadata?: Record<string, unknown> | null;
}

export interface ListOrdersQuery {
  page: number;
  limit: number;
  order_status?: OrderStatus;
  payment_status?: PaymentStatus;
}

type OrderWithPayments = Order & { transactions: Transaction[] };
type OrderWithAmounts = Order & { transactions: Array<Pick<Transaction, 'amount'>> };

const sumPaid = (transactions: Array<Pick<Transaction, 'amount'>>): number =>
  transactions.reduce((total, t) => total + t.amount, 0);

const serializeOrderBase = (order: Order) => ({
  ...order,
  weight_kg: Number(order.weight_kg),
});

export const serializeOrderSummary = (order: OrderWithAmounts) => {
  const { transactions, ...rest } = order;
  const amountPaid = sumPaid(transactions);
  return {
    ...serializeOrderBase(rest),
    amount_paid: amountPaid,
    amount_due: Math.max(order.total_price - amountPaid, 0),
  };
};

export const serializeOrderDetail = (order: OrderWithPayments) => ({
  ...serializeOrderSummary(order),
  transactions: order.transactions,
});

const emptyToNull = (value: string | null | undefined): string | null => (value ? value : null);

const isOrderCodeConflict = (err: unknown): boolean =>
  err instanceof Prisma.PrismaClientKnownRequestError &&
  err.code === 'P2002' &&
  String(err.meta?.target ?? '').includes('order_code');

export const createOrder = async (input: CreateOrderInput, createdBy: string | null) => {
  const { tariffs, rounding } = await getPricingConfig();

  const breakdown = calculateOrderPrice(
    {
      clothing_type: input.clothing_type,
      laundry_type: input.laundry_type,
      additional_service: input.additional_service,
      weight_kg: input.weight_kg ?? 0,
      satuan_price: input.satuan_price ?? 0,
    },
    tariffs,
    rounding
  );

  const prefix = orderCodePrefix(new Date());

  // Kode order berurutan per hari; bila dua kasir menyimpan bersamaan, salah satu
  // terkena unique constraint lalu mengambil nomor berikutnya.
  for (let attempt = 1; attempt <= MAX_ORDER_CODE_ATTEMPTS; attempt += 1) {
    const last = await prisma.order.findFirst({
      where: { order_code: { startsWith: prefix } },
      orderBy: { order_code: 'desc' },
      select: { order_code: true },
    });

    try {
      const order = await prisma.order.create({
        data: {
          order_code: nextOrderCode(prefix, last?.order_code ?? null),
          customer_name: input.customer_name,
          customer_phone: input.customer_phone,
          pickup_address: emptyToNull(input.pickup_address),
          order_source: input.order_source,
          clothing_type: input.clothing_type,
          laundry_type: input.laundry_type,
          additional_service: input.additional_service,
          weight_kg: new Prisma.Decimal(input.weight_kg ?? 0),
          ...breakdown,
          notes: emptyToNull(input.notes),
          raw_whatsapp_text: emptyToNull(input.raw_whatsapp_text),
          ai_intent_result: emptyToNull(input.ai_intent_result),
          ai_extracted_metadata: (input.ai_extracted_metadata ?? undefined) as Prisma.InputJsonValue | undefined,
          created_by: createdBy,
        },
      });
      return serializeOrderSummary({ ...order, transactions: [] });
    } catch (err: unknown) {
      if (isOrderCodeConflict(err) && attempt < MAX_ORDER_CODE_ATTEMPTS) continue;
      throw err;
    }
  }

  throw new AppError(409, 'Gagal membuat kode order unik. Silakan coba simpan kembali.');
};

export const listOrders = async ({ page, limit, order_status, payment_status }: ListOrdersQuery) => {
  const where: Prisma.OrderWhereInput = { order_status, payment_status };

  const [total, orders] = await prisma.$transaction([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: { created_at: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: { transactions: { select: { amount: true } } },
    }),
  ]);

  return {
    items: orders.map(serializeOrderSummary),
    meta: {
      page,
      limit,
      total,
      total_pages: Math.ceil(total / limit),
    },
  };
};

export const getOrderById = async (id: string) => {
  const order = await prisma.order.findUnique({
    where: { id },
    include: { transactions: { orderBy: { paid_at: 'asc' } } },
  });

  if (!order) {
    throw new AppError(404, 'Pesanan tidak ditemukan.');
  }

  return serializeOrderDetail(order);
};
