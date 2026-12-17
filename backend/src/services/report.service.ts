/**
 * Data laporan rekapitulasi kas siap cetak (jsPDF di frontend, CS042-85).
 *
 * Total per metode dan tabel harian dihitung dari baris transaksi yang sama
 * dengan yang dicetak, sehingga angka di PDF selalu cocok dengan rinciannya
 * walaupun ada pembayaran baru masuk saat laporan dibuat. Nomor HP pelanggan
 * tidak ikut dicetak.
 */

import { AdditionalService, ClothingType, LaundryType, PaymentMethod, Prisma } from '@prisma/client';
import prisma from '../config/prisma';
import { BUSINESS_NAME, BUSINESS_TIMEZONE } from '../config/env';
import { getOperationalSummary, OperationalSummary } from './dashboard.service';
import { IRONING_SERVICES, isWashOnlyReguler } from './pricing.service';
import { DateRange, diffDays, listBuckets, resolveRange, toBusinessDateString, toUtcBounds } from '../utils/dateRange';
import {
  formatBusinessDate,
  formatDateTimeId,
  formatRupiah,
  formatShortDateTime,
  formatWeightKg,
  PAYMENT_METHOD_LABELS,
} from '../utils/format';

const PAYMENT_METHODS: PaymentMethod[] = ['CASH', 'QRIS', 'BCA_TRANSFER'];
const DEFAULT_REPORT_DAYS = 1;

export interface ReportLine {
  paid_at: Date;
  payment_method: PaymentMethod;
  amount: number;
  order: {
    order_code: string;
    customer_name: string;
    clothing_type: ClothingType;
    laundry_type: LaundryType;
    additional_service: AdditionalService;
    weight_kg: Prisma.Decimal | number;
  };
}

export type { OperationalSummary };

export interface BuildReportInput {
  range: DateRange;
  lines: ReportLine[];
  operational: OperationalSummary;
  serviceNames: Map<string, string>;
  now?: Date;
  businessName?: string;
  timeZone?: string;
}

const periodLabel = (range: DateRange): string =>
  range.from === range.to
    ? formatBusinessDate(range.from)
    : `${formatBusinessDate(range.from)} - ${formatBusinessDate(range.to)}`;

const serviceLabel = (order: ReportLine['order'], names: Map<string, string>): string => {
  const isIroningOnly = order.laundry_type === 'KHUSUS' && IRONING_SERVICES.has(order.additional_service);
  const useAdditionalName =
    isIroningOnly ||
    (order.clothing_type !== 'SATUAN' && isWashOnlyReguler(order.laundry_type, order.additional_service));
  const name = useAdditionalName
    ? names.get(`ADDITIONAL_SERVICE:${order.additional_service}`) ?? order.additional_service
    : names.get(`LAUNDRY_TYPE:${order.laundry_type}`) ?? order.laundry_type;
  if (order.clothing_type === 'SATUAN') return `${name} - satuan`;
  const weight = formatWeightKg(Number(order.weight_kg));
  return order.clothing_type === 'BIASA_SATUAN' ? `${name} - ${weight} + satuan` : `${name} - ${weight}`;
};

