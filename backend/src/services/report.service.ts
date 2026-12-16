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
import { getCashSummary } from './dashboard.service';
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

export interface OperationalSummary {
  count: number;
  total_weight_kg: number;
  total_billed: number;
  outstanding: number;
}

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
  const sumBy = (rows: ReportLine[], method?: PaymentMethod): number =>
    rows.filter((l) => !method || l.payment_method === method).reduce((sum, l) => sum + l.amount, 0);

  const total = sumBy(lines);
  const label = periodLabel(range);

  const daily = listBuckets(range, 'day').map((date) => {
    const rows = lines.filter((l) => toBusinessDateString(l.paid_at, timeZone) === date);
    const dayTotal = sumBy(rows);
    return {
      date,
      label: formatBusinessDate(date, true),
      cash: sumBy(rows, 'CASH'),
      qris: sumBy(rows, 'QRIS'),
      bca_transfer: sumBy(rows, 'BCA_TRANSFER'),
      total: dayTotal,
      total_label: formatRupiah(dayTotal),
      transactions: rows.length,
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
      const amount = sumBy(lines, method);
      return {
        method,
        label: PAYMENT_METHOD_LABELS[method],
        amount,
        amount_label: formatRupiah(amount),
        transactions: lines.filter((l) => l.payment_method === method).length,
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

  const [lines, summary, services] = await Promise.all([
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
    getCashSummary(range),
    prisma.service.findMany({ select: { dimension: true, code: true, name: true } }),
  ]);

  return buildCashReport({
    range,
    lines,
    operational: summary.orders,
    serviceNames: new Map(services.map((s) => [`${s.dimension}:${s.code}`, s.name])),
  });
};
