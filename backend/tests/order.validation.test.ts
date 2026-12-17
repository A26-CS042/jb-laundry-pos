import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOrder, listOrdersQuery, updateOrderStatus } from '../src/validations/order.validation';
import { createTransaction } from '../src/validations/transaction.validation';

const base = {
  customer_name: 'Pelanggan Demo 1',
  customer_phone: '081200000001',
  clothing_type: 'BIASA',
  laundry_type: 'REGULER',
  weight_kg: 3.5,
};

const errorFields = (schema: typeof createOrder, payload: unknown): string[] => {
  const { error } = schema.validate(payload, { abortEarly: false, stripUnknown: true });
  return error ? error.details.map((d) => d.path.join('.')) : [];
};

test('accepts a BIASA order and defaults additional_service and satuan_price', () => {
  const { error, value } = createOrder.validate(base);
  assert.equal(error, undefined);
  assert.equal(value.additional_service, 'TIDAK_ADA');
  assert.equal(value.satuan_price, 0);
  assert.equal(value.order_source, 'WALK_IN');
});

for (const weight of [undefined, 0, -3, '']) {
  test(`rejects BIASA weight_kg = ${JSON.stringify(weight)}`, () => {
    assert.deepEqual(errorFields(createOrder, { ...base, weight_kg: weight }), ['weight_kg']);
  });
}

test('accepts weight up to 50 kg and rejects weight above operational limit', () => {
  assert.deepEqual(errorFields(createOrder, { ...base, weight_kg: 50 }), []);
  assert.deepEqual(errorFields(createOrder, { ...base, weight_kg: 50.01 }), ['weight_kg']);
  assert.deepEqual(errorFields(createOrder, { ...base, weight_kg: 1000 }), ['weight_kg']);
});

test('SATUAN requires a positive satuan_price and weight_kg 0', () => {
  const satuan = { ...base, clothing_type: 'SATUAN', weight_kg: undefined };
  assert.deepEqual(errorFields(createOrder, satuan), ['satuan_price']);
  assert.deepEqual(errorFields(createOrder, { ...satuan, satuan_price: 0 }), ['satuan_price']);
  assert.deepEqual(errorFields(createOrder, { ...satuan, satuan_price: 25000, weight_kg: 2 }), ['weight_kg']);

  const { error, value } = createOrder.validate({ ...satuan, satuan_price: 25000 });
  assert.equal(error, undefined);
  assert.equal(value.weight_kg, 0);
});

test('BIASA_SATUAN requires both weight_kg and satuan_price', () => {
  const mixed = { ...base, clothing_type: 'BIASA_SATUAN' };
  assert.deepEqual(errorFields(createOrder, mixed), ['satuan_price']);
  assert.deepEqual(errorFields(createOrder, { ...mixed, weight_kg: 0, satuan_price: 10000 }), ['weight_kg']);
});

test('BIASA rejects a non-zero satuan_price', () => {
  assert.deepEqual(errorFields(createOrder, { ...base, satuan_price: 5000 }), ['satuan_price']);
});

test('rejects old service_code style enums', () => {
  assert.deepEqual(errorFields(createOrder, { ...base, laundry_type: 'CKR' }), ['laundry_type']);
  assert.deepEqual(errorFields(createOrder, { ...base, clothing_type: 'KILOAN' }), ['clothing_type']);
});

test('KHUSUS requires an ironing variant', () => {
  const khusus = { ...base, laundry_type: 'KHUSUS' };
  assert.deepEqual(errorFields(createOrder, khusus), ['additional_service']);
  assert.deepEqual(errorFields(createOrder, { ...khusus, additional_service: 'TREATMENT' }), ['additional_service']);
  assert.deepEqual(errorFields(createOrder, { ...khusus, additional_service: 'SETRIKA_KILAT' }), []);
});

test('list query defaults and bounds', () => {
  const { value } = listOrdersQuery.validate({});
  assert.deepEqual(value, { page: 1, limit: 20 });
  assert.ok(listOrdersQuery.validate({ limit: 101 }).error);
  assert.ok(listOrdersQuery.validate({ payment_status: 'LUNAS' }).error);
});

test('list query accepts search, WIB date range, source and sorting', () => {
  const { error, value } = listOrdersQuery.validate({
    q: ' #JBL-20261209 ',
    from: '2026-12-01',
    to: '2026-12-09',
    order_source: 'WHATSAPP',
    sort_by: 'estimated_completion_at',
    sort_order: 'asc',
  });
  assert.equal(error, undefined);
  assert.equal(value.q, '#JBL-20261209');
  assert.equal(listOrdersQuery.validate({ q: '' }).error, undefined);
});

