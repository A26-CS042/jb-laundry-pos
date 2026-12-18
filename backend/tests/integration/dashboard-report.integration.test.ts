import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import { Api, prisma, resetDatabase, startApp } from './helpers';

let api: Api;
let close: () => Promise<void>;

before(async () => {
  ({ api, close } = await startApp());
});
after(async () => {
  await close();
  await prisma.$disconnect();
});

/**
 * Data uji Oktober 2026 (tanpa FastAPI berjalan, jadi proyeksi memakai baseline):
 * A 06 Okt 00.30 WIB Reguler 3 kg Rp21.000, dibayar CASH 06 Okt 00.35
 * B 06 Okt 23.50 WIB Express 2 kg Rp20.000, QRIS 06 Okt 23.55 + BCA 07 Okt 00.10
 * C 08 Okt Kilat CANCELLED (tidak dihitung)
 * D 09 Okt Satuan Express Rp35.000 belum dibayar
 */
const seedOctober = async (): Promise<void> => {
  const base = { customer_phone: '081200000099', additional_service: 'TIDAK_ADA' as const, satuan_price: 0 };
  const A = await prisma.order.create({ data: { ...base, order_code: 'JBL-20261006-001', tracking_code: 'JBL2A3B4', customer_name: 'Pelanggan Demo A', clothing_type: 'BIASA', laundry_type: 'REGULER', weight_kg: new Prisma.Decimal(3), price_per_kg: 7000, kiloan_subtotal: 21000, total_price: 21000, payment_status: 'PAID', created_at: new Date('2026-10-05T17:30:00Z') } });
  const B = await prisma.order.create({ data: { ...base, order_code: 'JBL-20261006-002', tracking_code: 'JBL2A3B5', customer_name: 'Pelanggan Demo B', clothing_type: 'BIASA', laundry_type: 'EXPRESS', weight_kg: new Prisma.Decimal(2), price_per_kg: 10000, kiloan_subtotal: 20000, total_price: 20000, payment_status: 'PAID', created_at: new Date('2026-10-06T16:50:00Z') } });
  const C = await prisma.order.create({ data: { ...base, order_code: 'JBL-20261008-001', tracking_code: 'JBL2A3B6', customer_name: 'Pelanggan Demo C', clothing_type: 'BIASA', laundry_type: 'KILAT', weight_kg: new Prisma.Decimal(1), price_per_kg: 12000, kiloan_subtotal: 12000, total_price: 12000, order_status: 'CANCELLED', created_at: new Date('2026-10-08T03:00:00Z') } });
  await prisma.order.create({ data: { ...base, order_code: 'JBL-20261009-001', tracking_code: 'JBL2A3B7', customer_name: 'Pelanggan Demo D', clothing_type: 'SATUAN', laundry_type: 'EXPRESS', weight_kg: new Prisma.Decimal(0), satuan_price: 35000, total_price: 35000, created_at: new Date('2026-10-09T03:00:00Z') } });
  await prisma.transaction.createMany({
    data: [
      { order_id: A.id, payment_method: 'CASH', amount: 21000, paid_at: new Date('2026-10-05T17:35:00Z') },
      { order_id: B.id, payment_method: 'QRIS', amount: 10000, paid_at: new Date('2026-10-06T16:55:00Z') },
      { order_id: B.id, payment_method: 'BCA_TRANSFER', amount: 10000, paid_at: new Date('2026-10-06T17:10:00Z') },
      // Pembayaran historis pada order CANCELLED tetap harus dikecualikan dari rekap kas & PDF (CS042-46).
      { order_id: C.id, payment_method: 'CASH', amount: 12000, paid_at: new Date('2026-10-08T03:05:00Z') },
    ],
  });
};

beforeEach(async () => {
  await resetDatabase();
  await seedOctober();
});

describe('GET /dashboard/summary', () => {
  test('splits cash by method using the WIB day boundary', async () => {
    const r = await api('GET', '/dashboard/summary?from=2026-10-06&to=2026-10-06');
    assert.equal(r.status, 200);
    assert.equal(r.json.data.cash_in.total, 31000);
    assert.equal(r.json.data.cash_in.by_method.CASH.amount, 21000);
    assert.equal(r.json.data.cash_in.by_method.QRIS.amount, 10000);
    assert.equal(r.json.data.cash_in.by_method.BCA_TRANSFER.amount, 0);
    assert.deepEqual(r.json.data.orders, { count: 2, total_weight_kg: 5, total_billed: 41000, outstanding: 0, unpaid_count: 0 });
  });

  test('weekly range excludes cancelled orders and reports outstanding', async () => {
    const r = await api('GET', '/dashboard/summary?from=2026-10-05&to=2026-10-11');
    assert.equal(r.json.data.cash_in.total, 41000);
    assert.deepEqual(r.json.data.orders, { count: 3, total_weight_kg: 5, total_billed: 76000, outstanding: 35000, unpaid_count: 1 });
  });

  test('empty range keeps all three methods at 0', async () => {
    const r = await api('GET', '/dashboard/summary?from=2026-09-01&to=2026-09-01');
    assert.equal(r.status, 200);
    assert.equal(r.json.data.cash_in.total, 0);
    assert.deepEqual(Object.keys(r.json.data.cash_in.by_method), ['CASH', 'QRIS', 'BCA_TRANSFER']);
  });

  test('rejects reversed, invalid and oversized ranges', async () => {
    assert.equal((await api('GET', '/dashboard/summary?from=2026-10-11&to=2026-10-05')).status, 400);
    assert.equal((await api('GET', '/dashboard/summary?from=2026-02-30')).status, 400);
    assert.equal((await api('GET', '/dashboard/summary?from=2025-01-01&to=2026-10-05')).status, 400);
  });
});

