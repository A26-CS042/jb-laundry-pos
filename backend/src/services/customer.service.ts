/**
 * Modul pelanggan: direktori pelanggan unik per nomor HP kanonik (08…) dan
 * agregasi otomatis 11 fitur RFM untuk model churn di ai-service.
 *
 * Rumus fitur wajib identik dengan pipeline training DS (notebook Cleaning_jbLaundry,
 * dataset churn CS042-41) yang dipakai ChurnFeaturePreprocessor di ai-service:
 * hanya order non-CANCELLED, tanggal dihitung menurut kalender BUSINESS_TIMEZONE,
 * dan pembulatan mengikuti pandas `round()`.
 */

import { AdditionalService, ClothingType, LaundryType, OrderStatus, Prisma } from '@prisma/client';
import prisma from '../config/prisma';
import { BUSINESS_TIMEZONE } from '../config/env';
import { PredictChurnRequest, PredictChurnResponse } from '../types/aiDs.types';
import { addDays, diffDays, toBusinessDateString } from '../utils/dateRange';
import { maskPhone, normalizePhoneLocal, toWaNumber } from '../utils/phone';
import aiDsClient from './aiDsClient.service';
import { buildChurnFallback } from './aiFallback.service';

// Dasbor hanya mengevaluasi 20 kandidat, 5 panggilan FastAPI sekaligus, dalam anggaran
// 4,5 detik agar respons tetap di bawah batas waktu Vercel Serverless walau FastAPI lambat.
const CHURN_CANDIDATE_POOL = 20;
const CHURN_CONCURRENCY = 5;
const CHURN_DEADLINE_MS = 4500;

// Nilai sentinel DS untuk pelanggan yang baru datang di satu tanggal.
const SENTINEL_RATA_JEDA_HARI = -1.0;
// Potongan angka yang lebih pendek terlalu umum untuk dicocokkan ke nomor HP.
const MIN_PHONE_SEARCH_DIGITS = 4;

const SATUAN_CLOTHING = new Set<ClothingType>(['SATUAN', 'BIASA_SATUAN']);
// DS hanya menghitung Jenis_Laundry Express/Kilat; KHUSUS + SETRIKA_EXPRESS/KILAT bukan layanan cuci cepat.
const FAST_LAUNDRY = new Set<LaundryType>(['EXPRESS', 'KILAT']);

export type RfmFeatures = Required<PredictChurnRequest>;

export interface CustomerOrderFact {
  customer_name: string;
  created_at: Date;
  order_status: OrderStatus;
  clothing_type: ClothingType;
  laundry_type: LaundryType;
  additional_service: AdditionalService;
  weight_kg: number;
  total_price: number;
}

export interface RfmSnapshot {
  features: RfmFeatures;
  first_order_date: string;
  last_order_date: string;
}

/** Setara pandas/NumPy `round(digits)`: nilai tepat di tengah dibulatkan ke angka genap (12500.5 -> 12500). */
export const roundHalfEven = (value: number, digits = 0): number => {
  const factor = 10 ** digits;
  const scaled = value * factor;
  const floor = Math.floor(scaled);
  const fraction = scaled - floor;
  let rounded = fraction > 0.5 ? floor + 1 : floor;
  if (fraction === 0.5) rounded = floor % 2 === 0 ? floor : floor + 1;
  return rounded / factor;
};

/**
 * Menghitung 11 fitur churn dari riwayat order satu pelanggan per tanggal `asOf` (YYYY-MM-DD).
 * Null bila pelanggan belum punya order non-CANCELLED.
 */
