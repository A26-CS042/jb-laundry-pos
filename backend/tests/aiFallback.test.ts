import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Service } from '@prisma/client';
import { buildChatFallback, buildChurnFallback, parseLocally3D } from '../src/services/aiFallback.service';
import { enrichChatServerAction } from '../src/services/aiDsClient.service';
import { normalizeChatMessages } from '../src/controllers/ai.controller';

const noDbCall = async (): Promise<Service[]> => {
  throw new Error('DB tidak tersedia');
};

const mockServices: Service[] = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    dimension: 'LAUNDRY_TYPE',
    code: 'REGULER',
    name: 'Cuci Komplit Reguler Promo',
    pricing_unit: 'PER_KG',
    price: 7500,
    default_duration_hours: 72,
    is_active: true,
    created_at: new Date(),
    updated_at: new Date(),
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    dimension: 'LAUNDRY_TYPE',
    code: 'KHUSUS',
    name: 'Khusus Setrika (Tanpa Cuci)',
    pricing_unit: 'PER_KG',
    price: 0,
    default_duration_hours: null,
    is_active: true,
    created_at: new Date(),
    updated_at: new Date(),
  },
  {
    id: '00000000-0000-4000-8000-000000000003',
    dimension: 'ADDITIONAL_SERVICE',
    code: 'LAINNYA',
    name: 'Cuci Kering / Cuci Saja (Tanpa Setrika)',
    pricing_unit: 'PER_KG',
    price: 5500,
    default_duration_hours: 48,
    is_active: true,
    created_at: new Date(),
    updated_at: new Date(),
  },
  {
    id: '00000000-0000-4000-8000-000000000004',
    dimension: 'ADDITIONAL_SERVICE',
    code: 'SETRIKA_EXPRESS',
    name: 'Setrika Express',
    pricing_unit: 'PER_KG',
    price: 8500,
    default_duration_hours: 24,
    is_active: true,
    created_at: new Date(),
    updated_at: new Date(),
  },
];

