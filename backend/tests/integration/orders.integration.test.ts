import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Api, customer, prisma, resetDatabase, startApp, TEST_USERS } from './helpers';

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

const biasa = (overrides: Record<string, unknown> = {}) => ({
  ...customer(1),
  clothing_type: 'BIASA',
  laundry_type: 'REGULER',
  weight_kg: 3.5,
  ...overrides,
});

describe('gateway', () => {
  test('GET /health returns the standard envelope', async () => {
    const r = await api('GET', '/health');
    assert.equal(r.status, 200);
    assert.equal(r.json.status, 'success');
    assert.equal(r.json.data.service, 'JB Laundry Backend Gateway');
  });

  test('unknown route returns a 404 error envelope', async () => {
    const r = await api('GET', '/tidak-ada');
    assert.equal(r.status, 404);
    assert.equal(r.json.status, 'error');
  });

  test('malformed JSON body returns 400, not 500', async () => {
    const r = await api('POST', '/orders', undefined, '{"customer_name": ');
    assert.equal(r.status, 400);
    assert.equal(r.json.status, 'error');
  });
});

describe('GET /services and pricing configuration', () => {
  test('returns active tariffs and the rounding rule from the database', async () => {
    const r = await api('GET', '/services');
    assert.equal(r.status, 200);
    assert.equal(r.json.data.laundry_types.length, 4);
    assert.equal(r.json.data.additional_services.length, 6);
    assert.deepEqual(r.json.data.rounding, { mode: 'NEAREST', unit: 1000 });
  });

  test('missing rounding settings block pricing with a clear 500 and no row is written', async () => {
    await prisma.setting.deleteMany();
    assert.equal((await api('GET', '/services')).status, 500);
    const r = await api('POST', '/orders', biasa());
    assert.equal(r.status, 500);
    assert.match(r.json.message, /pembulatan/);
    assert.equal(await prisma.order.count(), 0);
  });

  test('an inactive tariff is rejected with 422', async () => {
    await prisma.service.update({
      where: { dimension_code: { dimension: 'LAUNDRY_TYPE', code: 'KILAT' } },
      data: { is_active: false },
    });
    const r = await api('POST', '/orders', biasa({ laundry_type: 'KILAT' }));
    assert.equal(r.status, 422);
    assert.equal(r.json.errors[0].field, 'laundry_type');
    assert.equal(await prisma.order.count(), 0);
  });

  test('FLOOR rounding from the settings table is applied', async () => {
    await prisma.setting.update({ where: { key: 'price_rounding_mode' }, data: { value: 'FLOOR' } });
    const r = await api('POST', '/orders', biasa());
    assert.equal(r.status, 201);
    assert.equal(r.json.data.total_price, 24000);
  });
});

