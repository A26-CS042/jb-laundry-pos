import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveClampedPositiveInt } from '../src/config/env';
import {
  buildPaymentReminderTemplate,
  buildReadyPickupTemplate,
  ensureReceiptUrlInDraft,
  generateContextualDraft,
  stripEmojis,
} from '../src/services/aiDraft.service';
import { OrderWithTransactions, Receipt, ReceiptServiceInfo } from '../src/services/receipt.service';
import { draftMessageSchema } from '../src/validations/ai.validation';

const sampleOrder: OrderWithTransactions = {
  id: '00000000-0000-4000-8000-000000000101',
  order_code: 'JBL-20261215-001',
  tracking_code: 'JBL7K9M2',
  customer_name: 'Pelanggan Demo',
  customer_phone: '081200000001',
  pickup_address: null,
  order_source: 'WALK_IN',
  clothing_type: 'BIASA',
  laundry_type: 'REGULER',
  additional_service: 'LAINNYA',
  weight_kg: 3.5 as unknown as OrderWithTransactions['weight_kg'],
  price_per_kg: 5000,
  kiloan_subtotal: 18000,
  additional_fee: 0,
  satuan_price: 0,
  total_price: 18000,
  estimated_completion_at: new Date('2026-12-17T08:00:00Z'),
  estimate_source: 'SLA',
  raw_whatsapp_text: null,
  ai_intent_result: null,
  ai_extracted_metadata: null,
  order_status: 'READY',
  status_reason: null,
  payment_status: 'UNPAID',
  notes: null,
  created_by: null,
  created_at: new Date('2026-12-15T08:00:00Z'),
  updated_at: new Date('2026-12-15T08:00:00Z'),
  transactions: [
    {
      id: '00000000-0000-4000-8000-000000000201',
      order_id: '00000000-0000-4000-8000-000000000101',
      payment_method: 'CASH',
      amount: 10000,
      paid_at: new Date('2026-12-15T08:00:00Z'),
      idempotency_key: null,
      recorded_by: null,
      notes: null,
      created_at: new Date('2026-12-15T08:00:00Z'),
    },
  ],
};

const sampleInfo: ReceiptServiceInfo = {
  laundry: { name: 'Cuci Komplit Reguler', default_duration_hours: 72 },
  additional: { name: 'Cuci Kering / Cuci Saja (Tanpa Setrika)', default_duration_hours: 48 },
};

const sampleReceipt: Receipt = {
  id: sampleOrder.id,
  order_code: sampleOrder.order_code,
  tracking_code: sampleOrder.tracking_code,
  business_name: 'JB Laundry',
  customer_name: sampleOrder.customer_name,
  customer_phone_masked: '0812****0001',
  order_source: 'WALK_IN',
  order_status: 'READY',
  created_at: sampleOrder.created_at,
  service: {
    clothing_type: 'BIASA',
    laundry_type: 'REGULER',
    laundry_type_name: 'Cuci Komplit Reguler',
    additional_service: 'LAINNYA',
    additional_service_name: 'Cuci Kering / Cuci Saja (Tanpa Setrika)',
    weight_kg: 3.5,
  },
  pricing: {
    price_per_kg: 5000,
    kiloan_subtotal: 18000,
    additional_fee: 0,
    satuan_price: 0,
    total_price: 18000,
  },
  payment: {
    status: 'UNPAID',
    amount_paid: 10000,
    amount_due: 8000,
    methods: ['CASH'],
    last_paid_at: sampleOrder.created_at,
  },
  estimated_completion: { at: sampleOrder.estimated_completion_at, source: 'SLA' },
  receipt_url: `https://jblaundry.example.com/nota/${sampleOrder.id}`,
};

test('resolveClampedPositiveInt enforces max ceiling with default fallback', (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  assert.equal(resolveClampedPositiveInt(undefined, 6000, 7000, 'FASTAPI_LLM_TIMEOUT_MS'), 6000);
  assert.equal(resolveClampedPositiveInt('6500', 6000, 7000, 'FASTAPI_LLM_TIMEOUT_MS'), 6500);
  assert.equal(resolveClampedPositiveInt('12000', 6000, 7000, 'FASTAPI_LLM_TIMEOUT_MS'), 7000);
  assert.equal(warn.mock.callCount(), 1);
});

test('stripEmojis removes emojis and ensureReceiptUrlInDraft appends missing URL', () => {
  assert.equal(stripEmojis('Halo Kak! ✨ Cucian selesai 😊'), 'Halo Kak! Cucian selesai');
  const url = 'https://jblaundry.example.com/nota/abc';
  assert.equal(ensureReceiptUrlInDraft('Halo Kak', url), `Halo Kak\n\nNota digital: ${url}`);
  assert.equal(ensureReceiptUrlInDraft(`Cek ${url}`, url), `Cek ${url}`);
});

