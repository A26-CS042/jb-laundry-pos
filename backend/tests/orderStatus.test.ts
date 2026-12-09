import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OrderStatus } from '@prisma/client';
import { assertStatusChange, ORDER_STATUS_TRANSITIONS, StatusChangeCheck } from '../src/services/orderStatus.service';
import AppError from '../src/utils/appError';

const ALL_STATUSES = Object.keys(ORDER_STATUS_TRANSITIONS) as OrderStatus[];

const check = (overrides: Partial<StatusChangeCheck> = {}): StatusChangeCheck => ({
  orderCode: 'JBL-20261209-001',
  current: 'RECEIVED',
  next: 'PROCESSING',
  paymentStatus: 'UNPAID',
  totalPrice: 25000,
  amountPaid: 0,
  role: 'STAFF',
  allowUnpaidCompletion: false,
  ...overrides,
});

const rejection = (overrides: Partial<StatusChangeCheck>): AppError => {
  try {
    assertStatusChange(check(overrides));
  } catch (err: unknown) {
    assert.ok(err instanceof AppError, String(err));
    return err;
  }
  return assert.fail(`expected ${JSON.stringify(overrides)} to be rejected`);
};

test('every transition in the state machine is allowed with a consistent payment state', () => {
  for (const current of ALL_STATUSES) {
    for (const next of ORDER_STATUS_TRANSITIONS[current]) {
      const paid = next === 'COMPLETED';
      const result = assertStatusChange(
        check({ current, next, paymentStatus: paid ? 'PAID' : 'UNPAID', amountPaid: paid ? 25000 : 0 })
      );
      assert.equal(result, true, `${current} -> ${next}`);
    }
  }
});

test('the same status is a no-op, including final statuses', () => {
  for (const status of ALL_STATUSES) {
    assert.equal(assertStatusChange(check({ current: status, next: status, amountPaid: 25000 })), false, status);
  }
});

test('COMPLETED and CANCELLED are final', () => {
  for (const current of ['COMPLETED', 'CANCELLED'] as const) {
    for (const next of ALL_STATUSES.filter((s) => s !== current)) {
      assert.equal(rejection({ current, next, paymentStatus: 'PAID' }).statusCode, 409, `${current} -> ${next}`);
    }
  }
});

test('jumps outside the state machine are rejected with 409 and the allowed targets', () => {
  const skip = rejection({ current: 'RECEIVED', next: 'COMPLETED', paymentStatus: 'PAID', amountPaid: 25000 });
  assert.equal(skip.statusCode, 409);
  assert.equal(skip.errors?.[0].field, 'order_status');
  assert.match(skip.errors?.[0].message ?? '', /PROCESSING, READY, CANCELLED/);
  assert.equal(rejection({ current: 'READY', next: 'RECEIVED' }).statusCode, 409);
});

test('one step back is allowed to undo a wrong click', () => {
  assert.equal(assertStatusChange(check({ current: 'READY', next: 'PROCESSING' })), true);
  assert.equal(assertStatusChange(check({ current: 'PROCESSING', next: 'RECEIVED' })), true);
});

test('an order with any recorded payment cannot be cancelled', () => {
  const err = rejection({ current: 'PROCESSING', next: 'CANCELLED', amountPaid: 10000 });
  assert.equal(err.statusCode, 409);
  assert.match(err.message, /Rp10\.000/);
  assert.equal(assertStatusChange(check({ current: 'READY', next: 'CANCELLED', amountPaid: 0 })), true);
});

test('completion needs PAID unless the owner explicitly overrides', () => {
  const unpaid = { current: 'READY', next: 'COMPLETED', amountPaid: 10000 } as const;

  const blocked = rejection(unpaid);
  assert.equal(blocked.statusCode, 409);
  assert.match(blocked.message, /sisa Rp15\.000/);

  assert.equal(rejection({ ...unpaid, allowUnpaidCompletion: true, role: 'STAFF' }).statusCode, 403);
  assert.equal(assertStatusChange(check({ ...unpaid, allowUnpaidCompletion: true, role: 'OWNER' })), true);
  assert.equal(assertStatusChange(check({ ...unpaid, paymentStatus: 'PAID', amountPaid: 25000 })), true);
});
