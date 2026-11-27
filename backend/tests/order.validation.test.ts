import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOrder, listOrdersQuery } from '../src/validations/order.validation';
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

test('rejects weight above DECIMAL(5,2) capacity', () => {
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

test('transaction rejects zero/negative amount and unknown payment method', () => {
  const trx = { order_id: '6f1c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f', payment_method: 'CASH', amount: 25000 };
  assert.equal(createTransaction.validate(trx).error, undefined);
  assert.ok(createTransaction.validate({ ...trx, amount: 0 }).error);
  assert.ok(createTransaction.validate({ ...trx, amount: -1000 }).error);
  assert.ok(createTransaction.validate({ ...trx, payment_method: 'GOPAY' }).error);
});