export const buildCashReport = ({
  range,
  lines,
  operational,
  serviceNames,
  now = new Date(),
  businessName = BUSINESS_NAME,
  timeZone = BUSINESS_TIMEZONE,
}: BuildReportInput) => {
  const label = periodLabel(range);

  let total = 0;
  const methodTotals = new Map<PaymentMethod, { amount: number; transactions: number }>(
    PAYMENT_METHODS.map((method) => [method, { amount: 0, transactions: 0 }])
  );
  const dailyBuckets = new Map<
    string,
    { CASH: number; QRIS: number; BCA_TRANSFER: number; total: number; transactions: number }
  >();

  for (const l of lines) {
    total += l.amount;

    const methodAcc = methodTotals.get(l.payment_method);
    if (methodAcc) {
      methodAcc.amount += l.amount;
      methodAcc.transactions += 1;
    }

    const dateKey = toBusinessDateString(l.paid_at, timeZone);
    let dayAcc = dailyBuckets.get(dateKey);
    if (!dayAcc) {
      dayAcc = { CASH: 0, QRIS: 0, BCA_TRANSFER: 0, total: 0, transactions: 0 };
      dailyBuckets.set(dateKey, dayAcc);
    }
    dayAcc[l.payment_method] += l.amount;
    dayAcc.total += l.amount;
    dayAcc.transactions += 1;
  }

  const daily = listBuckets(range, 'day').map((date) => {
    const acc = dailyBuckets.get(date);
    const dayTotal = acc?.total ?? 0;
    return {
      date,
      label: formatBusinessDate(date, true),
      cash: acc?.CASH ?? 0,
      qris: acc?.QRIS ?? 0,
      bca_transfer: acc?.BCA_TRANSFER ?? 0,
      total: dayTotal,
      total_label: formatRupiah(dayTotal),
      transactions: acc?.transactions ?? 0,
    };
  });

  return {
    report: {
      title: 'Laporan Rekapitulasi Kas',
      business_name: businessName,
      period: { ...range, timezone: timeZone, days: diffDays(range.from, range.to) + 1, label },
      generated_at: now,
      generated_at_label: formatDateTimeId(now, timeZone),
    },
    summary: {
      cash_in_total: total,
      cash_in_total_label: formatRupiah(total),
      transactions: lines.length,
    },
    by_method: PAYMENT_METHODS.map((method) => {
      const acc = methodTotals.get(method)!;
      return {
        method,
        label: PAYMENT_METHOD_LABELS[method],
        amount: acc.amount,
        amount_label: formatRupiah(acc.amount),
        transactions: acc.transactions,
      };
    }),
    operational: {
      orders: operational.count,
      total_weight_kg: operational.total_weight_kg,
      total_billed: operational.total_billed,
      total_billed_label: formatRupiah(operational.total_billed),
      outstanding: operational.outstanding,
      outstanding_label: formatRupiah(operational.outstanding),
    },
    daily,
    transactions: lines.map((l, index) => ({
      no: index + 1,
      paid_at: l.paid_at,
      paid_at_label: formatShortDateTime(l.paid_at, timeZone),
      order_code: l.order.order_code,
      customer_name: l.order.customer_name,
      service_label: serviceLabel(l.order, serviceNames),
      payment_method: l.payment_method,
      payment_method_label: PAYMENT_METHOD_LABELS[l.payment_method],
      amount: l.amount,
      amount_label: formatRupiah(l.amount),
    })),
    is_empty: lines.length === 0,
    empty_message: lines.length === 0 ? `Nihil transaksi: tidak ada kas masuk pada periode ${label}.` : null,
  };
};

export type CashReport = ReturnType<typeof buildCashReport>;

export const getCashReport = async (query: Partial<DateRange>): Promise<CashReport> => {
  const range = resolveRange(query, DEFAULT_REPORT_DAYS);
  const { start, end } = toUtcBounds(range);

  const [lines, operational, services] = await Promise.all([
    prisma.transaction.findMany({
      where: {
        paid_at: { gte: start, lt: end },
        order: { order_status: { not: 'CANCELLED' } },
      },
      orderBy: [{ paid_at: 'asc' }, { created_at: 'asc' }],
      select: {
        paid_at: true,
        payment_method: true,
        amount: true,
        order: {
          select: {
            order_code: true,
            customer_name: true,
            clothing_type: true,
            laundry_type: true,
            additional_service: true,
            weight_kg: true,
          },
        },
      },
    }),
    getOperationalSummary(start, end),
    prisma.service.findMany({ select: { dimension: true, code: true, name: true } }),
  ]);

  return buildCashReport({
    range,
    lines,
    operational,
    serviceNames: new Map(services.map((s) => [`${s.dimension}:${s.code}`, s.name])),
  });
};
