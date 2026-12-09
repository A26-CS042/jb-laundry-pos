import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { UserRole } from '@prisma/client';
import { Api, bearerFor, customer, prisma, RawRequest, resetDatabase, startApp } from './helpers';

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

const UNKNOWN_ID = '6f1c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f';

// 3,5 kg Reguler = Rp24.500 -> dibulatkan Rp25.000.
const newOrder = async (n = 1, overrides: Record<string, unknown> = {}): Promise<{ id: string; total_price: number }> => {
  const r = await api('POST', '/orders', { ...customer(n), clothing_type: 'BIASA', laundry_type: 'REGULER', weight_kg: 3.5, ...overrides });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return r.json.data;
};

const setStatus = (id: string, body: Record<string, unknown>, role: UserRole = 'STAFF') =>
  request('PATCH', `/orders/${id}/status`, { body, headers: bearerFor(role) });

const pay = (orderId: string, amount: number, payment_method = 'CASH') =>
  api('POST', '/transactions', { order_id: orderId, payment_method, amount });

const stored = (id: string) => prisma.order.findUniqueOrThrow({ where: { id }, include: { transactions: true } });

describe('PATCH /orders/:id/status', () => {
  test('a paid order walks RECEIVED -> PROCESSING -> READY -> COMPLETED', async () => {
    const order = await newOrder();
    assert.equal((await pay(order.id, 25000)).status, 201);

    const processing = await setStatus(order.id, { order_status: 'PROCESSING' });
    assert.equal(processing.status, 200);
    assert.equal(processing.json.status, 'success');
    assert.equal(processing.json.data.order_status, 'PROCESSING');
    assert.equal(processing.json.data.amount_paid, 25000);
    assert.deepEqual(processing.json.meta, { changed: true, previous_status: 'RECEIVED' });

    assert.equal((await setStatus(order.id, { order_status: 'READY' })).status, 200);
    const completed = await setStatus(order.id, { order_status: 'COMPLETED' });
    assert.equal(completed.status, 200);
    assert.equal((await stored(order.id)).order_status, 'COMPLETED');
  });

  test('one step back (READY -> PROCESSING -> RECEIVED) undoes a wrong click', async () => {
    const order = await newOrder();
    assert.equal((await setStatus(order.id, { order_status: 'READY' })).status, 200);
    const back = await setStatus(order.id, { order_status: 'PROCESSING', reason: 'salah klik siap' });
    assert.equal(back.status, 200);
    assert.equal(back.json.data.status_reason, 'salah klik siap');
    assert.equal((await setStatus(order.id, { order_status: 'RECEIVED' })).status, 200);

    const row = await stored(order.id);
    assert.equal(row.order_status, 'RECEIVED');
    assert.equal(row.status_reason, null, 'a transition without reason clears the previous reason');
  });

  test('the same status is a 200 no-op that writes nothing', async () => {
    const order = await newOrder();
    await setStatus(order.id, { order_status: 'PROCESSING', reason: 'mulai cuci' });
    const firstRow = await stored(order.id);

    const again = await setStatus(order.id, { order_status: 'PROCESSING', reason: 'klik ganda' });
    assert.equal(again.status, 200);
    assert.deepEqual(again.json.meta, { changed: false, previous_status: 'PROCESSING' });

    const secondRow = await stored(order.id);
    assert.equal(secondRow.status_reason, 'mulai cuci');
    assert.deepEqual(secondRow.updated_at, firstRow.updated_at);
  });

  test('cancelling stores the trimmed reason and makes the order final', async () => {
    const order = await newOrder();
    const cancelled = await setStatus(order.id, { order_status: 'CANCELLED', reason: '  Pelanggan batal  ' });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.json.data.status_reason, 'Pelanggan batal');

    const reopen = await setStatus(order.id, { order_status: 'PROCESSING' });
    assert.equal(reopen.status, 409);
    assert.equal(reopen.json.status, 'error');
    assert.equal((await setStatus(order.id, { order_status: 'CANCELLED' })).status, 200, 'double click stays a no-op');
    assert.equal((await stored(order.id)).order_status, 'CANCELLED');
  });

  test('jumps outside the state machine are rejected with 409 and the allowed targets', async () => {
    const order = await newOrder();
    await pay(order.id, 25000);
    const skip = await setStatus(order.id, { order_status: 'COMPLETED' });
    assert.equal(skip.status, 409);
    assert.equal(skip.json.errors[0].field, 'order_status');
    assert.equal((await stored(order.id)).order_status, 'RECEIVED');
  });

  test('an order with any payment cannot be cancelled and its cash stays recorded', async () => {
    const order = await newOrder();
    await pay(order.id, 10000);
    const r = await setStatus(order.id, { order_status: 'CANCELLED', reason: 'pelanggan batal' });
    assert.equal(r.status, 409);
    assert.match(r.json.message, /Rp10\.000/);

    const row = await stored(order.id);
    assert.equal(row.order_status, 'RECEIVED');
    assert.equal(row.status_reason, null);
    assert.equal(row.transactions.length, 1);
  });

  test('completion needs PAID; only the owner may complete an unpaid order', async () => {
    const order = await newOrder();
    await setStatus(order.id, { order_status: 'READY' });

    assert.equal((await setStatus(order.id, { order_status: 'COMPLETED' })).status, 409);
    const staffOverride = await setStatus(order.id, { order_status: 'COMPLETED', allow_unpaid_completion: true }, 'STAFF');
    assert.equal(staffOverride.status, 403);
    assert.equal((await stored(order.id)).order_status, 'READY');

    const ownerOverride = await setStatus(
      order.id,
      { order_status: 'COMPLETED', allow_unpaid_completion: true, reason: 'bayar saat ambil berikutnya' },
      'OWNER'
    );
    assert.equal(ownerOverride.status, 200);
    const row = await stored(order.id);
    assert.equal(row.order_status, 'COMPLETED');
    assert.equal(row.payment_status, 'UNPAID');
  });

  test('anonymous 401, unknown order 404, invalid id or body 400', async () => {
    const order = await newOrder();
    const anonymous = await request('PATCH', `/orders/${order.id}/status`, { body: { order_status: 'READY' } });
    assert.equal(anonymous.status, 401);
    assert.equal((await setStatus(UNKNOWN_ID, { order_status: 'READY' })).status, 404);
    assert.equal((await setStatus('bukan-uuid', { order_status: 'READY' })).status, 400);

    for (const body of [{}, { order_status: 'DONE' }, { order_status: 'CANCELLED', reason: 'x'.repeat(256) }]) {
      const r = await setStatus(order.id, body);
      assert.equal(r.status, 400, JSON.stringify(body));
      assert.ok(Array.isArray(r.json.errors));
    }
    assert.equal((await stored(order.id)).order_status, 'RECEIVED');
  });

  test('a cancel racing a full payment never leaves a cancelled order with cash', async () => {
    for (let n = 1; n <= 5; n += 1) {
      const order = await newOrder(n);
      const [cancel, payment] = await Promise.all([
        setStatus(order.id, { order_status: 'CANCELLED' }),
        pay(order.id, order.total_price),
      ]);
      const row = await stored(order.id);
      const cash = row.transactions.reduce((total, t) => total + t.amount, 0);
      const outcome = JSON.stringify({ cancel: cancel.status, payment: payment.status, status: row.order_status, cash });

      if (row.order_status === 'CANCELLED') {
        assert.equal(cancel.status, 200, outcome);
        assert.equal(payment.status, 409, outcome);
        assert.equal(cash, 0, outcome);
      } else {
        assert.equal(payment.status, 201, outcome);
        assert.equal(cancel.status, 409, outcome);
        assert.equal(cash, order.total_price, outcome);
        assert.equal(row.payment_status, 'PAID', outcome);
      }
    }
  });
});

describe('WhatsApp text follows the order status', () => {
  test('READY walk-in orders say ready for pickup and drop the estimate', async () => {
    const order = await newOrder();
    await setStatus(order.id, { order_status: 'READY' });
    const r = await api('GET', `/orders/${order.id}/whatsapp-link`);
    assert.equal(r.status, 200);
    assert.ok(r.json.data.text.includes('Status pesanan: Siap diambil'));
    assert.ok(!r.json.data.text.includes('Estimasi selesai'));
  });

  test('READY WhatsApp orders say ready for delivery', async () => {
    const order = await newOrder(2, { order_source: 'WHATSAPP' });
    await setStatus(order.id, { order_status: 'READY' });
    const r = await api('GET', `/orders/${order.id}/whatsapp-link`);
    assert.ok(r.json.data.text.includes('Status pesanan: Siap diantar'));
  });
});
