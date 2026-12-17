import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createPickupSchema,
  pickupIdParamSchema,
  updatePickupStatusSchema,
} from '../src/validations/pickup.validation';
import { pickupCodePrefix, pickupCodeUpperBound } from '../src/services/pickup.service';
import { nextOrderCode } from '../src/utils/orderCode';

test('createPickupSchema requires valid Indonesian WhatsApp number for unauthenticated public submissions', () => {
  const emptyPhone = createPickupSchema.validate(
    {
      customer_name: 'Ibu Sari',
      customer_phone: '',
      location_type: 'POS_WISMA_SANI',
    },
    { context: { allowEmptyPhone: false } }
  );
  assert.ok(emptyPhone.error);

  const validPublic = createPickupSchema.validate(
    {
      customer_name: 'Ibu Sari',
      customer_phone: '0812-3456-7890',
      location_type: 'RUMAH',
      pickup_location: 'Jl. Melati No. 12 RT 03',
      bag_type: 'TOTEBAG_JB',
      checklist: [{ id: 'kemeja', label: 'Kemeja', quantity: 3 }],
      total_pieces: 3,
      note: 'Ada sprei 1',
    },
    { context: { allowEmptyPhone: false } }
  );
  assert.equal(validPublic.error, undefined);
  assert.equal(validPublic.value.customer_phone, '081234567890');
});

test('createPickupSchema allows empty customer_phone when authenticated staff moves thread from Web Chat', () => {
  const staffMove = createPickupSchema.validate(
    {
      customer_name: 'Pelanggan Web',
      customer_phone: '',
      location_type: 'POS_WISMA_SANI',
      pickup_location: 'Pos Wisma Sani',
      bag_type: 'LAINNYA',
      bag_label: 'Dari Chat Pelanggan',
      source: 'WEB_CHAT',
    },
    { context: { allowEmptyPhone: true } }
  );
  assert.equal(staffMove.error, undefined);
  assert.equal(staffMove.value.customer_phone, '');
});

test('createPickupSchema requires address of at least 5 chars when location_type is RUMAH', () => {
  const missingAddr = createPickupSchema.validate(
    {
      customer_name: 'Budi',
      customer_phone: '081234567890',
      location_type: 'RUMAH',
      pickup_location: 'No 1',
    },
    { context: { allowEmptyPhone: false } }
  );
  assert.ok(missingAddr.error);
});

test('pickup status & UUID validations reject invalid inputs', () => {
  assert.ok(pickupIdParamSchema.validate({ id: 'not-a-uuid' }).error);
  assert.equal(
    pickupIdParamSchema.validate({ id: '00000000-0000-4000-8000-000000000001' }).error,
    undefined
  );

  assert.ok(updatePickupStatusSchema.validate({ status: 'DONE' }).error);
  assert.equal(
    updatePickupStatusSchema.validate({ status: 'MENUNGGU_TIMBANG' }).error,
    undefined
  );
});

test('pickup code prefix, upper bound, and sequencing work cleanly past 999', () => {
  const prefix = pickupCodePrefix(new Date('2026-12-17T07:00:00.000Z'), 'Asia/Jakarta');
  assert.equal(prefix, 'PKP-20261217-');
  assert.equal(pickupCodeUpperBound(prefix), 'PKP-20261217.');
  assert.equal(nextOrderCode(prefix, null), 'PKP-20261217-001');
  assert.equal(nextOrderCode(prefix, 'PKP-20261217-999'), 'PKP-20261217-1000');
});
