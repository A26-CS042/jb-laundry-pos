import { test } from 'node:test';
import assert from 'node:assert/strict';
import { businessDateKey, nextOrderCode, orderCodePrefix } from '../src/utils/orderCode';

test('uses the Jakarta date, not the UTC date', () => {
  // 26 Nov 2026 18:30 UTC = 27 Nov 2026 01:30 WIB
  const lateNightUtc = new Date('2026-11-26T18:30:00Z');
  assert.equal(businessDateKey(lateNightUtc, 'Asia/Jakarta'), '20261127');
  assert.equal(orderCodePrefix(lateNightUtc, 'Asia/Jakarta'), 'JBL-20261127-');
});

test('increments the daily sequence', () => {
  assert.equal(nextOrderCode('JBL-20261127-', null), 'JBL-20261127-001');
  assert.equal(nextOrderCode('JBL-20261127-', 'JBL-20261127-007'), 'JBL-20261127-008');
});
