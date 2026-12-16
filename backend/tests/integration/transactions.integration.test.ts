import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Api, bearerFor, customer, prisma, RawRequest, resetDatabase, startApp, TEST_USERS } from './helpers';

let api: Api;
let request: RawRequest;
let close: () => Promise<void>;

before(async () => {
  ({ api, request, close } = await startApp());
});
beforeEach(resetDatabase);
after(async () => {
  await close();
  await prisma.$disconnect();
});

// 3,5 kg Reguler = Rp24.500 -> dibulatkan Rp25.000.
const newOrder = async (n = 1): Promise<{ id: string; order_code: string; total_price: number }> => {
  const r = await api('POST', '/orders', { ...customer(n), clothing_type: 'BIASA', laundry_type: 'REGULER', weight_kg: 3.5 });
  assert.equal(r.status, 201);
  return r.json.data;
};

const pay = (
  orderId: string,
  amount: number,
  payment_method = 'CASH',
  extra: { notes?: string; idempotencyKey?: string; role?: 'OWNER' | 'STAFF' } = {}
) =>
  request('POST', '/transactions', {
    headers: {
      ...bearerFor(extra.role ?? 'OWNER'),
      ...(extra.idempotencyKey !== undefined ? { 'Idempotency-Key': extra.idempotencyKey } : {}),
    },
    body: {
      order_id: orderId,
      payment_method,
      amount,
      ...(extra.notes !== undefined ? { notes: extra.notes } : {}),
    },
  });

