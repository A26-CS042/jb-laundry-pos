import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import { addDays, startOfBusinessDay, toBusinessDateString } from '../../src/utils/dateRange';
import { generateTrackingCode } from '../../src/utils/orderCode';
import { Api, bearerFor, CHURN_OK, createFastApiStub, prisma, RawRequest, resetDatabase, startApp, STUB_SLOW_MS } from './helpers';

// FASTAPI_TIMEOUT_MS = 500 ms (diset oleh run.ts); stub "slow" menjawab setelah 1500 ms.
const OFFLINE_BUDGET_MS = 1000;
const HOUR_MS = 3_600_000;

let api: Api;
let request: RawRequest;
let close: () => Promise<void>;
const stub = createFastApiStub();

before(async () => {
  await stub.start();
  ({ api, request, close } = await startApp());
});
beforeEach(async () => {
  await resetDatabase();
  stub.setMode('ok');
  stub.calls.length = 0;
});
after(async () => {
  await close();
  await stub.stop();
  await prisma.$disconnect();
});

const phone = (n: number): string => `0812${String(n).padStart(8, '0')}`;
const churnCalls = () => stub.calls.filter((c) => c.path === '/api/v1/predict-churn');
const today = (): string => toBusinessDateString(new Date());

let seq = 0;
type SeedOrder = Partial<Omit<Prisma.OrderUncheckedCreateInput, 'weight_kg'>> & {
  phone: string;
  daysAgo: number;
  hourWib?: number;
  weight_kg?: number;
};

/** Order sintetis langsung ke database agar tanggal dibuat bisa diatur mundur. */
const seedOrder = async ({ phone: customerPhone, daysAgo, hourWib = 10, weight_kg = 3, ...overrides }: SeedOrder) => {
  seq += 1;
  return prisma.order.create({
    data: {
      order_code: `TST-CUST-${String(seq).padStart(5, '0')}`,
      tracking_code: generateTrackingCode(),
      customer_name: 'Pelanggan Demo',
      customer_phone: customerPhone,
      clothing_type: 'BIASA',
      laundry_type: 'REGULER',
      additional_service: 'TIDAK_ADA',
      total_price: 21000,
      order_status: 'COMPLETED',
      created_at: new Date(startOfBusinessDay(addDays(today(), -daysAgo)).getTime() + hourWib * HOUR_MS),
      ...overrides,
      weight_kg: new Prisma.Decimal(weight_kg),
    },
  });
};

