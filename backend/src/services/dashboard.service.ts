/**
 * Agregasi dasbor pemilik: rekap kas masuk, tren omzet, distribusi layanan,
 * dan proyeksi beban harian.
 *
 * Kas masuk dihitung dari tabel transactions berdasarkan `paid_at` (uang yang
 * benar-benar diterima), sedangkan jumlah order, berat, dan tagihan dihitung
 * dari tabel orders berdasarkan `created_at`. Order CANCELLED tidak dihitung
 * sebagai beban/tagihan. Semua tanggal dikelompokkan menurut zona waktu outlet.
 */

import { PaymentMethod, Prisma } from '@prisma/client';
import prisma from '../config/prisma';
import { BUSINESS_TIMEZONE } from '../config/env';
import aiDsClient, { DemandPredictionResult } from './aiDsClient.service';
import { DailyHistoryRecord } from '../types/aiDs.types';
import {
  addDays,
  DateRange,
  diffDays,
  Granularity,
  listBuckets,
  resolveRange,
  toBusinessDateString,
  toUtcBounds,
} from '../utils/dateRange';

const PAYMENT_METHODS: PaymentMethod[] = ['CASH', 'QRIS', 'BCA_TRANSFER'];
const BASELINE_WEEKS = 4;
const DEMAND_LOOKBACK_DAYS = 21;
const DEFAULT_FORECAST_DAYS = 7;
const MAX_FORECAST_DAYS = 7;

const DEFAULT_SUMMARY_DAYS = 1;
const DEFAULT_TREND_DAYS = 30;
const DEFAULT_DISTRIBUTION_DAYS = 30;

const round = (value: number, digits: number): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const notCancelled = { not: 'CANCELLED' as const };

const rangeMeta = (range: DateRange) => ({ ...range, timezone: BUSINESS_TIMEZONE, days: diffDays(range.from, range.to) + 1 });

// ---------------------------------------------------------------------------
// Rekap kas
// ---------------------------------------------------------------------------

export interface OperationalSummary {
  count: number;
  total_weight_kg: number;
  total_billed: number;
  outstanding: number;
  unpaid_count?: number;
}

/**
 * Agregasi operasional order pada rentang [start, end) dalam query paralel
 * agar dapat dipakai bersama oleh rekap kas dasbor dan laporan cetak PDF.
 */
export const getOperationalSummary = async (start: Date, end: Date): Promise<OperationalSummary> => {
  const ordersInRange = { created_at: { gte: start, lt: end }, order_status: notCancelled };

  const [orderTotals, paidTowardOrders, unpaidCount] = await Promise.all([
    prisma.order.aggregate({
      where: ordersInRange,
      _count: { _all: true },
      _sum: { total_price: true, weight_kg: true },
    }),
    prisma.transaction.aggregate({
      where: { order: ordersInRange },
      _sum: { amount: true },
    }),
    prisma.order.count({
      where: { ...ordersInRange, payment_status: 'UNPAID' },
    }),
  ]);

  const totalBilled = orderTotals._sum.total_price ?? 0;

  return {
    count: orderTotals._count._all,
    total_weight_kg: round(Number(orderTotals._sum.weight_kg ?? 0), 2),
    total_billed: totalBilled,
    // Piutang dari order periode ini, termasuk yang dicicil setelah periode berakhir.
    outstanding: Math.max(totalBilled - (paidTowardOrders._sum.amount ?? 0), 0),
    unpaid_count: unpaidCount,
  };
};

