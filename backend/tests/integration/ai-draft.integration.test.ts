import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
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

describe('Cuci Saja / Cuci Kering (REGULER + LAINNYA) end-to-end pricing', () => {
  test('calculates Rp5.000/kg default, 48h SLA, respects Owner edits, and prints cleanly on receipt', async () => {
    const res = await api('POST', '/orders', {
      ...customer(1),
      clothing_type: 'BIASA',
      laundry_type: 'REGULER',
      additional_service: 'LAINNYA',
      weight_kg: 3.5,
    });
    assert.equal(res.status, 201);
    assert.equal(res.json.data.price_per_kg, 5000);
    assert.equal(res.json.data.kiloan_subtotal, 18000); // 3.5 * 5000 = 17.500 -> NEAREST half-up 18.000
    assert.equal(res.json.data.additional_fee, 0);
    assert.equal(res.json.data.total_price, 18000);

    const createdAt = new Date(res.json.data.created_at).getTime();
    const estAt = new Date(res.json.data.estimated_completion_at).getTime();
    assert.equal(Math.round((estAt - createdAt) / 3_600_000), 48);

    const wa = await api('GET', `/orders/${res.json.data.id}/whatsapp-link`);
    assert.equal(wa.status, 200);
    assert.match(wa.json.data.text, /Cuci Kering \/ Cuci Saja/);
    assert.doesNotMatch(wa.json.data.text, /Tambahan:/);

    const lainnya = await prisma.service.findUniqueOrThrow({
      where: { dimension_code: { dimension: 'ADDITIONAL_SERVICE', code: 'LAINNYA' } },
    });
    const updated = await api('PATCH', `/services/${lainnya.id}`, { price: 5500 });
    assert.equal(updated.status, 200);

    const afterEdit = await api('POST', '/orders', {
      ...customer(2),
      clothing_type: 'BIASA',
      laundry_type: 'REGULER',
      additional_service: 'LAINNYA',
      weight_kg: 3,
    });
    assert.equal(afterEdit.status, 201);
    assert.equal(afterEdit.json.data.price_per_kg, 5500);
    assert.equal(afterEdit.json.data.total_price, 17000); // 3 * 5500 = 16.500 -> 17.000
  });
});

describe('POST /ai/draft-message', () => {
  test('enforces authentication and allows STAFF and OWNER with Cache-Control: no-store', async () => {
    assert.equal(
      (
        await request('POST', '/ai/draft-message', {
          body: {
            customer_name: 'Pelanggan Uji',
            service_name: 'Cuci Komplit Reguler',
            total_price: 21000,
            estimated_completion: '17 Des 2026, 17.00 WIB',
          },
        })
      ).status,
      401
    );

    const staff = await request('POST', '/ai/draft-message', {
      headers: bearerFor('STAFF'),
      body: {
        customer_name: 'Pelanggan Uji',
        service_name: 'Cuci Komplit Reguler',
        total_price: 21000,
        estimated_completion: '17 Des 2026, 17.00 WIB',
        customer_phone: '081200000001',
      },
    });
    assert.equal(staff.status, 200);
    assert.equal(staff.headers.get('cache-control'), 'no-store');
    assert.equal(staff.json.data.context, 'ORDER_CONFIRMATION');
    assert.ok(staff.json.data.draft_text.length > 20);
    assert.ok(staff.json.data.wa_link.startsWith('https://wa.me/6281200000001?text='));
  });

  test('hydrates order_id contexts (ORDER_CONFIRMATION, READY_PICKUP, PAYMENT_REMINDER) and returns 404 for unknown order', async () => {
    const order = await api('POST', '/orders', {
      ...customer(1),
      clothing_type: 'BIASA',
      laundry_type: 'REGULER',
      additional_service: 'TIDAK_ADA',
      weight_kg: 3,
    });
    assert.equal(order.status, 201);
    const orderId = order.json.data.id;

    await api('POST', '/transactions', {
      order_id: orderId,
      payment_method: 'CASH',
      amount: 10000,
    });

    const confirm = await api('POST', '/ai/draft-message', {
      context: 'ORDER_CONFIRMATION',
      order_id: orderId,
    });
    assert.equal(confirm.status, 200);
    assert.equal(confirm.json.data.order_id, orderId);
    assert.equal(confirm.json.data.order_code, order.json.data.order_code);
    assert.ok(confirm.json.data.draft_text.includes(confirm.json.data.receipt_url));

    const ready = await api('POST', '/ai/draft-message', {
      context: 'READY_PICKUP',
      order_id: orderId,
    });
    assert.equal(ready.status, 200);
    assert.equal(ready.json.data.source, 'LOCAL_TEMPLATE');
    assert.match(ready.json.data.draft_text, /siap diambil/);
    assert.match(ready.json.data.draft_text, /11\.000/);

    const reminder = await api('POST', '/ai/draft-message', {
      context: 'PAYMENT_REMINDER',
      order_id: orderId,
    });
    assert.equal(reminder.status, 200);
    assert.match(reminder.json.data.draft_text, /11\.000/);

    const notFound = await api('POST', '/ai/draft-message', {
      context: 'ORDER_CONFIRMATION',
      order_id: '00000000-0000-4000-8000-999999999999',
    });
    assert.equal(notFound.status, 404);
  });

  test('hydrates CHURN_WINBACK from latest non-cancelled customer order', async () => {
    await api('POST', '/orders', {
      ...customer(5),
      clothing_type: 'BIASA',
      laundry_type: 'REGULER',
      additional_service: 'TIDAK_ADA',
      weight_kg: 2,
    });

    const winback = await api('POST', '/ai/draft-message', {
      context: 'CHURN_WINBACK',
      customer_phone: customer(5).customer_phone,
    });
    assert.equal(winback.status, 200);
    assert.equal(winback.json.data.context, 'CHURN_WINBACK');
    assert.equal(winback.json.data.source, 'LOCAL_TEMPLATE');
    assert.match(winback.json.data.draft_text, /Pelanggan Demo 5/);
    assert.ok(winback.json.data.wa_link.startsWith('https://wa.me/62'));
  });
});