describe('GET /customers', () => {
  const seedDirectory = async () => {
    await seedOrder({ phone: phone(1), customer_name: 'Pelanggan Demo 1', daysAgo: 10, total_price: 21000 });
    await seedOrder({ phone: phone(1), customer_name: 'Pelanggan Demo Satu', daysAgo: 2, total_price: 30000 });
    await seedOrder({ phone: phone(1), customer_name: 'Pelanggan Demo 1', daysAgo: 1, total_price: 99000, order_status: 'CANCELLED' });
    await seedOrder({ phone: phone(2), customer_name: 'Pelanggan Demo 2', daysAgo: 5, total_price: 50000 });
    await seedOrder({ phone: phone(3), customer_name: 'Pelanggan Demo 3', daysAgo: 3, order_status: 'CANCELLED' });
  };

  test('aggregates non-cancelled orders per canonical phone with the latest name', async () => {
    await seedDirectory();
    const r = await api('GET', '/customers');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.deepEqual(r.json.meta, { page: 1, limit: 20, total: 2, total_pages: 1 });
    assert.deepEqual(
      r.json.data.map((c: { customer_phone: string }) => c.customer_phone),
      [phone(1), phone(2)]
    );

    const first = r.json.data[0];
    assert.equal(first.customer_name, 'Pelanggan Demo Satu');
    assert.equal(first.order_count, 2);
    assert.equal(first.total_spent, 51000);
    assert.equal(first.customer_phone_masked, '0812****0001');
    assert.equal(first.wa_number, '6281200000001');
    assert.ok(Date.parse(first.first_order_at) < Date.parse(first.last_order_at));
  });

  test('sorts and paginates', async () => {
    await seedDirectory();
    const desc = await api('GET', '/customers?sort_by=total_spent');
    assert.deepEqual(desc.json.data.map((c: { total_spent: number }) => c.total_spent), [51000, 50000]);
    const asc = await api('GET', '/customers?sort_by=order_count&sort_order=asc');
    assert.deepEqual(asc.json.data.map((c: { order_count: number }) => c.order_count), [1, 2]);

    const page2 = await api('GET', '/customers?page=2&limit=1');
    assert.equal(page2.json.data.length, 1);
    assert.equal(page2.json.data[0].customer_phone, phone(2));
    assert.deepEqual(page2.json.meta, { page: 2, limit: 1, total: 2, total_pages: 2 });
  });

  test('search matches any recorded name spelling and 62-prefixed phone input; LIKE wildcards are literal', async () => {
    await seedDirectory();
    const byOldName = await api('GET', `/customers?search=${encodeURIComponent('demo 1')}`);
    assert.deepEqual(byOldName.json.data.map((c: { customer_phone: string }) => c.customer_phone), [phone(1)]);

    const byPhone = await api('GET', `/customers?search=${encodeURIComponent('+6281200000002')}`);
    assert.deepEqual(byPhone.json.data.map((c: { customer_phone: string }) => c.customer_phone), [phone(2)]);

    const wildcard = await api('GET', `/customers?search=${encodeURIComponent('%')}`);
    assert.equal(wildcard.status, 200);
    assert.equal(wildcard.json.meta.total, 0);
  });

  test('empty database returns an empty page', async () => {
    const r = await api('GET', '/customers');
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.data, []);
    assert.deepEqual(r.json.meta, { page: 1, limit: 20, total: 0, total_pages: 0 });
  });

  test('rejects invalid query and anonymous access; STAFF may read the directory', async () => {
    assert.equal((await api('GET', '/customers?limit=101')).status, 400);
    assert.equal((await api('GET', '/customers?sort_by=customer_name')).status, 400);
    assert.equal((await request('GET', '/customers')).status, 401);
    assert.equal((await request('GET', '/customers', { headers: bearerFor('STAFF') })).status, 200);
  });
});

