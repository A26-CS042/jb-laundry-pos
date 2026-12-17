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
import { resolveRange, toUtcBounds } from '../utils/dateRange';
import {
  generateTrackingCode,
  nextOrderCode,
  normalizeOrderCode,
  normalizeTrackingCode,
  orderCodePrefix,
  orderCodeUpperBound,
} from '../utils/orderCode';
import { normalizePhoneLocal } from '../utils/phone';
import { calculateOrderPrice, resolveSlaHours } from './pricing.service';
import { getPricingConfig } from './tariff.service';

const MAX_ORDER_CODE_ATTEMPTS = 10;
const HOUR_MS = 3_600_000;
// Bila filter hanya mengirim `to`, `from` diisi 30 hari sebelumnya (sama dengan default tren dasbor).
const DEFAULT_LIST_RANGE_DAYS = 30;
// Potongan angka yang lebih pendek terlalu umum untuk dicocokkan ke nomor HP.
const MIN_PHONE_SEARCH_DIGITS = 4;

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

export type OrderSortField = 'created_at' | 'estimated_completion_at' | 'total_price';

export interface ListOrdersQuery {
  page: number;
  limit: number;
  order_status?: OrderStatus;
  payment_status?: PaymentStatus;
  order_source?: OrderSource;
  q?: string;
  from?: string;
  to?: string;
  sort_by?: OrderSortField;
  sort_order?: Prisma.SortOrder;
}

type OrderWithPayments = Order & {
  transactions: Transaction[];
  creator?: { name: string } | null;
};
type OrderWithAmounts = Order & {
  transactions: Array<Pick<Transaction, 'amount'>>;
  creator?: { name: string } | null;
};

export const sumPaid = (transactions: Array<Pick<Transaction, 'amount'>>): number =>
  transactions.reduce((total, t) => total + t.amount, 0);

const serializeOrderBase = (order: Order) => ({
  ...order,
  weight_kg: Number(order.weight_kg),
});

export const serializeOrderSummary = (order: OrderWithAmounts) => {
  const { transactions, creator, ...rest } = order;
  const amountPaid = sumPaid(transactions);
  return {
    ...serializeOrderBase(rest),
    cashier_name: creator?.name ?? null,
    amount_paid: amountPaid,
    amount_due: Math.max(order.total_price - amountPaid, 0),
  };
};

export const serializeOrderDetail = (order: OrderWithPayments) => ({
  ...serializeOrderSummary(order),
  transactions: order.transactions,
});

const emptyToNull = (value: string | null | undefined): string | null => (value ? value : null);

const isUniqueCodeConflict = (err: unknown): boolean => {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') {
    return false;
  }
  const target = Array.isArray(err.meta?.target) ? err.meta.target.join(',') : String(err.meta?.target ?? '');
  return target.includes('order_code') || target.includes('tracking_code');
};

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

  const now = new Date();
  const slaHours = resolveSlaHours(
    input.laundry_type,
    tariffs.laundry[input.laundry_type],
    tariffs.additional[input.additional_service],
    input.additional_service
  );
  const prefix = orderCodePrefix(now);
  const upperBound = orderCodeUpperBound(prefix);

  // Kode order berurutan per hari; LENGTH(order_code) DESC mencegah '999' > '1000' secara leksikografis.
  // Bila dua kasir menyimpan bersamaan, salah satu terkena unique constraint lalu mengambil nomor berikutnya.
  for (let attempt = 1; attempt <= MAX_ORDER_CODE_ATTEMPTS; attempt += 1) {
    const lastRows = await prisma.$queryRaw<Array<{ order_code: string }>>(Prisma.sql`
      SELECT order_code
      FROM orders
      WHERE order_code >= ${prefix}
        AND order_code < ${upperBound}
      ORDER BY LENGTH(order_code) DESC, order_code DESC
      LIMIT 1
    `);

    try {
      const order = await prisma.order.create({
        data: {
          order_code: nextOrderCode(prefix, lastRows[0]?.order_code ?? null),
          tracking_code: generateTrackingCode(),
          customer_name: input.customer_name,
          customer_phone: normalizePhoneLocal(input.customer_phone),
          pickup_address: emptyToNull(input.pickup_address),
          order_source: input.order_source,
          clothing_type: input.clothing_type,
          laundry_type: input.laundry_type,
          additional_service: input.additional_service,
          weight_kg: new Prisma.Decimal(input.weight_kg ?? 0),
          ...breakdown,
          // Snapshot SLA saat nota terbit: SLA tarif yang diedit kemudian tidak menggeser estimasi nota ini.
          estimated_completion_at: slaHours ? new Date(now.getTime() + slaHours * HOUR_MS) : null,
          estimate_source: slaHours ? 'SLA' : null,
          notes: emptyToNull(input.notes),
          raw_whatsapp_text: emptyToNull(input.raw_whatsapp_text),
          ai_intent_result: emptyToNull(input.ai_intent_result),
          ai_extracted_metadata: (input.ai_extracted_metadata ?? undefined) as Prisma.InputJsonValue | undefined,
          created_by: createdBy,
          created_at: now,
        },
        include: { creator: { select: { name: true } } },
      });
      return serializeOrderSummary({ ...order, transactions: [] });
    } catch (err: unknown) {
      if (isUniqueCodeConflict(err) && attempt < MAX_ORDER_CODE_ATTEMPTS) continue;
      throw err;
    }
  }

  throw new AppError(409, 'Gagal membuat kode order unik. Silakan coba simpan kembali.');
};

