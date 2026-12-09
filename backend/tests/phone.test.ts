import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhoneLocal, toWaNumber } from '../src/utils/phone';

// Input yang sama dipakai untuk menguji backfill SQL di migrasi order_lifecycle_sla_snapshot.
const SAME_NUMBER_FORMATS = [
  '081200000001',
  '6281200000001',
  '+6281200000001',
  '006281200000001',
  '62081200000001',
  '0081200000001',
  '+62 812-0000-0001',
];

test('normalizePhoneLocal stores every accepted format as local 08xx', () => {
  for (const input of SAME_NUMBER_FORMATS) {
    assert.equal(normalizePhoneLocal(input), '081200000001', input);
  }
});

test('normalizePhoneLocal leaves input without digits empty', () => {
  assert.equal(normalizePhoneLocal(''), '');
  assert.equal(normalizePhoneLocal('---'), '');
});

test('toWaNumber maps every accepted format to the same wa.me number', () => {
  for (const input of SAME_NUMBER_FORMATS) {
    assert.equal(toWaNumber(input), '6281200000001', input);
  }
});

test('toWaNumber rejects numbers that are too short or have no Indonesian prefix', () => {
  assert.equal(toWaNumber('0812'), null);
  assert.equal(toWaNumber('621234567'), null);
  assert.equal(toWaNumber('81200000001'), null);
  assert.equal(toWaNumber('12345'), null);
});