describe('GET /customers/:phone/churn-risk', () => {
  const churnRiskFor = (raw: string, role: 'OWNER' | 'STAFF' = 'STAFF') =>
    request('GET', `/customers/${encodeURIComponent(raw)}/churn-risk`, { headers: bearerFor(role) });

  test('new customer (no non-cancelled orders) returns is_new_customer without calling FastAPI', async () => {
    const fresh = await churnRiskFor('+6281200000009');
    assert.equal(fresh.status, 200);
    assert.equal(fresh.headers.get('cache-control'), 'no-store');
    assert.equal(fresh.json.data.customer_phone, phone(9));
    assert.equal(fresh.json.data.is_new_customer, true);
    assert.equal(fresh.json.data.rfm, null);
    assert.equal(fresh.json.data.prediction, null);
    assert.equal(fresh.json.meta.is_fallback, false);

    await seedOrder({ phone: phone(8), daysAgo: 3, order_status: 'CANCELLED' });
    const cancelledOnly = await churnRiskFor(phone(8));
    assert.equal(cancelledOnly.json.data.is_new_customer, true);
    assert.equal(churnCalls().length, 0);
  });

  test('aggregates the 11 RFM features from PostgreSQL and forwards them to FastAPI', async () => {
    const p = phone(4);
    await seedOrder({ phone: p, daysAgo: 20, hourWib: 9, weight_kg: 3, total_price: 21000 });
    await seedOrder({ phone: p, daysAgo: 20, hourWib: 15, clothing_type: 'SATUAN', weight_kg: 0, total_price: 45000 });
    await seedOrder({ phone: p, daysAgo: 10, laundry_type: 'KHUSUS', additional_service: 'SETRIKA_EXPRESS', weight_kg: 2.5, total_price: 17500 });
    await seedOrder({
      phone: p,
      daysAgo: 4,
      customer_name: 'Pelanggan Demo Empat',
      laundry_type: 'EXPRESS',
      additional_service: 'TREATMENT',
      weight_kg: 4.5,
      total_price: 50000,
    });
    await seedOrder({ phone: p, daysAgo: 1, laundry_type: 'KILAT', total_price: 99000, order_status: 'CANCELLED' });

    const r = await churnRiskFor('6281200000004');
    assert.equal(r.status, 200);
    const expectedRfm = {
      frequency: 4,
      total_belanja_rp: 133500,
      rata_belanja_rp: 33375,
      total_berat_kg: 10,
      rata_berat_kg: 2.5,
      rasio_express_kilat: 0.25,
      rasio_satuan: 0.25,
      freq_layanan_tambahan: 2,
      rata_jeda_hari: 8,
      recency_hari: 4,
      tenure_hari: 16,
    };
    assert.deepEqual(r.json.data.rfm, expectedRfm);
    assert.deepEqual(churnCalls().map((c) => c.body), [expectedRfm]);
    assert.equal(r.json.data.customer_name, 'Pelanggan Demo Empat');
    assert.equal(r.json.data.order_count, 4);
    assert.equal(r.json.data.is_new_customer, false);
    assert.equal(r.json.data.wa_number, '6281200000004');
    assert.deepEqual(r.json.data.prediction, {
      is_churn: CHURN_OK.is_churn,
      churn_probability: CHURN_OK.churn_probability,
      risk_level: CHURN_OK.risk_level,
      recommended_action: CHURN_OK.recommended_action,
      is_fallback: false,
    });
    assert.equal(r.json.meta.as_of, today());
  });

  test('FastAPI error or timeout falls back to the local heuristic', async () => {
    await seedOrder({ phone: phone(5), daysAgo: 40 });

    stub.setMode('error');
    const failed = await churnRiskFor(phone(5));
    assert.equal(failed.status, 200);
    assert.equal(failed.json.meta.is_fallback, true);
    assert.equal(failed.json.data.prediction.is_fallback, true);
    assert.equal(failed.json.data.prediction.risk_level, 'HIGH');

    stub.setMode('slow');
    const slow = await churnRiskFor(phone(5));
    assert.equal(slow.status, 200);
    assert.equal(slow.json.data.prediction.is_fallback, true);
    assert.ok(slow.elapsedMs < STUB_SLOW_MS, `respons ${slow.elapsedMs} ms seharusnya tidak menunggu FastAPI lambat`);
  });

  test('rejects invalid phone and anonymous access', async () => {
    assert.equal((await churnRiskFor('12345')).status, 400);
    assert.equal((await churnRiskFor('0812-0000-0001')).status, 400);
    assert.equal((await request('GET', `/customers/${phone(1)}/churn-risk`)).status, 401);
  });
});

