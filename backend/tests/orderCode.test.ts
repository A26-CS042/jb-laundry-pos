import { test } from 'node:test';
import assert from 'node:assert/strict';
import { businessDateKey, nextOrderCode, normalizeOrderCode, orderCodePrefix } from '../src/utils/orderCode';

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

test('normalizes a full order code typed with #, lowercase, or spaces', () => {
  assert.equal(normalizeOrderCode('JBL-20261208-003'), 'JBL-20261208-003');
  assert.equal(normalizeOrderCode('  #jbl-20261208-003 '), 'JBL-20261208-003');
  assert.equal(normalizeOrderCode('# JBL 20261208 003'), 'JBL-20261208-003');
  assert.equal(normalizeOrderCode('JBL-20261208-1000'), 'JBL-20261208-1000');
});

test('rejects partial, generic, or wildcard order codes', () => {
  const rejected = [
    '',
    '#',
    'JBL',
    'JBL-',
    'JBL-20261208',
    'JBL-20261208-',
    'JBL-20261208-03',
    'JBL-2026128-003',
    '20261208-003',
    'JB-205',
    'ORD-202611-001',
    'JBL-20261208-%',
    'JBL-20261208-00_',
    'JBL-2026%-003',
    '##JBL-20261208-003',
    'nota JBL-20261208-003',
    'JBL-20261208-003 JBL-20261208-004',
    'Pelanggan Demo',
  ];
  for (const input of rejected) {
    assert.equal(normalizeOrderCode(input), null, `"${input}" should be rejected`);
  }
});