export const buildRfmFeatures = (
  orders: CustomerOrderFact[],
  asOf: string,
  timeZone: string = BUSINESS_TIMEZONE
): RfmSnapshot | null => {
  const active = orders.filter((o) => o.order_status !== 'CANCELLED');
  if (!active.length) return null;

  const n = active.length;
  const visitDates = [...new Set(active.map((o) => toBusinessDateString(o.created_at, timeZone)))].sort();
  const firstDate = visitDates[0];
  const lastDate = visitDates[visitDates.length - 1];
  const tenure = diffDays(firstDate, lastDate);
  const totalSpent = active.reduce((sum, o) => sum + o.total_price, 0);
  const totalWeight = active.reduce((sum, o) => sum + o.weight_kg, 0);
  const countWhere = (predicate: (o: CustomerOrderFact) => boolean): number => active.filter(predicate).length;

  return {
    first_order_date: firstDate,
    last_order_date: lastDate,
    features: {
      frequency: n,
      total_belanja_rp: totalSpent,
      rata_belanja_rp: roundHalfEven(totalSpent / n),
      total_berat_kg: roundHalfEven(totalWeight, 2),
      // SATUAN tercatat 0 kg dan tetap ikut dirata-rata, sama seperti data latih DS.
      rata_berat_kg: roundHalfEven(totalWeight / n, 2),
      rasio_express_kilat: roundHalfEven(countWhere((o) => FAST_LAUNDRY.has(o.laundry_type)) / n, 3),
      rasio_satuan: roundHalfEven(countWhere((o) => SATUAN_CLOTHING.has(o.clothing_type)) / n, 3),
      freq_layanan_tambahan: countWhere((o) => o.additional_service !== 'TIDAK_ADA'),
      // Rata-rata selisih antar tanggal kunjungan unik; dua order di hari yang sama tetap satu kunjungan.
      rata_jeda_hari:
        visitDates.length <= 1 ? SENTINEL_RATA_JEDA_HARI : roundHalfEven(tenure / (visitDates.length - 1), 1),
      // FastAPI menolak nilai negatif; order bertanggal setelah asOf dianggap baru saja datang.
      recency_hari: Math.max(diffDays(lastDate, asOf), 0),
      tenure_hari: tenure,
    },
  };
};

// ---------------------------------------------------------------------------
// Evaluasi churn terbatas (bounded concurrency, deadline, circuit breaker)
// ---------------------------------------------------------------------------

export interface ChurnEvaluationOptions {
  predict: (features: RfmFeatures) => Promise<PredictChurnResponse>;
  concurrency: number;
  deadlineMs: number;
}

export interface ChurnEvaluationResult {
  results: PredictChurnResponse[];
  fallback_count: number;
  deadline_exceeded: boolean;
  circuit_open: boolean;
}

type StopReason = 'CIRCUIT' | 'DEADLINE';

/**
 * Mengevaluasi kandidat lewat FastAPI dengan paralelisme terbatas. Kegagalan pertama
 * (aiDsClient mengembalikan `is_fallback: true`, bukan melempar error) atau habisnya
 * anggaran waktu menghentikan panggilan berikutnya: kandidat yang belum selesai langsung
 * memakai heuristik fallback lokal. Panggilan yang sedang berjalan tidak dibatalkan,
 * hanya tidak ditunggu.
 */
export const evaluateChurnCandidates = async (
  featureList: RfmFeatures[],
  { predict, concurrency, deadlineMs }: ChurnEvaluationOptions
): Promise<ChurnEvaluationResult> => {
  const results: PredictChurnResponse[] = new Array(featureList.length);
  const state: { stopReason: StopReason | null; cursor: number } = { stopReason: null, cursor: 0 };

  let resolveStopped: (value: null) => void = () => undefined;
  const stopped = new Promise<null>((resolve) => {
    resolveStopped = resolve;
  });
  const stop = (reason: StopReason): void => {
    if (state.stopReason) return;
    state.stopReason = reason;
    resolveStopped(null);
  };
  const timer = setTimeout(() => stop('DEADLINE'), deadlineMs);

  const worker = async (): Promise<void> => {
    while (state.cursor < featureList.length) {
      const index = state.cursor++;
      const features = featureList[index];
      if (state.stopReason) {
        results[index] = buildChurnFallback(features);
        continue;
      }

      const response = await Promise.race<PredictChurnResponse | null>([predict(features).catch(() => null), stopped]);
      if (response && !response.is_fallback) {
        results[index] = response;
        continue;
      }
      stop('CIRCUIT');
      results[index] = response ?? buildChurnFallback(features);
    }
  };

  try {
    await Promise.all(Array.from({ length: Math.min(concurrency, featureList.length) }, worker));
  } finally {
    clearTimeout(timer);
  }

  return {
    results,
    fallback_count: results.filter((r) => r.is_fallback).length,
    deadline_exceeded: state.stopReason === 'DEADLINE',
    circuit_open: state.stopReason === 'CIRCUIT',
  };
};

// ---------------------------------------------------------------------------
// Serialisasi
// ---------------------------------------------------------------------------

export const toCustomerContact = (phone: string) => ({
  customer_phone: phone,
  customer_phone_masked: maskPhone(phone),
  wa_number: toWaNumber(phone),
});

const toPrediction = (response: PredictChurnResponse) => ({
  is_churn: response.is_churn,
  churn_probability: response.churn_probability,
  risk_level: response.risk_level,
  recommended_action: response.recommended_action,
  is_fallback: response.is_fallback,
});

const FACT_SELECT = {
  customer_phone: true,
  customer_name: true,
  created_at: true,
  order_status: true,
  clothing_type: true,
  laundry_type: true,
  additional_service: true,
  weight_kg: true,
  total_price: true,
} satisfies Prisma.OrderSelect;