test('parseLocally3D extracts 3D laundry entities including cuci kering/lipat and flags manual review', () => {
  const parsed = parseLocally3D('Mau cuci express 4,5 kg sama 1 bed cover');
  assert.equal(parsed.intent, 'PEMESANAN');
  assert.equal(parsed.entities.clothing_type, 'BIASA_SATUAN');
  assert.equal(parsed.entities.laundry_type, 'EXPRESS');
  assert.equal(parsed.entities.estimated_weight_kg, 4.5);
  assert.equal(parsed.entities.needs_manual_review, true);

  const washOnly = parseLocally3D('Kak mau cuci kering reguler 3 kg dong');
  assert.equal(washOnly.intent, 'PEMESANAN');
  assert.equal(washOnly.entities.laundry_type, 'REGULER');
  assert.equal(washOnly.entities.additional_service, 'LAINNYA');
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

test('buildChatFallback aligns action_card action and server_action across intents', async () => {
  const order = await buildChatFallback('s-1', [{ role: 'user', content: 'Mau pesan cuci kiloan 3 kg' }], noDbCall);
  assert.equal(order.message.blocks[0]?.type, 'action_card');
  assert.equal(order.message.blocks[0]?.action, 'OPEN_PICKUP_FORM');
  assert.equal(order.server_action, null);

  const status = await buildChatFallback(
    's-2',
    [{ role: 'user', content: 'Cek status cucian saya sudah jadi belum?' }],
    noDbCall
  );
  assert.deepEqual(status.server_action, { type: 'LOOKUP_ORDER' });

  const complaint = await buildChatFallback('s-3', [{ role: 'user', content: 'Baju saya luntur waktu dicuci' }], noDbCall);
  assert.equal(complaint.message.blocks[0]?.type, 'complaint_card');
  assert.equal(complaint.server_action?.type, 'CREATE_COMPLAINT');

  const pricing = await buildChatFallback('s-4', [{ role: 'user', content: 'Berapa tarif laundry express?' }], noDbCall);
  assert.equal(pricing.message.blocks[0]?.type, 'price_table');
  assert.equal(pricing.message.meta.kb_source, 'local_static_fallback');
});

test('buildChatFallback extracts 8-char tracking code or UUID on TANYA_STATUS without extracting sequential order codes', async () => {
  const orderId = '6f1c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f';

  const withTrackingCode = await buildChatFallback(
    's-5',
    [{ role: 'user', content: 'Kak, cek status cucian #jbl7k9m2 ya' }],
    noDbCall
  );
  assert.equal(withTrackingCode.message.meta.classifier_top_intent, 'TANYA_STATUS');
  assert.deepEqual(withTrackingCode.server_action, { type: 'LOOKUP_ORDER', order_id: 'JBL7K9M2' });

  const bareTrackingCode = await buildChatFallback('s-6', [{ role: 'user', content: 'Cek JBL7K9M2' }], noDbCall);
  assert.equal(bareTrackingCode.message.meta.classifier_top_intent, 'TANYA_STATUS');
  assert.deepEqual(bareTrackingCode.server_action, { type: 'LOOKUP_ORDER', order_id: 'JBL7K9M2' });

  const withUuid = await buildChatFallback(
    's-7',
    [{ role: 'user', content: `Cek nota https://jblaundry.example/nota/${orderId.toUpperCase()}` }],
    noDbCall
  );
  assert.equal(withUuid.message.meta.classifier_top_intent, 'TANYA_STATUS');
  assert.deepEqual(withUuid.server_action, { type: 'LOOKUP_ORDER', order_id: orderId });

  const nameOnly = await buildChatFallback(
    's-8',
    [{ role: 'user', content: 'Cek status cucian atas nama Demo' }],
    noDbCall
  );
  assert.deepEqual(nameOnly.server_action, { type: 'LOOKUP_ORDER' });

  const sequentialCode = await buildChatFallback(
    's-9',
    [{ role: 'user', content: 'Cek status JBL-20261208-002' }],
    noDbCall
  );
  assert.equal(sequentialCode.message.meta.classifier_top_intent, 'TANYA_STATUS');
  assert.deepEqual(sequentialCode.server_action, { type: 'LOOKUP_ORDER' });
  assert.match(sequentialCode.message.text, /JBL7K9M2/);

  const complaintWithCode = await buildChatFallback(
    's-10',
    [{ role: 'user', content: 'Baju rusak di pesanan JBL7K9M2' }],
    noDbCall
  );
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

test('buildChatFallback maps operational FAQ and greetings to INFO_FAQ without triggering TANYA_TARIF or OUT_OF_DOMAIN', async () => {
  const hours = await buildChatFallback(
    's-faq-1',
    [{ role: 'user', content: 'Jam buka JB Laundry jam berapa?' }],
    noDbCall
  );
  assert.equal(hours.message.meta.classifier_top_intent, 'INFO_FAQ');
  assert.match(hours.message.text, /07\.00–21\.00 WIB/);

  const location = await buildChatFallback(
    's-faq-2',
    [{ role: 'user', content: 'Alamat outlet dimana kak?' }],
    noDbCall
  );
  assert.equal(location.message.meta.classifier_top_intent, 'INFO_FAQ');
  assert.match(location.message.text, /Form Pick-Up/);

  const payment = await buildChatFallback(
    's-faq-3',
    [{ role: 'user', content: 'Bisa bayar pakai QRIS atau transfer BCA?' }],
    noDbCall
  );
  assert.equal(payment.message.meta.classifier_top_intent, 'INFO_FAQ');
  assert.match(payment.message.text, /QRIS/);

  const greeting = await buildChatFallback('s-faq-4', [{ role: 'user', content: 'Halo kak' }], noDbCall);
  assert.equal(greeting.message.meta.classifier_top_intent, 'INFO_FAQ');

  const nightGreeting = await buildChatFallback(
    's-faq-5',
    [{ role: 'user', content: 'Selamat malam admin!' }],
    noDbCall
  );
  assert.equal(nightGreeting.message.meta.classifier_top_intent, 'INFO_FAQ');

  const unrelated = await buildChatFallback(
    's-faq-6',
    [{ role: 'user', content: 'Buatkan resep nasi goreng' }],
    noDbCall
  );
  assert.equal(unrelated.message.meta.classifier_top_intent, 'OUT_OF_DOMAIN');
});

test('buildChatFallback splits price_table sub-tables and loads dynamic DB tariffs filtering price > 0', async () => {
  const setrika = await buildChatFallback(
    's-price-1',
    [{ role: 'user', content: 'Berapa tarif setrika saja dan treatment noda?' }],
    noDbCall
  );
  const setrikaBlock = setrika.message.blocks[0] as { type: string; groups: Array<{ items: Array<{ label: string }> }> };
  assert.equal(setrikaBlock.type, 'price_table');
  assert.ok(setrikaBlock.groups[0].items.some((item) => item.label === 'Setrika Express'));
  assert.ok(!setrikaBlock.groups[0].items.some((item) => item.label === 'Cuci Komplit Reguler'));

  const satuan = await buildChatFallback(
    's-price-2',
    [{ role: 'user', content: 'Harga cuci bed cover satuan dan dry clean berapa?' }],
    noDbCall
  );
  const satuanBlock = satuan.message.blocks[0] as { type: string; groups: Array<{ items: Array<{ label: string }> }> };
  assert.equal(satuanBlock.type, 'price_table');
  assert.ok(satuanBlock.groups[0].items.some((item) => item.label === 'Dry Clean'));

  const dynamic = await buildChatFallback(
    's-price-3',
    [{ role: 'user', content: 'Tarif cuci kiloan dan cuci saja berapa?' }],
    async () => mockServices
  );
  assert.equal(dynamic.message.meta.kb_source, 'db_dynamic_fallback');
  const dynamicBlock = dynamic.message.blocks[0] as {
    type: string;
    groups: Array<{ items: Array<{ label: string; price: string }> }>;
  };
  const labels = dynamicBlock.groups[0].items.map((item) => item.label);
  assert.ok(labels.includes('Cuci Komplit Reguler Promo'));
  assert.ok(labels.includes('Cuci Kering / Cuci Saja (Tanpa Setrika)'));
  assert.ok(!labels.includes('Khusus Setrika (Tanpa Cuci)'));
});

test('enrichChatServerAction fills missing or invalid LOOKUP_ORDER order_id from user message when valid', () => {
  const orderId = '6f1c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f';

  assert.deepEqual(
    enrichChatServerAction({ type: 'LOOKUP_ORDER', order_id: null }, 'Tolong cek #jbl7k9m2 ya'),
    { type: 'LOOKUP_ORDER', order_id: 'JBL7K9M2' }
  );
  assert.deepEqual(
    enrichChatServerAction({ type: 'LOOKUP_ORDER', order_id: '' }, `Nota saya https://jblaundry.example/nota/${orderId}`),
    { type: 'LOOKUP_ORDER', order_id: orderId }
  );
  assert.deepEqual(
    enrichChatServerAction({ type: 'LOOKUP_ORDER', order_id: 'JBL-20261212-001' }, 'Tolong cek JBL7K9M2 ya'),
    { type: 'LOOKUP_ORDER', order_id: 'JBL7K9M2' }
  );
  assert.deepEqual(
    enrichChatServerAction({ type: 'LOOKUP_ORDER', order_id: 'JBL8P3Q4' }, 'Cek #jbl7k9m2'),
    { type: 'LOOKUP_ORDER', order_id: 'JBL8P3Q4' }
  );
});