describe('GET /dashboard/revenue-trend and /service-distribution', () => {
  test('daily series is zero-filled and bucketed in WIB', async () => {
    const r = await api('GET', '/dashboard/revenue-trend?from=2026-10-05&to=2026-10-11');
    const day = (d: string) => r.json.data.series.find((p: { period_start: string }) => p.period_start === d);
    assert.equal(r.json.data.series.length, 7);
    assert.equal(day('2026-10-05').cash_in_total, 0);
    assert.equal(day('2026-10-06').cash, 21000);
    assert.equal(day('2026-10-06').qris, 10000);
    assert.equal(day('2026-10-07').bca_transfer, 10000);
    assert.equal(day('2026-10-08').orders, 0);
    assert.equal(day('2026-10-09').billed, 35000);
  });

  test('weekly and monthly buckets start on Monday and the 1st', async () => {
    const week = await api('GET', '/dashboard/revenue-trend?from=2026-10-05&to=2026-10-11&granularity=week');
    assert.deepEqual(week.json.data.series.map((p: { period_start: string }) => p.period_start), ['2026-10-05']);
    const month = await api('GET', '/dashboard/revenue-trend?from=2026-10-05&to=2026-10-11&granularity=month');
    assert.deepEqual(month.json.data.series.map((p: { period_start: string }) => p.period_start), ['2026-10-01']);
    assert.equal(month.json.data.totals.cash_in_total, 41000);
  });

  test('distribution ranks services and skips cancelled orders', async () => {
    const r = await api('GET', '/dashboard/service-distribution?from=2026-10-05&to=2026-10-11');
    assert.deepEqual(
      r.json.data.by_laundry_type.map((x: { code: string; orders: number }) => [x.code, x.orders]),
      [['EXPRESS', 2], ['REGULER', 1]]
    );
  });
});

describe('GET /reports/cash', () => {
  test('report totals match its own lines and the dashboard summary', async () => {
    const report = await api('GET', '/reports/cash?from=2026-10-06&to=2026-10-08');
    const summary = await api('GET', '/dashboard/summary?from=2026-10-06&to=2026-10-08');
    const d = report.json.data;
    assert.equal(report.status, 200);
    assert.equal(d.summary.cash_in_total, 41000);
    assert.equal(d.transactions.reduce((s: number, t: { amount: number }) => s + t.amount, 0), d.summary.cash_in_total);
    assert.equal(summary.json.data.cash_in.total, d.summary.cash_in_total);
    assert.deepEqual(d.transactions.map((t: { paid_at_label: string }) => t.paid_at_label), ['06/10/2026 00.35', '06/10/2026 23.55', '07/10/2026 00.10']);
    assert.ok(!JSON.stringify(report.json).includes('081200000099'));
  });

  test('empty period returns a nihil message instead of failing', async () => {
    const r = await api('GET', '/reports/cash?from=2026-09-01&to=2026-09-01');
    assert.equal(r.status, 200);
    assert.equal(r.json.data.is_empty, true);
    assert.match(r.json.data.empty_message, /^Nihil transaksi/);
  });
});

describe('GET /dashboard/load-projection with FastAPI offline', () => {
  test('falls back to the same-weekday baseline quickly', async () => {
    const r = await api('GET', '/dashboard/load-projection?date=2026-10-13');
    assert.equal(r.status, 200);
    assert.equal(r.json.data.source, 'BASELINE');
    assert.equal(r.json.data.is_fallback, true);
    assert.equal(r.json.data.predicted_orders, 0.5);
    assert.equal(r.json.data.predicted_weight_kg, 1.25);
    assert.ok(r.elapsedMs < 1500, `took ${r.elapsedMs} ms`);
  });

  test('without history the projection is null with a warning', async () => {
    const r = await api('GET', '/dashboard/load-projection?date=2026-08-04');
    assert.equal(r.json.data.source, null);
    assert.equal(r.json.data.predicted_orders, null);
    assert.equal(typeof r.json.data.warning, 'string');
  });
});