type FactRow = Prisma.OrderGetPayload<{ select: typeof FACT_SELECT }>;

const toFact = (row: FactRow): CustomerOrderFact => ({
  customer_name: row.customer_name,
  created_at: row.created_at,
  order_status: row.order_status,
  clothing_type: row.clothing_type,
  laundry_type: row.laundry_type,
  additional_service: row.additional_service,
  weight_kg: Number(row.weight_kg),
  total_price: row.total_price,
});

/** Ringkasan pelanggan dari riwayat order terurut lama -> baru; nama diambil dari order terbaru. */
const summarizeHistory = (rows: FactRow[]) => ({
  customer_name: rows[rows.length - 1].customer_name,
  order_count: rows.length,
  first_order_at: rows[0].created_at,
  last_order_at: rows[rows.length - 1].created_at,
});

// ---------------------------------------------------------------------------
// GET /customers
// ---------------------------------------------------------------------------

export type CustomerSortField = 'last_order_at' | 'total_spent' | 'order_count';

export interface ListCustomersQuery {
  page: number;
  limit: number;
  search?: string;
  sort_by: CustomerSortField;
  sort_order: 'asc' | 'desc';
}

interface CustomerDirectoryRow {
  customer_phone: string;
  customer_name: string;
  order_count: number;
  total_spent: bigint | number;
  first_order_at: Date;
  last_order_at: Date;
}

const SORT_COLUMNS: Record<CustomerSortField, Prisma.Sql> = {
  last_order_at: Prisma.sql`c.last_order_at`,
  total_spent: Prisma.sql`c.total_spent`,
  order_count: Prisma.sql`c.order_count`,
};

const escapeLike = (term: string): string => term.replace(/[\\%_]/g, (char) => `\\${char}`);

/** Nomor tersimpan berformat 08xx, jadi ketikan 62xx / +62xx / 0062xx juga dicari dalam versi lokalnya. */
const phoneSearchTerms = (term: string): string[] => {
  const digits = term.replace(/\D/g, '');
  if (digits.length < MIN_PHONE_SEARCH_DIGITS) return [];
  const local = /^(?:0062|62)/.test(digits) ? normalizePhoneLocal(digits) : digits;
  return [...new Set([digits, local])].filter((t) => t.length >= MIN_PHONE_SEARCH_DIGITS);
};

/** Nama dicocokkan ke semua ejaan nama yang pernah tercatat untuk nomor tersebut, bukan hanya yang terbaru. */
const buildSearchHaving = (search: string | undefined): Prisma.Sql => {
  const term = search?.trim();
  if (!term) return Prisma.empty;
  const conditions = [
    Prisma.sql`BOOL_OR(o.customer_name ILIKE ${`%${escapeLike(term)}%`})`,
    ...phoneSearchTerms(term).map((digits) => Prisma.sql`o.customer_phone LIKE ${`%${digits}%`}`),
  ];
  return Prisma.sql`HAVING ${Prisma.join(conditions, ' OR ')}`;
};