describe('POST /orders', () => {
  test('persists a kiloan order with its price snapshot', async () => {
    const r = await api('POST', '/orders', biasa({ additional_service: 'TREATMENT', pickup_address: 'Alamat Demo 1', notes: 'pisahkan kemeja putih' }));
    assert.equal(r.status, 201);
    assert.match(r.json.data.order_code, /^JBL-\d{8}-001$/);

    const row = await prisma.order.findUniqueOrThrow({ where: { id: r.json.data.id } });
    assert.equal(Number(row.weight_kg), 3.5);
    assert.equal(row.price_per_kg, 7000);
    assert.equal(row.kiloan_subtotal, 25000);
    assert.equal(row.additional_fee, 10000);
    assert.equal(row.total_price, 35000);
    assert.equal(row.payment_status, 'UNPAID');
    assert.equal(row.pickup_address, 'Alamat Demo 1');
    assert.equal(row.created_by, TEST_USERS.OWNER.id);
  });

  test('computes totals for every clothing / laundry combination', async () => {
    const cases: Array<[Record<string, unknown>, number]> = [
      [biasa({ laundry_type: 'EXPRESS', weight_kg: 2 }), 20000],
      [biasa({ laundry_type: 'KILAT', weight_kg: 2, additional_service: 'TREATMENT' }), 34000],
      [biasa({ laundry_type: 'KHUSUS', additional_service: 'SETRIKA_EXPRESS', weight_kg: 4 }), 32000],
      [{ ...customer(2), clothing_type: 'SATUAN', laundry_type: 'REGULER', satuan_price: 35000 }, 35000],
      [{ ...customer(3), clothing_type: 'BIASA_SATUAN', laundry_type: 'EXPRESS', weight_kg: 2.5, satuan_price: 15000 }, 40000],
    ];
    for (const [payload, expected] of cases) {
      const r = await api('POST', '/orders', payload);
      assert.equal(r.status, 201, JSON.stringify(r.json));
      assert.equal(r.json.data.total_price, expected, JSON.stringify(payload));
    }
    assert.equal(await prisma.order.count(), cases.length);
  });

  test('rejects invalid input with 400 and writes nothing', async () => {
    const invalid: Array<[Record<string, unknown>, string]> = [
      [biasa({ weight_kg: undefined }), 'weight_kg'],
      [biasa({ weight_kg: 0 }), 'weight_kg'],
      [biasa({ weight_kg: -3 }), 'weight_kg'],
      [biasa({ weight_kg: 1000 }), 'weight_kg'],
      [biasa({ laundry_type: 'CKR' }), 'laundry_type'],
      [biasa({ clothing_type: 'KILOAN' }), 'clothing_type'],
      [biasa({ laundry_type: 'KHUSUS' }), 'additional_service'],
      [biasa({ satuan_price: 5000 }), 'satuan_price'],
      [{ ...customer(1), clothing_type: 'SATUAN', laundry_type: 'REGULER' }, 'satuan_price'],
      [{ ...customer(1), clothing_type: 'SATUAN', laundry_type: 'REGULER', satuan_price: 0 }, 'satuan_price'],
      [biasa({ customer_phone: '12345' }), 'customer_phone'],
      [biasa({ customer_name: '' }), 'customer_name'],
    ];
    for (const [payload, field] of invalid) {
      const r = await api('POST', '/orders', payload);
      assert.equal(r.status, 400, `${field}: ${JSON.stringify(r.json)}`);
      assert.ok(r.json.errors.some((e: { field: string }) => e.field === field), `${field}: ${JSON.stringify(r.json.errors)}`);
    }
    assert.equal(await prisma.order.count(), 0);
  });

  test('a weight that rounds to Rp0 is rejected with 422', async () => {
    const r = await api('POST', '/orders', biasa({ weight_kg: 0.05 }));
    assert.equal(r.status, 422);
    assert.equal(await prisma.order.count(), 0);
  });

  test('changing a tariff later does not change an existing order', async () => {
    const created = await api('POST', '/orders', biasa());
    await prisma.service.update({
      where: { dimension_code: { dimension: 'LAUNDRY_TYPE', code: 'REGULER' } },
      data: { price: 9000 },
    });
    const detail = await api('GET', `/orders/${created.json.data.id}`);
    assert.equal(detail.json.data.price_per_kg, 7000);
    assert.equal(detail.json.data.total_price, 25000);
  });

  test('parallel creates get unique sequential order codes', async () => {
    const results = await Promise.all([1, 2, 3, 4, 5].map((n) => api('POST', '/orders', biasa(customer(n)))));
    assert.ok(results.every((r) => r.status === 201));
    const codes = results.map((r) => r.json.data.order_code).sort();
    assert.equal(new Set(codes).size, 5);
    assert.deepEqual(codes.map((c: string) => c.slice(-3)), ['001', '002', '003', '004', '005']);
  });
});

describe('GET /orders and GET /orders/:id', () => {
  test('empty state returns 200 with an empty list', async () => {
    const r = await api('GET', '/orders');
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.data, []);
    assert.equal(r.json.meta.total, 0);
  });

  test('paginates newest first and filters by payment status', async () => {
    for (let n = 1; n <= 5; n += 1) await api('POST', '/orders', biasa(customer(n)));
    const page2 = await api('GET', '/orders?page=2&limit=2');
    assert.equal(page2.json.data.length, 2);
    assert.deepEqual(page2.json.meta, { page: 2, limit: 2, total: 5, total_pages: 3 });
    const all = await api('GET', '/orders');
    assert.equal(all.json.data[0].customer_name, 'Pelanggan Demo 5');
    assert.equal((await api('GET', '/orders?payment_status=PAID')).json.data.length, 0);
    assert.equal((await api('GET', '/orders?limit=500')).status, 400);
  });

  test('detail returns 404 for an unknown id and 400 for a non-UUID', async () => {
    assert.equal((await api('GET', '/orders/6f1c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f')).status, 404);
    assert.equal((await api('GET', '/orders/bukan-uuid')).status, 400);
  });
});

describe('receipt and wa.me link', () => {
  test('public receipt masks the phone and leaves out private fields', async () => {
    const created = await api('POST', '/orders', biasa({ pickup_address: 'Alamat Demo 1', notes: 'catatan internal' }));
    const r = await api('GET', `/orders/${created.json.data.id}/receipt`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(r.json.data.customer_phone_masked, '0812****0001');
    const raw = JSON.stringify(r.json);
    for (const secret of ['081200000001', 'Alamat Demo', 'catatan internal']) assert.ok(!raw.includes(secret), secret);
  });

  test('wa.me link uses the full number and an encoded message', async () => {
    const created = await api('POST', '/orders', biasa());
    const r = await api('GET', `/orders/${created.json.data.id}/whatsapp-link`);
    assert.equal(r.status, 200);
    assert.equal(r.json.data.wa_number, '6281200000001');
    assert.equal(new URL(r.json.data.url).searchParams.get('text'), r.json.data.text);
    assert.ok(r.json.data.text.includes('Total: Rp25.000'));
  });

  test('unknown order returns 404 on both endpoints', async () => {
    const id = '6f1c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f';
    assert.equal((await api('GET', `/orders/${id}/receipt`)).status, 404);
    assert.equal((await api('GET', `/orders/${id}/whatsapp-link`)).status, 404);
  });
});
