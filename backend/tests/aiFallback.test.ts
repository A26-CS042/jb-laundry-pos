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
