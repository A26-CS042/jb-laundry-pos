import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildChatFallback, buildChurnFallback, parseLocally3D } from '../src/services/aiFallback.service';
import { normalizeChatMessages } from '../src/controllers/ai.controller';

test('parseLocally3D extracts 3D laundry entities and flags manual review', () => {
  const parsed = parseLocally3D('Mau cuci express 4,5 kg sama 1 bed cover');
  assert.equal(parsed.intent, 'PEMESANAN');
  assert.equal(parsed.entities.clothing_type, 'BIASA_SATUAN');
  assert.equal(parsed.entities.laundry_type, 'EXPRESS');
  assert.equal(parsed.entities.estimated_weight_kg, 4.5);
  assert.equal(parsed.entities.needs_manual_review, true);
});

test('buildChurnFallback classifies high, medium, and low risk deterministically', () => {
  const base = {
    frequency: 3,
    total_belanja_rp: 180000,
    rata_belanja_rp: 60000,
    total_berat_kg: 15,
    rata_berat_kg: 5,
    tenure_hari: 40,
  };
  assert.equal(buildChurnFallback({ ...base, recency_hari: 35 }).risk_level, 'HIGH');
  assert.equal(buildChurnFallback({ ...base, recency_hari: 16 }).risk_level, 'MEDIUM');
  assert.equal(buildChurnFallback({ ...base, recency_hari: 4 }).risk_level, 'LOW');
});

test('buildChatFallback aligns action_card action and server_action across intents', () => {
  const order = buildChatFallback('s-1', [{ role: 'user', content: 'Mau pesan cuci kiloan 3 kg' }]);
  assert.equal(order.message.blocks[0]?.type, 'action_card');
  assert.equal(order.message.blocks[0]?.action, 'OPEN_PICKUP_FORM');
  assert.equal(order.server_action, null);

  const status = buildChatFallback('s-2', [{ role: 'user', content: 'Cek status cucian saya sudah jadi belum?' }]);
  assert.deepEqual(status.server_action, { type: 'LOOKUP_ORDER' });

  const complaint = buildChatFallback('s-3', [{ role: 'user', content: 'Baju saya luntur waktu dicuci' }]);
  assert.equal(complaint.message.blocks[0]?.type, 'complaint_card');
  assert.equal(complaint.server_action?.type, 'CREATE_COMPLAINT');

  const pricing = buildChatFallback('s-4', [{ role: 'user', content: 'Berapa tarif laundry express?' }]);
  assert.equal(pricing.message.blocks[0]?.type, 'price_table');
});

test('buildChatFallback extracts full order code or UUID on TANYA_STATUS without widening partial/name queries', () => {
  const orderId = '6f1c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f';

  const withCode = buildChatFallback('s-5', [
    { role: 'user', content: 'Kak, cek status cucian #jbl - 20261208 - 002 ya' },
  ]);
  assert.equal(withCode.message.meta.classifier_top_intent, 'TANYA_STATUS');
  assert.deepEqual(withCode.server_action, { type: 'LOOKUP_ORDER', order_id: 'JBL-20261208-002' });

  const bareCode = buildChatFallback('s-6', [{ role: 'user', content: '#jbl  20261208  002' }]);
  assert.equal(bareCode.message.meta.classifier_top_intent, 'TANYA_STATUS');
  assert.deepEqual(bareCode.server_action, { type: 'LOOKUP_ORDER', order_id: 'JBL-20261208-002' });

  const withUuid = buildChatFallback('s-7', [
    { role: 'user', content: `Cek nota https://jblaundry.example/nota/${orderId.toUpperCase()}` },
  ]);
  assert.equal(withUuid.message.meta.classifier_top_intent, 'TANYA_STATUS');
  assert.deepEqual(withUuid.server_action, { type: 'LOOKUP_ORDER', order_id: orderId });

  const nameOnly = buildChatFallback('s-8', [{ role: 'user', content: 'Cek status cucian atas nama Demo' }]);
  assert.deepEqual(nameOnly.server_action, { type: 'LOOKUP_ORDER' });

  const partialCode = buildChatFallback('s-9', [{ role: 'user', content: 'Cek status JBL-20261208' }]);
  assert.deepEqual(partialCode.server_action, { type: 'LOOKUP_ORDER' });

  const complaintWithCode = buildChatFallback('s-10', [
    { role: 'user', content: 'Baju rusak di nota JBL-20261208-002' },
  ]);
  assert.equal(complaintWithCode.message.meta.classifier_top_intent, 'KELUHAN');
  assert.equal(complaintWithCode.server_action?.type, 'CREATE_COMPLAINT');
});

test('normalizeChatMessages keeps messages[] or wraps shorthand message', () => {
  assert.deepEqual(
    normalizeChatMessages({
      messages: [
        { role: 'user', content: 'Halo' },
        { role: 'assistant', content: 'Ada yang bisa dibantu?' },
        { role: 'user', content: 'Tarif express berapa?' },
      ],
    }),
    [
      { role: 'user', content: 'Halo' },
      { role: 'assistant', content: 'Ada yang bisa dibantu?' },
      { role: 'user', content: 'Tarif express berapa?' },
    ]
  );

  assert.deepEqual(normalizeChatMessages({ message: 'Cek tarif reguler' }), [
    { role: 'user', content: 'Cek tarif reguler' },
  ]);
});