export const getCashSummary = async (query: Partial<DateRange>) => {
  const range = resolveRange(query, DEFAULT_SUMMARY_DAYS);
  const { start, end } = toUtcBounds(range);

  const [byMethod, orders] = await Promise.all([
    prisma.transaction.groupBy({
      by: ['payment_method'],
      where: {
        paid_at: { gte: start, lt: end },
        order: { order_status: notCancelled },
      },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    getOperationalSummary(start, end),
  ]);

  const byMethodMap = new Map(byMethod.map((r) => [r.payment_method, r]));
  const methods = Object.fromEntries(
    PAYMENT_METHODS.map((method) => {
      const row = byMethodMap.get(method);
      return [method, { amount: row?._sum.amount ?? 0, transactions: row?._count._all ?? 0 }];
    })
  ) as Record<PaymentMethod, { amount: number; transactions: number }>;

  return {
    range: rangeMeta(range),
    cash_in: {
      total: PAYMENT_METHODS.reduce((sum, m) => sum + methods[m].amount, 0),
      transactions: PAYMENT_METHODS.reduce((sum, m) => sum + methods[m].transactions, 0),
      by_method: methods,
    },
    orders,
  };
};

// ---------------------------------------------------------------------------
// Tren omzet
// ---------------------------------------------------------------------------

export interface CashTrendRow {
  bucket: string;
  payment_method: PaymentMethod;
  amount: bigint | number;
  transactions: number;
}

export interface OrderTrendRow {
  bucket: string;
  orders: number;
  weight_kg: number;
  billed: bigint | number;
}

/** Seri lengkap untuk Recharts: periode tanpa transaksi tetap muncul dengan nilai 0. */
export const buildTrendSeries = (buckets: string[], cashRows: CashTrendRow[], orderRows: OrderTrendRow[]) => {
  const cashByBucket = new Map<
    string,
    { CASH: number; QRIS: number; BCA_TRANSFER: number; transactions: number }
  >();
  for (const row of cashRows) {
    let entry = cashByBucket.get(row.bucket);
    if (!entry) {
      entry = { CASH: 0, QRIS: 0, BCA_TRANSFER: 0, transactions: 0 };
      cashByBucket.set(row.bucket, entry);
    }
    entry[row.payment_method] += Number(row.amount);
    entry.transactions += Number(row.transactions);
  }

  const orderByBucket = new Map<string, OrderTrendRow>();
  for (const row of orderRows) {
    orderByBucket.set(row.bucket, row);
  }

  return buckets.map((bucket) => {
    const cash = cashByBucket.get(bucket);
    const cashAmount = cash?.CASH ?? 0;
    const qrisAmount = cash?.QRIS ?? 0;
    const bcaAmount = cash?.BCA_TRANSFER ?? 0;
    const order = orderByBucket.get(bucket);

    return {
      period_start: bucket,
      cash_in_total: cashAmount + qrisAmount + bcaAmount,
      cash: cashAmount,
      qris: qrisAmount,
      bca_transfer: bcaAmount,
      transactions: cash?.transactions ?? 0,
      orders: Number(order?.orders ?? 0),
      weight_kg: round(Number(order?.weight_kg ?? 0), 2),
      billed: Number(order?.billed ?? 0),
    };
  });
};

export const getRevenueTrend = async (query: Partial<DateRange> & { granularity: Granularity }) => {
  const range = resolveRange(query, DEFAULT_TREND_DAYS);
  const { granularity } = query;
  const { start, end } = toUtcBounds(range);

  // Kolom timestamp disimpan dalam UTC; dikonversi ke jam lokal outlet sebelum
  // dipotong per hari/minggu/bulan. `granularity` sudah dibatasi Joi ke day|week|month.
  const startIso = start.toISOString();
  const endIso = end.toISOString();

  const [cashRows, orderRows] = await Promise.all([
    prisma.$queryRaw<CashTrendRow[]>(Prisma.sql`
      SELECT to_char(date_trunc(${granularity}, (t.paid_at AT TIME ZONE 'UTC') AT TIME ZONE ${BUSINESS_TIMEZONE}), 'YYYY-MM-DD') AS bucket,
             t.payment_method::text AS payment_method,
             SUM(t.amount)::bigint AS amount,
             COUNT(*)::int AS transactions
      FROM transactions t
      JOIN orders o ON o.id = t.order_id
      WHERE t.paid_at >= (${startIso}::timestamptz AT TIME ZONE 'UTC')
        AND t.paid_at < (${endIso}::timestamptz AT TIME ZONE 'UTC')
        AND o.order_status <> 'CANCELLED'
      GROUP BY 1, 2
      ORDER BY 1`),
    prisma.$queryRaw<OrderTrendRow[]>(Prisma.sql`
      SELECT to_char(date_trunc(${granularity}, (o.created_at AT TIME ZONE 'UTC') AT TIME ZONE ${BUSINESS_TIMEZONE}), 'YYYY-MM-DD') AS bucket,
             COUNT(*)::int AS orders,
             COALESCE(SUM(o.weight_kg), 0)::float8 AS weight_kg,
             COALESCE(SUM(o.total_price), 0)::bigint AS billed
      FROM orders o
      WHERE o.created_at >= (${startIso}::timestamptz AT TIME ZONE 'UTC')
        AND o.created_at < (${endIso}::timestamptz AT TIME ZONE 'UTC')
        AND o.order_status <> 'CANCELLED'
      GROUP BY 1
      ORDER BY 1`),
  ]);

  const series = buildTrendSeries(listBuckets(range, granularity), cashRows, orderRows);

  return {
    range: rangeMeta(range),
    granularity,
    series,
    totals: {
      cash_in_total: series.reduce((sum, p) => sum + p.cash_in_total, 0),
      orders: series.reduce((sum, p) => sum + p.orders, 0),
      billed: series.reduce((sum, p) => sum + p.billed, 0),
    },
  };
};

// ---------------------------------------------------------------------------
// Distribusi layanan
// ---------------------------------------------------------------------------

type GroupRow = {
  _count: { _all: number };
  _sum: { weight_kg: Prisma.Decimal | null; total_price: number | null };
};

const toDistribution = <K extends string>(
  rows: Array<GroupRow & Record<string, unknown>>,
  key: K,
  names: Map<string, string>
) =>
  rows
    .map((row) => {
      const code = String(row[key]);
      return {
        code,
        name: names.get(code) ?? code,
        orders: row._count._all,
        weight_kg: round(Number(row._sum.weight_kg ?? 0), 2),
        billed: row._sum.total_price ?? 0,
      };
    })
    .sort((a, b) => b.orders - a.orders || b.billed - a.billed);

export const getServiceDistribution = async (query: Partial<DateRange>) => {
  const range = resolveRange(query, DEFAULT_DISTRIBUTION_DAYS);
  const { start, end } = toUtcBounds(range);
  const where = { created_at: { gte: start, lt: end }, order_status: notCancelled };
  const aggregates = { _count: { _all: true }, _sum: { weight_kg: true, total_price: true } } as const;

  const [byLaundry, byClothing, byAdditional, services] = await Promise.all([
    prisma.order.groupBy({ by: ['laundry_type'], where, ...aggregates }),
    prisma.order.groupBy({ by: ['clothing_type'], where, ...aggregates }),
    prisma.order.groupBy({ by: ['additional_service'], where, ...aggregates }),
    prisma.service.findMany({ select: { dimension: true, code: true, name: true } }),
  ]);

  const laundryNames = new Map(services.filter((s) => s.dimension === 'LAUNDRY_TYPE').map((s) => [s.code, s.name]));
  const additionalNames = new Map(services.filter((s) => s.dimension === 'ADDITIONAL_SERVICE').map((s) => [s.code, s.name]));
  const clothingNames = new Map([
    ['BIASA', 'Kiloan'],
    ['SATUAN', 'Satuan'],
    ['BIASA_SATUAN', 'Kiloan + Satuan'],
  ]);

  return {
    range: rangeMeta(range),
    by_laundry_type: toDistribution(byLaundry, 'laundry_type', laundryNames),
    by_clothing_type: toDistribution(byClothing, 'clothing_type', clothingNames),
    by_additional_service: toDistribution(byAdditional, 'additional_service', additionalNames),
  };
};

// ---------------------------------------------------------------------------
// Proyeksi beban harian
// ---------------------------------------------------------------------------

export interface DailyLoad {
  date: string;
  orders: number;
  weight_kg: number;
}

/**
 * Baseline saat model DS tidak tersedia: rata-rata hari yang sama pada beberapa
 * minggu sebelumnya (hari tanpa order dihitung 0). Null bila belum ada riwayat sama sekali.
 */
export const averageBaseline = (samples: DailyLoad[]): { orders: number; weight_kg: number } | null => {
  if (!samples.length || samples.every((s) => s.orders === 0)) return null;
  return {
    orders: round(samples.reduce((sum, s) => sum + s.orders, 0) / samples.length, 1),
    weight_kg: round(samples.reduce((sum, s) => sum + s.weight_kg, 0) / samples.length, 2),
  };
};

const loadSameWeekdays = async (target: string): Promise<DailyLoad[]> => {
  const dates = Array.from({ length: BASELINE_WEEKS }, (_, i) => addDays(target, -7 * (i + 1)));
  const range = { from: dates[dates.length - 1], to: dates[0] };
  const { start, end } = toUtcBounds(range);

  const rows = await prisma.$queryRaw<Array<{ bucket: string; orders: number; weight_kg: number }>>(Prisma.sql`
    SELECT to_char((o.created_at AT TIME ZONE 'UTC') AT TIME ZONE ${BUSINESS_TIMEZONE}, 'YYYY-MM-DD') AS bucket,
           COUNT(*)::int AS orders,
           COALESCE(SUM(o.weight_kg), 0)::float8 AS weight_kg
    FROM orders o
    WHERE o.created_at >= (${start.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      AND o.created_at < (${end.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      AND o.order_status <> 'CANCELLED'
    GROUP BY 1`);

  const byDate = new Map(rows.map((r) => [r.bucket, r]));
  return dates.map((date) => {
    const row = byDate.get(date);
    return { date, orders: Number(row?.orders ?? 0), weight_kg: Number(row?.weight_kg ?? 0) };
  });
};

/**
 * Riwayat harian kontinu (Query 7 CS042-46) untuk menyuplai payload `history[]`
 * ke endpoint POST /api/v1/predict-demand di ai-service.
 */
export const loadDailyHistory = async (
  endDate: string,
  lookbackDays: number = DEMAND_LOOKBACK_DAYS
): Promise<DailyHistoryRecord[]> => {
  const fromDate = addDays(endDate, -(lookbackDays - 1));
  const { start, end } = toUtcBounds({ from: fromDate, to: endDate });

  const rows = await prisma.$queryRaw<
    Array<{ bucket: string; total_berat_kg: number; total_transaksi: number; total_omzet_rp: number }>
  >(Prisma.sql`
    SELECT to_char((o.created_at AT TIME ZONE 'UTC') AT TIME ZONE ${BUSINESS_TIMEZONE}, 'YYYY-MM-DD') AS bucket,
           ROUND(COALESCE(SUM(o.weight_kg), 0)::numeric, 1)::float8 AS total_berat_kg,
           COUNT(*)::int AS total_transaksi,
           COALESCE(SUM(o.total_price), 0)::bigint::float8 AS total_omzet_rp
    FROM orders o
    WHERE o.created_at >= (${start.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      AND o.created_at < (${end.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      AND o.order_status <> 'CANCELLED'
    GROUP BY 1`);

  const byDate = new Map(rows.map((r) => [r.bucket, r]));
  return listBuckets({ from: fromDate, to: endDate }, 'day').map((date) => {
    const row = byDate.get(date);
    return {
      Tanggal: date,
      Total_Berat_kg: Number(row?.total_berat_kg ?? 0),
      Total_Transaksi: Number(row?.total_transaksi ?? 0),
      Total_Omzet_Rp: Number(row?.total_omzet_rp ?? 0),
    };
  });
};

export const resolveDemandHorizon = (
  query: { date?: string; days?: number },
  today: string
): { target: string; asOf: string; nDays: number } => {
  if (!query.date) {
    return {
      target: addDays(today, 1),
      asOf: today,
      nDays: query.days ?? DEFAULT_FORECAST_DAYS,
    };
  }

  const target = query.date;
  const horizon = diffDays(today, target);
  if (horizon >= 1 && horizon <= MAX_FORECAST_DAYS) {
    const requestedDays = query.days ?? horizon;
    return {
      target,
      asOf: today,
      nDays: Math.min(MAX_FORECAST_DAYS, Math.max(requestedDays, horizon)),
    };
  }

  return {
    target,
    asOf: addDays(target, -1),
    nDays: query.days ?? 1,
  };
};

const isDefaultCsvSource = (prediction: DemandPredictionResult | null): boolean =>
  prediction?.dataSource?.trim().toLowerCase() === 'default_csv';

export const isUsableModelPrediction = (
  prediction: DemandPredictionResult | null
): prediction is DemandPredictionResult => {
  if (!prediction || prediction.isFallback || isDefaultCsvSource(prediction)) {
    return false;
  }
  return prediction.predictedOrders !== null || prediction.predictedTotalKg !== null;
};

export const getLoadProjection = async (query: { date?: string; days?: number }) => {
  const today = toBusinessDateString(new Date());
  const { target, asOf, nDays } = resolveDemandHorizon(query, today);

  const history = await loadDailyHistory(asOf, DEMAND_LOOKBACK_DAYS);
  const hasHistory = history.some((row) => row.Total_Transaksi > 0);

  // Jangan memanggil FastAPI tanpa history, karena ai-service akan memuat default_csv (data latih September).
  const prediction = hasHistory
    ? await aiDsClient.predictDailyDemand({
        n_days: nDays,
        history,
        as_of: asOf,
        targetDate: target,
      })
    : null;

  if (isUsableModelPrediction(prediction)) {
    return {
      date: target,
      predicted_orders: prediction.predictedOrders,
      predicted_weight_kg: prediction.predictedTotalKg,
      predicted_revenue_rp: prediction.predictedRevenueRp,
      data_source: prediction.dataSource,
      forecasts: prediction.forecasts,
      source: 'MODEL' as const,
      is_fallback: false,
      baseline_samples: [] as DailyLoad[],
      warning: null,
    };
  }

  const samples = await loadSameWeekdays(target);
  const baseline = averageBaseline(samples);
  const usedDefaultCsv = isDefaultCsvSource(prediction);

  let warning: string;
  if (!hasHistory && !baseline) {
    warning = 'Riwayat order 21 hari terakhir masih kosong sehingga proyeksi permintaan belum dapat dibuat.';
  } else if (usedDefaultCsv) {
    warning = baseline
      ? `Model prediksi mengembalikan dataset bawaan (bukan data outlet). Proyeksi memakai rata-rata ${BASELINE_WEEKS} hari yang sama sebelumnya.`
      : 'Model prediksi belum memakai data operasional outlet dan riwayat order belum cukup untuk membuat proyeksi.';
  } else {
    warning = baseline
      ? `Model prediksi belum tersedia. Proyeksi memakai rata-rata ${BASELINE_WEEKS} hari yang sama sebelumnya.`
      : 'Model prediksi belum tersedia dan riwayat order belum cukup untuk membuat proyeksi.';
  }

  return {
    date: target,
    predicted_orders: baseline?.orders ?? null,
    predicted_weight_kg: baseline?.weight_kg ?? null,
    predicted_revenue_rp: null,
    data_source: null,
    forecasts: [] as unknown[],
    source: baseline ? ('BASELINE' as const) : null,
    is_fallback: true,
    baseline_samples: samples,
    warning,
  };
};