test('buildReadyPickupTemplate and buildPaymentReminderTemplate format amount_due and receipt_url', () => {
  const ready = buildReadyPickupTemplate(sampleReceipt);
  assert.match(ready, /siap diambil/);
  assert.match(ready, /8\.000/);
  assert.match(ready, /nota\//);

  const reminder = buildPaymentReminderTemplate(sampleReceipt);
  assert.match(reminder, /sisa tagihan sebesar Rp8\.000/);
  assert.match(reminder, /nota\//);
});

test('generateContextualDraft supports ORDER_CONFIRMATION LLM, offline receipt fallback, READY_PICKUP, CHURN_WINBACK, and manual mode', async () => {
  const llmRes = await generateContextualDraft(
    { context: 'ORDER_CONFIRMATION', order_id: sampleOrder.id },
    {
      loadOrderById: async () => ({ order: sampleOrder, info: sampleInfo }),
      findLatestCustomerOrder: async () => null,
      postFastApiDraft: async () => ({ draft_text: 'Halo Kak! 👍 Pesanan diproses.', is_fallback: false }),
      now: () => new Date('2026-12-15T08:00:00Z'),
    }
  );
  assert.equal(llmRes.source, 'FASTAPI_LLM');
  assert.equal(llmRes.is_fallback, false);
  assert.ok(!llmRes.draft_text.includes('👍'));
  assert.ok(llmRes.draft_text.includes(llmRes.receipt_url!));
  assert.ok(llmRes.wa_link?.startsWith('https://wa.me/6281200000001?text='));

  const fallbackRes = await generateContextualDraft(
    { context: 'ORDER_CONFIRMATION', order_id: sampleOrder.id },
    {
      loadOrderById: async () => ({ order: sampleOrder, info: sampleInfo }),
      findLatestCustomerOrder: async () => null,
      postFastApiDraft: async () => {
        throw new Error('timeout');
      },
      now: () => new Date('2026-12-15T08:00:00Z'),
    }
  );
  assert.equal(fallbackRes.source, 'FALLBACK_RECEIPT');
  assert.equal(fallbackRes.is_fallback, true);
  assert.match(fallbackRes.draft_text, /Cuci Kering \/ Cuci Saja/);

  const winbackRes = await generateContextualDraft(
    { context: 'CHURN_WINBACK', customer_phone: '6281200000001' },
    {
      loadOrderById: async () => ({ order: sampleOrder, info: sampleInfo }),
      findLatestCustomerOrder: async () => ({
        customer_name: 'Pelanggan Demo',
        created_at: new Date('2026-11-25T05:00:00Z'),
      }),
      postFastApiDraft: async () => ({}),
      now: () => new Date('2026-12-15T05:00:00Z'),
    }
  );
  assert.equal(winbackRes.source, 'LOCAL_TEMPLATE');
  assert.match(winbackRes.draft_text, /20 hari yang lalu/);
  assert.ok(winbackRes.wa_link?.startsWith('https://wa.me/6281200000001?text='));

  const manualFallbackRes = await generateContextualDraft(
    {
      context: 'ORDER_CONFIRMATION',
      customer_name: 'Pelanggan Manual',
      service_name: 'Cuci Kering / Cuci Saja',
      total_price: 15000,
      estimated_completion: '17 Des 2026, 15.00 WIB',
      payment_status: 'BELUM_LUNAS',
    },
    {
      loadOrderById: async () => ({ order: sampleOrder, info: sampleInfo }),
      findLatestCustomerOrder: async () => null,
      postFastApiDraft: async () => {
        throw new Error('offline');
      },
      now: () => new Date('2026-12-15T08:00:00Z'),
    }
  );
  assert.equal(manualFallbackRes.source, 'LOCAL_TEMPLATE');
  assert.equal(manualFallbackRes.is_fallback, true);
  assert.match(manualFallbackRes.draft_text, /Rp15\.000/);
});

test('draftMessageSchema validates order_id, CHURN_WINBACK, and manual payloads cleanly', () => {
  assert.equal(draftMessageSchema.validate({ order_id: sampleOrder.id }).error, undefined);
  assert.equal(
    draftMessageSchema.validate({ context: 'CHURN_WINBACK', customer_phone: '081200000001' }).error,
    undefined
  );
  assert.equal(
    draftMessageSchema.validate({
      customer_name: 'Demo',
      service_name: 'Cuci Komplit Reguler',
      total_price: 21000,
      estimated_completion: 'Besok 17:00 WIB',
    }).error,
    undefined
  );
  assert.ok(draftMessageSchema.validate({ context: 'READY_PICKUP' }).error !== undefined);
  assert.ok(draftMessageSchema.validate({ context: 'CHURN_WINBACK' }).error !== undefined);
  assert.ok(draftMessageSchema.validate({ customer_name: 'Demo' }).error !== undefined);
});