describe('POST /transactions', () => {
  test('records partial then final payments and marks the order PAID', async () => {
    const order = await newOrder();

    const first = await pay(order.id, 10000, 'CASH');
    assert.equal(first.status, 201);
    assert.equal(first.json.data.order.payment_status, 'UNPAID');
    assert.equal(first.json.data.order.amount_due, 15000);

    const second = await pay(order.id, 15000, 'QRIS');
    assert.equal(second.status, 201);
    assert.equal(second.json.data.order.payment_status, 'PAID');
    assert.equal(second.json.data.order.amount_due, 0);

    const rows = await prisma.transaction.findMany({ where: { order_id: order.id }, orderBy: { paid_at: 'asc' } });
    assert.deepEqual(rows.map((t) => [t.payment_method, t.amount]), [['CASH', 10000], ['QRIS', 15000]]);
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).payment_status, 'PAID');

    const detail = await api('GET', `/orders/${order.id}`);
    assert.equal(detail.json.data.amount_paid, 25000);
    assert.equal(detail.json.data.transactions.length, 2);
  });

  test('accepts all three payment methods', async () => {
    for (const [n, method] of [[1, 'CASH'], [2, 'QRIS'], [3, 'BCA_TRANSFER']] as const) {
      const order = await newOrder(n);
      const r = await pay(order.id, order.total_price, method);
      assert.equal(r.status, 201, method);
    }
    const grouped = await prisma.transaction.groupBy({ by: ['payment_method'], _count: { _all: true } });
    assert.equal(grouped.length, 3);
  });

  test('rejects overpayment, paid and cancelled orders without writing a payment', async () => {
    const order = await newOrder();
    const over = await pay(order.id, 30000);
    assert.equal(over.status, 422);
    assert.equal(over.json.errors[0].field, 'amount');

    await pay(order.id, 25000);
    assert.equal((await pay(order.id, 1000)).status, 409);

    const cancelled = await newOrder(2);
    await prisma.order.update({ where: { id: cancelled.id }, data: { order_status: 'CANCELLED' } });
    assert.equal((await pay(cancelled.id, 1000)).status, 409);

    assert.equal(await prisma.transaction.count(), 1);
  });

  test('validates input: unknown order 404, bad method / amount 400', async () => {
    const order = await newOrder();
    assert.equal((await pay('6f1c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f', 1000)).status, 404);
    assert.equal((await pay(order.id, 1000, 'GOPAY')).status, 400);
    assert.equal((await pay(order.id, 0)).status, 400);
    assert.equal((await pay(order.id, -5000)).status, 400);
    assert.equal((await api('POST', '/transactions', { payment_method: 'CASH', amount: 1000 })).status, 400);
    assert.equal(await prisma.transaction.count(), 0);
  });

  test('two cashiers paying the full bill at once never double-count cash', async () => {
    const order = await newOrder();
    const results = await Promise.all([pay(order.id, 25000, 'CASH'), pay(order.id, 25000, 'QRIS')]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);

    const sum = await prisma.transaction.aggregate({ where: { order_id: order.id }, _sum: { amount: true }, _count: { _all: true } });
    assert.equal(sum._sum.amount, 25000);
    assert.equal(sum._count._all, 1);
  });

  test('simultaneous valid partial payments all succeed without Idempotency-Key', async () => {
    const order = await newOrder();
    const results = await Promise.all([pay(order.id, 10000, 'CASH'), pay(order.id, 10000, 'QRIS'), pay(order.id, 5000, 'BCA_TRANSFER')]);
    assert.ok(results.every((r) => r.status === 201), JSON.stringify(results.map((r) => [r.status, r.json.message])));
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).payment_status, 'PAID');
  });

  test('rejects malformed Idempotency-Key header with 400', async () => {
    const order = await newOrder();
    for (const bad of ['short', 'bad key!', '']) {
      const r = await pay(order.id, 10000, 'CASH', { idempotencyKey: bad });
      assert.equal(r.status, 400);
    }
    assert.equal(await prisma.transaction.count(), 0);
  });

  test('replays sequential retries for partial and full payments without duplicating cash and blocks payload mismatch with 409', async () => {
    const order = await newOrder();
    const dpKey = 'pos_dp_retry_key_001';

    const first = await pay(order.id, 10000, 'CASH', { idempotencyKey: dpKey, notes: 'DP awal' });
    assert.equal(first.status, 201);
    assert.equal(first.headers.get('idempotency-replayed'), null);
    assert.equal(first.json.data.transaction.idempotency_key, dpKey);

    const replayDp = await pay(order.id, 10000, 'CASH', { idempotencyKey: dpKey });
    assert.equal(replayDp.status, 200);
    assert.equal(replayDp.headers.get('idempotency-replayed'), 'true');
    assert.equal(replayDp.json.data.transaction.id, first.json.data.transaction.id);
    assert.equal(replayDp.json.data.order.amount_paid, 10000);
    assert.equal(replayDp.json.data.order.amount_due, 15000);

    const conflict = await pay(order.id, 15000, 'CASH', { idempotencyKey: dpKey });
    assert.equal(conflict.status, 409);

    const fullKey = 'pos_full_retry_key_002';
    const settle = await pay(order.id, 15000, 'QRIS', { idempotencyKey: fullKey });
    assert.equal(settle.status, 201);
    assert.equal(settle.json.data.order.payment_status, 'PAID');

    const replayFull = await pay(order.id, 15000, 'QRIS', { idempotencyKey: fullKey });
    assert.equal(replayFull.status, 200);
    assert.equal(replayFull.headers.get('idempotency-replayed'), 'true');
    assert.equal(replayFull.json.data.transaction.id, settle.json.data.transaction.id);
    assert.equal(await prisma.transaction.count({ where: { order_id: order.id } }), 2);
  });

  test('handles concurrent double-click with identical Idempotency-Key safely via DB constraint / Serializable retry', async () => {
    const order = await newOrder();
    const key = 'double_click_key_001';

    const results = await Promise.all([
      pay(order.id, 10000, 'CASH', { idempotencyKey: key }),
      pay(order.id, 10000, 'CASH', { idempotencyKey: key }),
    ]);

    assert.deepEqual(results.map((r) => r.status).sort(), [200, 201]);
    const replayed = results.find((r) => r.status === 200)!;
    const created = results.find((r) => r.status === 201)!;
    assert.equal(replayed.headers.get('idempotency-replayed'), 'true');
    assert.equal(replayed.json.data.transaction.id, created.json.data.transaction.id);

    const rows = await prisma.transaction.findMany({ where: { order_id: order.id } });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].amount, 10000);
  });

  test('CORS allows Idempotency-Key header and exposes Idempotency-Replayed header', async () => {
    const order = await newOrder();
    const preflight = await request('OPTIONS', '/transactions', {
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type, Idempotency-Key',
      },
    });
    assert.equal(preflight.status, 204);
    assert.match(preflight.headers.get('access-control-allow-headers') ?? '', /Idempotency-Key/i);

    const created = await request('POST', '/transactions', {
      headers: {
        ...bearerFor('OWNER'),
        Origin: 'http://localhost:5173',
        'Idempotency-Key': 'cors_expose_key_001',
      },
      body: { order_id: order.id, payment_method: 'CASH', amount: 10000 },
    });
    assert.equal(created.status, 201);
    assert.match(created.headers.get('access-control-expose-headers') ?? '', /Idempotency-Replayed/i);
  });
});

