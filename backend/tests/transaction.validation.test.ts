import test from 'node:test';
import assert from 'node:assert/strict';
import AppError from '../src/utils/appError';
import { isSamePaymentPayload } from '../src/services/transaction.service';
import transactionValidation, {
  listTransactionsQuery,
  parseIdempotencyKey,
} from '../src/validations/transaction.validation';

test('parseIdempotencyKey accepts valid 8..100 char keys and returns null when omitted', () => {
  assert.equal(parseIdempotencyKey(undefined), null);
  assert.equal(parseIdempotencyKey('pos-pay_12345678'), 'pos-pay_12345678');
  assert.equal(parseIdempotencyKey('  pay_retry-20261214_001  '), 'pay_retry-20261214_001');
  assert.equal(parseIdempotencyKey('a'.repeat(100)), 'a'.repeat(100));
});

test('parseIdempotencyKey rejects invalid headers with 400 AppError', () => {
  for (const invalid of ['', '   ', 'short', 'has space 123', 'bad/char!123', 'x'.repeat(101), ['key-1234', 'key-5678']]) {
    assert.throws(
      () => parseIdempotencyKey(invalid),
      (err: unknown) => err instanceof AppError && err.statusCode === 400
    );
  }
});

test('isSamePaymentPayload matches (order_id, payment_method, amount) strictly', () => {
  const existing = {
    order_id: '00000000-0000-4000-8000-000000000001',
    payment_method: 'CASH' as const,
    amount: 15_000,
  };

  assert.equal(isSamePaymentPayload(existing, { ...existing }), true);
  assert.equal(
    isSamePaymentPayload(existing, { ...existing, order_id: '00000000-0000-4000-8000-000000000002' }),
    false
  );
  assert.equal(isSamePaymentPayload(existing, { ...existing, payment_method: 'QRIS' }), false);
  assert.equal(isSamePaymentPayload(existing, { ...existing, amount: 16_000 }), false);
});

test('listTransactionsQuery applies defaults and rejects invalid filter values', () => {
  const defaults = listTransactionsQuery.validate({});
  assert.equal(defaults.error, undefined);
  assert.equal(defaults.value.page, 1);
  assert.equal(defaults.value.limit, 20);
  assert.equal(defaults.value.include_cancelled, false);

  const full = listTransactionsQuery.validate({
    page: '2',
    limit: '50',
    from: '2026-12-01',
    to: '2026-12-14',
    payment_method: 'QRIS',
    order_id: '00000000-0000-4000-8000-000000000001',
    recorded_by: '00000000-0000-4000-8000-000000000002',
    q: 'JBL-2026',
    include_cancelled: 'true',
  });
  assert.equal(full.error, undefined);
  assert.equal(full.value.include_cancelled, true);

  assert.ok(listTransactionsQuery.validate({ limit: 101 }).error !== undefined);
  assert.ok(listTransactionsQuery.validate({ payment_method: 'GOPAY' }).error !== undefined);
  assert.ok(listTransactionsQuery.validate({ order_id: 'not-a-uuid' }).error !== undefined);
  assert.ok(listTransactionsQuery.validate({ recorded_by: 'not-a-uuid' }).error !== undefined);
  assert.ok(listTransactionsQuery.validate({ from: '2026-02-31' }).error !== undefined);
});

test('dead schema generateDailyRecap is removed from transaction.validation exports', () => {
  assert.equal('generateDailyRecap' in transactionValidation, false);
});
