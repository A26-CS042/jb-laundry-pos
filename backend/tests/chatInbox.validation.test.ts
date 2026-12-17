import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adminReplySchema,
  publicSessionParamSchema,
  updateChatThreadSchema,
  updateCustomerNameSchema,
} from '../src/validations/chatInbox.validation';
import { websiteChatSchema } from '../src/validations/ai.validation';
import { normalizeThreadIntent } from '../src/services/chatInbox.service';

test('publicSessionParamSchema enforces high-entropy session format to prevent trivial enumeration', () => {
  assert.ok(publicSessionParamSchema.validate({ sessionId: 'short' }).error);
  assert.ok(publicSessionParamSchema.validate({ sessionId: 'sess/../../bad' }).error);
  assert.equal(
    publicSessionParamSchema.validate({
      sessionId: 'sess-550e8400-e29b-41d4-a716-446655440000',
    }).error,
    undefined
  );
});

test('adminReplySchema and updateChatThreadSchema validate payloads cleanly', () => {
  assert.ok(adminReplySchema.validate({ text: '   ' }).error);
  assert.equal(adminReplySchema.validate({ text: 'Baik Kak, kurir segera meluncur.' }).error, undefined);

  assert.ok(updateChatThreadSchema.validate({}).error);
  assert.ok(updateChatThreadSchema.validate({ status: 'UNKNOWN_STATUS' }).error);
  assert.equal(
    updateChatThreadSchema.validate({ ai_enabled: false, mark_read: true }).error,
    undefined
  );
  assert.equal(
    updateCustomerNameSchema.validate({ customer_name: 'Ibu Rina' }).error,
    undefined
  );
  assert.ok(updateCustomerNameSchema.validate({ customer_name: '   ' }).error);
});

test('websiteChatSchema accepts optional customer_name and normalizeThreadIntent maps upstream intents', () => {
  const res = websiteChatSchema.validate({
    session_id: 'sess-550e8400-e29b-41d4-a716-446655440000',
    customer_name: 'Pak Andi',
    message: 'Berapa tarif express?',
  });
  assert.equal(res.error, undefined);
  assert.equal(res.value.customer_name, 'Pak Andi');

  assert.equal(normalizeThreadIntent('INFO_LAYANAN'), 'TANYA_TARIF');
  assert.equal(normalizeThreadIntent('INFO_FAQ'), 'TANYA_TARIF');
  assert.equal(normalizeThreadIntent('LACAK_STATUS'), 'TANYA_STATUS');
  assert.equal(normalizeThreadIntent('PEMESANAN'), 'PEMESANAN');
  assert.equal(normalizeThreadIntent('KELUHAN'), 'KELUHAN');
  assert.equal(normalizeThreadIntent('OUT_OF_DOMAIN'), 'OUT_OF_DOMAIN');
});