describe('GET /customers/churn-risk', () => {
  // Pelanggan ke-i terakhir datang i hari lalu, jadi urutan prioritas = nomor terbesar dulu.
  const seedCandidates = async (count: number) => {
    for (let i = 1; i <= count; i += 1) {
      await seedOrder({ phone: phone(i), customer_name: `Pelanggan Demo ${i}`, daysAgo: i, total_price: 20000 + i * 100 });
    }
  };
  const phonesOf = (r: { json: { data: Array<{ customer_phone: string }> } }) => r.json.data.map((c) => c.customer_phone);

  test('evaluates at most 20 candidates ordered by recency and slices to limit (default 10)', async () => {
    await seedCandidates(25);
    const r = await api('GET', '/customers/churn-risk');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(r.json.data.length, 10);
    assert.deepEqual(phonesOf(r), Array.from({ length: 10 }, (_, i) => phone(25 - i)));
    assert.equal(churnCalls().length, 20);
    assert.deepEqual(
      { ...r.json.meta, as_of: undefined },
      {
        as_of: undefined,
        timezone: 'Asia/Jakarta',
        limit: 10,
        min_recency_days: 0,
        risk_level: null,
        total_candidates: 25,
        evaluated_candidates: 20,
        fallback_count: 0,
        deadline_exceeded: false,
        circuit_open: false,
        is_fallback: false,
      }
    );

    const top = r.json.data[0];
    assert.equal(top.customer_phone_masked, '0812****0025');
    assert.equal(top.wa_number, '6281200000025');
    assert.equal(top.rfm.recency_hari, 25);
    assert.equal(top.prediction.risk_level, 'HIGH');
  });

  test('limit is capped at 20', async () => {
    await seedCandidates(22);
    const max = await api('GET', '/customers/churn-risk?limit=20');
    assert.equal(max.json.data.length, 20);
    assert.equal((await api('GET', '/customers/churn-risk?limit=21')).status, 400);
  });

  test('min_recency_days and risk_level filter the candidates', async () => {
    await seedCandidates(25);
    const stale = await api('GET', '/customers/churn-risk?min_recency_days=20');
    assert.equal(stale.json.meta.total_candidates, 6);
    assert.equal(stale.json.meta.evaluated_candidates, 6);
    assert.deepEqual(phonesOf(stale), [25, 24, 23, 22, 21, 20].map(phone));

    // Stub FastAPI selalu menjawab HIGH.
    const low = await api('GET', '/customers/churn-risk?risk_level=LOW');
    assert.deepEqual(low.json.data, []);
    assert.equal(low.json.meta.evaluated_candidates, 20);
    const high = await api('GET', '/customers/churn-risk?risk_level=HIGH&limit=5');
    assert.equal(high.json.data.length, 5);
  });

  test('FastAPI offline: circuit opens, every candidate uses the fallback, response stays fast', async () => {
    await seedCandidates(25);
    await stub.stop();
    try {
      const r = await api('GET', '/customers/churn-risk?risk_level=HIGH');
      assert.equal(r.status, 200);
      assert.ok(r.elapsedMs < OFFLINE_BUDGET_MS, `respons ${r.elapsedMs} ms`);
      assert.equal(r.json.meta.circuit_open, true);
      assert.equal(r.json.meta.fallback_count, 20);
      assert.equal(r.json.meta.is_fallback, true);
      // Heuristik fallback: recency >= 21 hari dengan frekuensi <= 2 -> HIGH.
      assert.deepEqual(phonesOf(r), [25, 24, 23, 22, 21].map(phone));
      assert.ok(r.json.data.every((c: { prediction: { is_fallback: boolean } }) => c.prediction.is_fallback));
    } finally {
      await stub.start();
    }
  });

  test('FastAPI timeout: stops after the first wave instead of waiting for every candidate', async () => {
    await seedCandidates(20);
    stub.setMode('slow');
    const r = await api('GET', '/customers/churn-risk?limit=20');
    assert.equal(r.status, 200);
    assert.ok(r.elapsedMs < STUB_SLOW_MS, `respons ${r.elapsedMs} ms seharusnya tidak menunggu FastAPI lambat`);
    assert.ok(churnCalls().length <= 5, `FastAPI dipanggil ${churnCalls().length} kali`);
    assert.equal(r.json.meta.circuit_open, true);
    assert.equal(r.json.meta.fallback_count, 20);
    assert.equal(r.json.data.length, 20);
  });

  test('empty database returns an empty list without calling FastAPI', async () => {
    const r = await api('GET', '/customers/churn-risk');
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.data, []);
    assert.equal(r.json.meta.total_candidates, 0);
    assert.equal(r.json.meta.evaluated_candidates, 0);
    assert.equal(churnCalls().length, 0);
  });

  test('OWNER only', async () => {
    assert.equal((await request('GET', '/customers/churn-risk')).status, 401);
    assert.equal((await request('GET', '/customers/churn-risk', { headers: bearerFor('STAFF') })).status, 403);
  });
});