test('list query rejects unknown sort, source, invalid dates and long search terms', () => {
  const invalid = [
    { sort_by: 'customer_phone' },
    { sort_order: 'up' },
    { order_source: 'TELEGRAM' },
    { from: '2026-02-30' },
    { to: '09-12-2026' },
    { q: 'x'.repeat(101) },
  ];
  for (const query of invalid) {
    assert.ok(listOrdersQuery.validate(query).error, JSON.stringify(query));
  }
});

test('status update body: order_status required, boolean override, reason up to 255 chars', () => {
  const { error, value } = updateOrderStatus.validate({ order_status: 'READY' });
  assert.equal(error, undefined);
  assert.deepEqual(value, { order_status: 'READY', allow_unpaid_completion: false });
  assert.equal(updateOrderStatus.validate({ order_status: 'CANCELLED', reason: null }).error, undefined);
  assert.equal(updateOrderStatus.validate({ order_status: 'CANCELLED', reason: '' }).error, undefined);
  assert.equal(updateOrderStatus.validate({ order_status: 'CANCELLED', reason: 'x'.repeat(255) }).error, undefined);

  const invalid = [
    {},
    { order_status: '' },
    { order_status: 'DONE' },
    { order_status: 'COMPLETED', allow_unpaid_completion: 'ya' },
    { order_status: 'CANCELLED', reason: 'x'.repeat(256) },
    { order_status: 'CANCELLED', reason: 123 },
  ];
  for (const body of invalid) {
    assert.ok(updateOrderStatus.validate(body).error, JSON.stringify(body));
  }
});

test('transaction rejects zero/negative amount and unknown payment method', () => {
  const trx = { order_id: '6f1c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f', payment_method: 'CASH', amount: 25000 };
  assert.equal(createTransaction.validate(trx).error, undefined);
  assert.ok(createTransaction.validate({ ...trx, amount: 0 }).error);
  assert.ok(createTransaction.validate({ ...trx, amount: -1000 }).error);
  assert.ok(createTransaction.validate({ ...trx, payment_method: 'GOPAY' }).error);
});

test('createOrder validates satuan_items/dry_clean_items, preserves unbounded pillowcase_count and AI keys', () => {
  const validSatuanPayload = {
    customer_name: 'Pelanggan Demo 1',
    customer_phone: '081200000001',
    clothing_type: 'SATUAN',
    laundry_type: 'REGULER',
    weight_kg: 0,
    satuan_price: 73000,
    ai_extracted_metadata: {
      intent: 'PEMESANAN',
      confidence: 0.91,
      satuan_items: [
        {
          id: 'sprei',
          name: 'Sprei Biasa (15 Sarung Bantal)',
          quantity: 1,
          unit_price: 25000,
          subtotal: 25000,
          sprei_type: 'BIASA',
          pillowcase_count: 15,
        },
        {
          id: 'bed-cover',
          name: 'Bed Cover [K]',
          quantity: 1,
          unit_price: 28000,
          subtotal: 28000,
          size: 'K',
        },
      ],
      dry_clean_items: [
        {
          id: 'dc-selimut',
          name: 'Selimut [J]',
          quantity: 1,
          unit_price: 20000,
          subtotal: 20000,
          size: 'J',
        },
      ],
    },
  };

  const { error, value } = createOrder.validate(validSatuanPayload, {
    abortEarly: false,
    stripUnknown: true,
  });
  assert.equal(error, undefined);
  assert.equal(value.ai_extracted_metadata.intent, 'PEMESANAN');
  assert.equal(value.ai_extracted_metadata.satuan_items[0].pillowcase_count, 15);
  assert.equal(value.ai_extracted_metadata.dry_clean_items[0].size, 'J');

  const invalidCases = [
    {
      ...validSatuanPayload,
      ai_extracted_metadata: {
        satuan_items: [
          {
            id: 'bed-cover',
            name: 'Bed Cover [XL]',
            quantity: 1,
            unit_price: 28000,
            subtotal: 28000,
            size: 'XL',
          },
        ],
      },
    },
    {
      ...validSatuanPayload,
      ai_extracted_metadata: {
        satuan_items: [
          {
            id: 'sprei',
            name: 'Sprei Biasa',
            quantity: 1,
            unit_price: 15000,
            subtotal: 15000,
            sprei_type: 'BIASA',
            pillowcase_count: -1,
          },
        ],
      },
    },
    {
      ...validSatuanPayload,
      ai_extracted_metadata: {
        satuan_items: [
          {
            id: 'kemeja',
            name: 'Kemeja / Koko',
            quantity: 1,
            unit_price: 0,
            subtotal: 0,
          },
        ],
      },
    },
  ];

  for (const invalidPayload of invalidCases) {
    const res = createOrder.validate(invalidPayload, { abortEarly: false, stripUnknown: true });
    assert.ok(res.error, `expected validation error for ${JSON.stringify(invalidPayload)}`);
  }
});