/** Nomor tersimpan berformat 08xx, jadi ketikan 62xx / +62xx / 0062xx juga dicari dalam versi lokalnya. */
const phoneSearchTerms = (term: string): string[] => {
  const digits = term.replace(/\D/g, '');
  if (digits.length < MIN_PHONE_SEARCH_DIGITS) return [];
  const local = /^(?:0062|62)/.test(digits) ? normalizePhoneLocal(digits) : digits;
  return [...new Set([digits, local])].filter((t) => t.length >= MIN_PHONE_SEARCH_DIGITS);
};

const buildSearchFilter = (q: string | undefined): Prisma.OrderWhereInput[] | undefined => {
  const term = q?.trim();
  if (!term) return undefined;

  const cleanCodeTerm = term.replace(/^#\s*/, '');
  const conditions: Prisma.OrderWhereInput[] = [
    { order_code: { contains: cleanCodeTerm, mode: 'insensitive' } },
    { tracking_code: { contains: cleanCodeTerm, mode: 'insensitive' } },
    { customer_name: { contains: term, mode: 'insensitive' } },
    ...phoneSearchTerms(term).map((digits) => ({ customer_phone: { contains: digits } })),
  ];
  // Kode nota utuh berspasi (mis. "#jbl 20261127 001") tidak tertangkap `contains`.
  const fullCode = normalizeOrderCode(term);
  if (fullCode) conditions.push({ order_code: fullCode });
  const fullTrackingCode = normalizeTrackingCode(term);
  if (fullTrackingCode) conditions.push({ tracking_code: fullTrackingCode });
  return conditions;
};

/** created_at & id menjadi kunci tambahan agar urutan stabil antarhalaman saat nilai utama kembar. */
const buildOrderBy = (sortBy: OrderSortField, sortOrder: Prisma.SortOrder): Prisma.OrderOrderByWithRelationInput[] => {
  if (sortBy === 'estimated_completion_at') {
    return [{ estimated_completion_at: { sort: sortOrder, nulls: 'last' } }, { created_at: 'desc' }, { id: 'asc' }];
  }
  if (sortBy === 'total_price') {
    return [{ total_price: sortOrder }, { created_at: 'desc' }, { id: 'asc' }];
  }
  return [{ created_at: sortOrder }, { id: sortOrder }];
};

export const listOrders = async ({
  page,
  limit,
  order_status,
  payment_status,
  order_source,
  q,
  from,
  to,
  sort_by = 'created_at',
  sort_order = 'desc',
}: ListOrdersQuery) => {
  const where: Prisma.OrderWhereInput = { order_status, payment_status, order_source };

  if (from || to) {
    const { start, end } = toUtcBounds(resolveRange({ from, to }, DEFAULT_LIST_RANGE_DAYS));
    where.created_at = { gte: start, lt: end };
  }

  const search = buildSearchFilter(q);
  if (search) where.OR = search;

  const [total, orders] = await prisma.$transaction([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: buildOrderBy(sort_by, sort_order),
      skip: (page - 1) * limit,
      take: limit,
      include: {
        transactions: { select: { amount: true } },
        creator: { select: { name: true } },
      },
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
    include: {
      transactions: { orderBy: { paid_at: 'asc' } },
      creator: { select: { name: true } },
    },
  });

  if (!order) {
    throw new AppError(404, 'Pesanan tidak ditemukan.');
  }

  return serializeOrderDetail(order);
};