describe('GET /transactions', () => {
  test('enforces authentication and allows both STAFF and OWNER', async () => {
    assert.equal((await request('GET', '/transactions')).status, 401);

    const staff = await request('GET', '/transactions', { headers: bearerFor('STAFF') });
    assert.equal(staff.status, 200);
    assert.equal(staff.headers.get('cache-control'), 'no-store');
    assert.deepEqual(staff.json.meta, { page: 1, limit: 20, total: 0, total_pages: 0, total_amount: 0 });
  });

  test('paginates, sorts by paid_at DESC then created_at DESC, filters by method/order/recorder/q/WIB dates/cancelled, and sums meta.total_amount across all pages', async () => {
    const o1 = await newOrder(1);
    const o2 = await newOrder(2);
    const oCancelled = await newOrder(3);

    await pay(o1.id, 10000, 'CASH', { role: 'STAFF', notes: 'DP tunai pelanggan 1' });
    await pay(o1.id, 15000, 'QRIS', { role: 'OWNER', notes: 'Pelunasan QRIS' });
    await pay(o2.id, 25000, 'BCA_TRANSFER', { role: 'STAFF', notes: 'Transfer BCA penuh' });
    await pay(oCancelled.id, 5000, 'CASH', { role: 'OWNER', notes: 'Akan dibatalkan' });

    const allRows = await prisma.transaction.findMany({ orderBy: { created_at: 'asc' } });
    // Timestamp WIB boundary: 2026-12-10T17:15:00Z == 2026-12-11 00:15 WIB
    await prisma.transaction.update({ where: { id: allRows[0].id }, data: { paid_at: new Date('2026-12-10T16:30:00Z') } }); // 2026-12-10 23:30 WIB
    await prisma.transaction.update({ where: { id: allRows[1].id }, data: { paid_at: new Date('2026-12-10T17:15:00Z') } }); // 2026-12-11 00:15 WIB
    await prisma.transaction.update({ where: { id: allRows[2].id }, data: { paid_at: new Date('2026-12-11T10:00:00Z') } }); // 2026-12-11 17:00 WIB
    await prisma.transaction.update({ where: { id: allRows[3].id }, data: { paid_at: new Date('2026-12-12T05:00:00Z') } });
    await prisma.order.update({ where: { id: oCancelled.id }, data: { order_status: 'CANCELLED' } });

    const page1 = await api('GET', '/transactions?page=1&limit=2');
    assert.equal(page1.status, 200);
    assert.equal(page1.json.data.length, 2);
    assert.deepEqual(page1.json.meta, { page: 1, limit: 2, total: 3, total_pages: 2, total_amount: 50000 });
    assert.deepEqual(page1.json.data.map((t: { id: string }) => t.id), [allRows[2].id, allRows[1].id]);
    assert.equal(page1.json.data[0].order.order_code, o2.order_code);
    assert.equal(page1.json.data[0].recorder.id, TEST_USERS.STAFF.id);
    assert.equal('password_hash' in page1.json.data[0].recorder, false);

    const wibDay = await api('GET', '/transactions?from=2026-12-11&to=2026-12-11');
    assert.equal(wibDay.status, 200);
    assert.equal(wibDay.json.meta.total, 2);
    assert.equal(wibDay.json.meta.total_amount, 40000);

    const byMethod = await api('GET', '/transactions?payment_method=QRIS');
    assert.equal(byMethod.json.meta.total, 1);
    assert.equal(byMethod.json.meta.total_amount, 15000);

    const byOrder = await api('GET', `/transactions?order_id=${o1.id}`);
    assert.equal(byOrder.json.meta.total, 2);
    assert.equal(byOrder.json.meta.total_amount, 25000);

    const byRecorder = await api('GET', `/transactions?recorded_by=${TEST_USERS.STAFF.id}`);
    assert.equal(byRecorder.json.meta.total, 2);
    assert.equal(byRecorder.json.meta.total_amount, 35000);

    const searchNotes = await api('GET', '/transactions?q=QRIS');
    assert.equal(searchNotes.json.meta.total, 1);

    const searchCode = await api('GET', `/transactions?q=${encodeURIComponent(o2.order_code)}`);
    assert.equal(searchCode.json.meta.total, 1);
    assert.equal(searchCode.json.data[0].order_id, o2.id);

    const withCancelled = await api('GET', '/transactions?include_cancelled=true');
    assert.equal(withCancelled.json.meta.total, 4);
    assert.equal(withCancelled.json.meta.total_amount, 55000);

    assert.equal((await api('GET', '/transactions?from=2026-12-12&to=2026-12-10')).status, 400);
    assert.equal((await api('GET', '/transactions?from=2025-01-01&to=2026-12-31')).status, 400);
  });
});
