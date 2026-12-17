import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  businessDateKey,
  extractOrderCodeFromText,
  extractTrackingCodeFromText,
  generateTrackingCode,
  nextOrderCode,
  normalizeOrderCode,
  normalizeTrackingCode,
  orderCodePrefix,
  orderCodeUpperBound,
  TRACKING_CODE_ALPHABET,
} from '../src/utils/orderCode';

test('uses the Jakarta date, not the UTC date', () => {
  // 26 Nov 2026 18:30 UTC = 27 Nov 2026 01:30 WIB
  const lateNightUtc = new Date('2026-11-26T18:30:00Z');
  assert.equal(businessDateKey(lateNightUtc, 'Asia/Jakarta'), '20261127');
  assert.equal(orderCodePrefix(lateNightUtc, 'Asia/Jakarta'), 'JBL-20261127-');
});

test('increments the daily sequence past 999 without lexicographic rollover issues', () => {
  assert.equal(nextOrderCode('JBL-20261127-', null), 'JBL-20261127-001');
  assert.equal(nextOrderCode('JBL-20261127-', 'JBL-20261127-007'), 'JBL-20261127-008');
  assert.equal(nextOrderCode('JBL-20261127-', 'JBL-20261127-999'), 'JBL-20261127-1000');
  assert.equal(nextOrderCode('JBL-20261127-', 'JBL-20261127-1000'), 'JBL-20261127-1001');
  assert.equal(orderCodeUpperBound('JBL-20261127-'), 'JBL-20261127.');
  assert.ok('JBL-20261127-1000' >= 'JBL-20261127-' && 'JBL-20261127-1000' < orderCodeUpperBound('JBL-20261127-'));
});

test('normalizes a full order code typed with #, lowercase, multiple spaces, or spaced hyphens', () => {
  assert.equal(normalizeOrderCode('JBL-20261208-003'), 'JBL-20261208-003');
  assert.equal(normalizeOrderCode('  #jbl-20261208-003 '), 'JBL-20261208-003');
  assert.equal(normalizeOrderCode('# JBL 20261208 003'), 'JBL-20261208-003');
  assert.equal(normalizeOrderCode('JBL  20261208  003'), 'JBL-20261208-003');
  assert.equal(normalizeOrderCode('JBL - 20261208 - 003'), 'JBL-20261208-003');
  assert.equal(normalizeOrderCode('# jbl -  20261208  - 003'), 'JBL-20261208-003');
  assert.equal(normalizeOrderCode('JBL\t20261208\t003'), 'JBL-20261208-003');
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
    'JBL--20261208-003',
    'JBL20261208003',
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

test('extractOrderCodeFromText extracts only complete order codes from free text', () => {
  assert.equal(extractOrderCodeFromText('Kak, nota #jbl-20261208-002 sudah selesai?'), 'JBL-20261208-002');
  assert.equal(extractOrderCodeFromText('Cek cucian JBL  20261208  003 dong'), 'JBL-20261208-003');
  assert.equal(extractOrderCodeFromText('Status JBL - 20261208 - 003.'), 'JBL-20261208-003');
  assert.equal(extractOrderCodeFromText('# jbl - 20261208 - 1000!'), 'JBL-20261208-1000');

  const nonMatches = [
    'Cek cucian atas nama Pelanggan Demo',
    'Cek nota JBL-20261208',
    'Cek nota JBL-20261208-03',
    'Cek nota JBL-20261208-%',
    'Cek nota JBL-20261208-00_',
    'Cek ##JBL-20261208-003',
    'Cek XJBL-20261208-003',
    'Cek JBL-20261208-1234567',
    'Cek JBL-20261208-003A',
  ];
  for (const input of nonMatches) {
    assert.equal(extractOrderCodeFromText(input), null, `"${input}" should not match`);
  }
});

test('generateTrackingCode produces 8-char unambiguous JBLXXXXX codes', () => {
  const allowed = new Set(TRACKING_CODE_ALPHABET.split(''));
  const seen = new Set<string>();
  for (let i = 0; i < 100; i += 1) {
    const code = generateTrackingCode();
    assert.equal(code.length, 8);
    assert.ok(code.startsWith('JBL'));
    for (const ch of code.slice(3)) {
      assert.ok(allowed.has(ch), `unexpected char "${ch}" in ${code}`);
      assert.ok(!'0O1I'.includes(ch), `ambiguous char "${ch}" in ${code}`);
    }
    seen.add(code);
  }
  assert.ok(seen.size > 90, 'generated tracking codes should be highly unique');
});

test('normalizeTrackingCode and extractTrackingCodeFromText accept 8-char tracking codes and reject sequential order codes', () => {
  assert.equal(normalizeTrackingCode('JBL7K9M2'), 'JBL7K9M2');
  assert.equal(normalizeTrackingCode(' #jbl7k9m2 '), 'JBL7K9M2');
  assert.equal(normalizeTrackingCode('jbl-7k9m2'), 'JBL7K9M2');

  for (const rejected of [
    '',
    'JBL',
    'JBL7K9M',
    'JBL7K9M2A',
    'JBL0K9M2',
    'JBLOK9M2',
    'JBL1K9M2',
    'JBLIK9M2',
    'JBL-20261208-003',
    '#jbl-20261208-003',
    'Pelanggan Demo',
  ]) {
    assert.equal(normalizeTrackingCode(rejected), null, `expected null for ${rejected}`);
  }

  assert.equal(extractTrackingCodeFromText('Cek status cucian #jbl7k9m2 ya kak'), 'JBL7K9M2');
  assert.equal(extractTrackingCodeFromText('Cek JBL7K9M2.'), 'JBL7K9M2');
  assert.equal(extractTrackingCodeFromText('Cek nota JBL-20261208-003'), null);
  assert.equal(extractTrackingCodeFromText('Cek JBL0K9M2'), null);
});
