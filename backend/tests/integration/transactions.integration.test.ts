import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Api, customer, prisma, resetDatabase, startApp } from './helpers';

let api: Api;
let close: () => Promise<void>;

before(async () => {
  ({ api, close } = await startApp());
});
beforeEach(resetDatabase);
after(async () => {
  await close();
  await prisma.$disconnect();
});

// 3,5 kg Reguler = Rp24.500 -> dibulatkan Rp25.000.
const newOrder = async (n = 1): Promise<{ id: string; total_price: number }> => {
  const r = await api('POST', '/orders', { ...customer(n), clothing_type: 'BIASA', laundry_type: 'REGULER', weight_kg: 3.5 });
  assert.equal(r.status, 201);
  return r.json.data;
};

const pay = (orderId: string, amount: number, payment_method = 'CASH') =>
  api('POST', '/transactions', { order_id: orderId, payment_method, amount });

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

  test('simultaneous valid partial payments all succeed', async () => {
    const order = await newOrder();
    const results = await Promise.all([pay(order.id, 10000, 'CASH'), pay(order.id, 10000, 'QRIS'), pay(order.id, 5000, 'BCA_TRANSFER')]);
    assert.ok(results.every((r) => r.status === 201), JSON.stringify(results.map((r) => [r.status, r.json.message])));
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).payment_status, 'PAID');
  });
});