export const listCustomers = async ({ page, limit, search, sort_by, sort_order }: ListCustomersQuery) => {
  const grouped = Prisma.sql`
    SELECT o.customer_phone,
           (ARRAY_AGG(o.customer_name ORDER BY o.created_at DESC, o.id DESC))[1] AS customer_name,
           COUNT(*)::int AS order_count,
           COALESCE(SUM(o.total_price), 0)::bigint AS total_spent,
           MIN(o.created_at) AS first_order_at,
           MAX(o.created_at) AS last_order_at
    FROM orders o
    WHERE o.order_status <> 'CANCELLED'
    GROUP BY o.customer_phone
    ${buildSearchHaving(search)}`;
  const direction = sort_order === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;

  const [rows, counts] = await prisma.$transaction([
    prisma.$queryRaw<CustomerDirectoryRow[]>`
      SELECT * FROM (${grouped}) c
      ORDER BY ${SORT_COLUMNS[sort_by]} ${direction}, c.last_order_at DESC, c.customer_phone ASC
      LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
    prisma.$queryRaw<Array<{ total: number }>>`SELECT COUNT(*)::int AS total FROM (${grouped}) c`,
  ]);
  const total = Number(counts[0]?.total ?? 0);

  return {
    items: rows.map((row) => ({
      ...toCustomerContact(row.customer_phone),
      customer_name: row.customer_name,
      order_count: Number(row.order_count),
      total_spent: Number(row.total_spent),
      first_order_at: row.first_order_at,
      last_order_at: row.last_order_at,
    })),
    meta: { page, limit, total, total_pages: Math.ceil(total / limit) },
  };
};

// ---------------------------------------------------------------------------
// GET /customers/:phone/churn-risk
// ---------------------------------------------------------------------------

export const getCustomerChurnRisk = async (phoneInput: string, now: Date = new Date()) => {
  const phone = normalizePhoneLocal(phoneInput);
  const asOf = toBusinessDateString(now);
  const rows = await prisma.order.findMany({
    where: { customer_phone: phone, order_status: { not: 'CANCELLED' } },
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    select: FACT_SELECT,
  });
  const snapshot = buildRfmFeatures(rows.map(toFact), asOf);

  if (!snapshot) {
    return {
      as_of: asOf,
      customer: {
        ...toCustomerContact(phone),
        customer_name: null,
        is_new_customer: true,
        order_count: 0,
        first_order_at: null,
        last_order_at: null,
        rfm: null,
        prediction: null,
      },
    };
  }

  const prediction = await aiDsClient.predictCustomerChurn(snapshot.features);
  return {
    as_of: asOf,
    customer: {
      ...toCustomerContact(phone),
      ...summarizeHistory(rows),
      is_new_customer: false,
      rfm: snapshot.features,
      prediction: toPrediction(prediction),
    },
  };
};

// ---------------------------------------------------------------------------
// GET /customers/churn-risk
// ---------------------------------------------------------------------------

export interface ChurnRiskListQuery {
  limit: number;
  min_recency_days: number;
  risk_level?: 'HIGH' | 'MEDIUM' | 'LOW';
}

export const listChurnRisk = async ({ limit, min_recency_days, risk_level }: ChurnRiskListQuery, now: Date = new Date()) => {
  const asOf = toBusinessDateString(now);
  const latestVisit = addDays(asOf, -min_recency_days);
  const visitDate = Prisma.sql`((o.created_at AT TIME ZONE 'UTC') AT TIME ZONE ${BUSINESS_TIMEZONE})::date`;

  // Prioritas retensi: paling lama tidak datang dulu, lalu nilai belanja terbesar.
  const candidates = await prisma.$queryRaw<Array<{ customer_phone: string; total_candidates: number }>>`
    SELECT o.customer_phone, COUNT(*) OVER()::int AS total_candidates
    FROM orders o
    WHERE o.order_status <> 'CANCELLED'
    GROUP BY o.customer_phone
    HAVING MAX(${visitDate}) <= ${latestVisit}::date
    ORDER BY MAX(${visitDate}) ASC, SUM(o.total_price) DESC, o.customer_phone ASC
    LIMIT ${CHURN_CANDIDATE_POOL}`;

  const phones = candidates.map((c) => c.customer_phone);
  const rows = phones.length
    ? await prisma.order.findMany({
        where: { customer_phone: { in: phones }, order_status: { not: 'CANCELLED' } },
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        select: FACT_SELECT,
      })
    : [];

  const rowsByPhone = new Map<string, FactRow[]>();
  for (const row of rows) {
    const list = rowsByPhone.get(row.customer_phone) ?? [];
    list.push(row);
    rowsByPhone.set(row.customer_phone, list);
  }

  const profiles = phones.flatMap((phone) => {
    const history = rowsByPhone.get(phone) ?? [];
    const snapshot = buildRfmFeatures(history.map(toFact), asOf);
    // Order terakhir bisa saja dibatalkan di antara dua query; pelanggan itu dilewati.
    return snapshot ? [{ phone, history, snapshot }] : [];
  });

  const evaluation = await evaluateChurnCandidates(
    profiles.map((p) => p.snapshot.features),
    {
      predict: (features) => aiDsClient.predictCustomerChurn(features),
      concurrency: CHURN_CONCURRENCY,
      deadlineMs: CHURN_DEADLINE_MS,
    }
  );

  const evaluated = profiles.map((profile, index) => ({
    ...toCustomerContact(profile.phone),
    ...summarizeHistory(profile.history),
    rfm: profile.snapshot.features,
    prediction: toPrediction(evaluation.results[index]),
  }));
  const matching = risk_level
    ? evaluated.filter((item) => String(item.prediction.risk_level).toUpperCase() === risk_level)
    : evaluated;

  return {
    items: matching.slice(0, limit),
    meta: {
      as_of: asOf,
      timezone: BUSINESS_TIMEZONE,
      limit,
      min_recency_days,
      risk_level: risk_level ?? null,
      total_candidates: Number(candidates[0]?.total_candidates ?? 0),
      evaluated_candidates: profiles.length,
      fallback_count: evaluation.fallback_count,
      deadline_exceeded: evaluation.deadline_exceeded,
      circuit_open: evaluation.circuit_open,
      is_fallback: evaluation.fallback_count > 0,
    },
  };
};
