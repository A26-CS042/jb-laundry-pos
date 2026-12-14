import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import { Api, CHAT_OK, CHURN_OK, createFastApiStub, DEMAND_OK, prisma, resetDatabase, startApp, STUB_SLOW_MS } from './helpers';

// FASTAPI_TIMEOUT_MS = 500 ms (diset oleh run.ts); stub "slow" menjawab setelah 1500 ms.
const FALLBACK_BUDGET_MS = 1200;

let api: Api;
let close: () => Promise<void>;
const stub = createFastApiStub();

before(async () => {
  await stub.start();
  ({ api, close } = await startApp());
});
beforeEach(async () => {
  await resetDatabase();
  stub.setMode('ok');
  stub.calls.length = 0;
});
after(async () => {
  await close();
  await stub.stop();
  await prisma.$disconnect();
});

const parse = (raw_chat_text: string) => api('POST', '/ai/parse-whatsapp', { raw_chat_text });

const CHURN_PAYLOAD = {
  frequency: 3,
  total_belanja_rp: 180000,
  rata_belanja_rp: 60000,
  total_berat_kg: 15,
  rata_berat_kg: 5,
  rasio_express_kilat: 0,
  rasio_satuan: 0,
  freq_layanan_tambahan: 0,
  rata_jeda_hari: 18.5,
  recency_hari: 35,
  tenure_hari: 40,
};

describe('POST /ai/parse-whatsapp', () => {
  test('forwards to FastAPI flat 3D contract and persists the inference log', async () => {
    const r = await parse('Halo kak, mau cuci kiloan 5 kg reguler ya, dijemput sore');
    assert.equal(r.status, 200);
    assert.equal(r.json.data.intent, 'PEMESANAN');
    assert.equal(r.json.data.entities.clothing_type, 'BIASA');
    assert.equal(r.json.data.entities.laundry_type, 'REGULER');
    assert.equal(r.json.data.entities.additional_service, 'TIDAK_ADA');
    assert.equal(r.json.meta.is_fallback, false);
    assert.deepEqual(stub.calls[0], { path: '/api/v1/parse-chat', body: { text: 'Halo kak, mau cuci kiloan 5 kg reguler ya, dijemput sore' } });

    const log = await prisma.aiParsingLog.findUniqueOrThrow({ where: { id: r.json.meta.log_id } });
    assert.equal(log.is_fallback, false);
    assert.equal(log.detected_intent, 'PEMESANAN');
    assert.equal(log.confidence_score, 0.94);
    assert.equal(log.raw_chat_text, 'Halo kak, mau cuci kiloan 5 kg reguler ya, dijemput sore');
  });

  test('FastAPI error falls back to local 3D parser and detects OUT_OF_DOMAIN / TANYA_STATUS', async () => {
    stub.setMode('error');
    const r = await parse('Kak, cek status cucian saya sudah selesai belum?');
    assert.equal(r.status, 200);
    assert.equal(r.json.meta.is_fallback, true);
    assert.equal(r.json.data.intent, 'TANYA_STATUS');
    assert.equal(r.json.data.entities.needs_manual_review, true);

    const ood = await parse('Tolong buatkan resep nasi goreng spesial');
    assert.equal(ood.status, 200);
    assert.equal(ood.json.data.intent, 'OUT_OF_DOMAIN');

    const log = await prisma.aiParsingLog.findUniqueOrThrow({ where: { id: r.json.meta.log_id } });
    assert.equal(log.is_fallback, true);
  });

  test('FastAPI timeout falls back within the time budget with 3D entities', async () => {
    stub.setMode('slow');
    const r = await parse('mau cuci 4,5 kg kilat');
    assert.equal(r.status, 200);
    assert.equal(r.json.meta.is_fallback, true);
    assert.equal(r.json.data.entities.estimated_weight_kg, 4.5);
    assert.equal(r.json.data.entities.laundry_type, 'KILAT');
    assert.equal(r.json.data.entities.clothing_type, 'BIASA');
    assert.ok(r.elapsedMs < FALLBACK_BUDGET_MS, `took ${r.elapsedMs} ms (stub needs ${STUB_SLOW_MS} ms)`);
    assert.equal(await prisma.aiParsingLog.count({ where: { is_fallback: true } }), 1);
  });

  test('FastAPI offline falls back and the request still succeeds', async () => {
    await stub.stop();
    try {
      const r = await parse('berapa tarif express per kg kak?');
      assert.equal(r.status, 200);
      assert.equal(r.json.meta.is_fallback, true);
      assert.equal(r.json.data.intent, 'TANYA_TARIF');
      assert.ok(r.elapsedMs < FALLBACK_BUDGET_MS, `took ${r.elapsedMs} ms`);
    } finally {
      await stub.start();
    }
  });

  test('invalid chat text is rejected by Joi and nothing is logged or forwarded', async () => {
    assert.equal((await parse('')).status, 400);
    assert.equal((await parse('ok')).status, 400);
    assert.equal((await api('POST', '/ai/parse-whatsapp', {})).status, 400);
    assert.equal(await prisma.aiParsingLog.count(), 0);
    assert.equal(stub.calls.length, 0);
  });
});

describe('GET /dashboard/load-projection', () => {
  test('uses FastAPI forecasts[] contract and passes 21-day history when DB has orders', async () => {
    await prisma.order.create({
      data: {
        order_code: 'JBL-20261128-001',
        tracking_code: 'JBL2A3B4',
        customer_name: 'Pelanggan Demo',
        customer_phone: '081200000011',
        clothing_type: 'BIASA',
        laundry_type: 'REGULER',
        additional_service: 'TIDAK_ADA',
        weight_kg: new Prisma.Decimal(4),
        price_per_kg: 7000,
        kiloan_subtotal: 28000,
        total_price: 28000,
        created_at: new Date('2026-11-28T05:00:00Z'),
      },
    });

    const r = await api('GET', '/dashboard/load-projection?date=2026-12-01');
    assert.equal(r.status, 200);
    assert.equal(r.json.data.source, 'MODEL');
    assert.equal(r.json.data.is_fallback, false);
    assert.equal(r.json.data.predicted_orders, DEMAND_OK.forecasts[0].Total_Transaksi);
    assert.equal(r.json.data.predicted_weight_kg, DEMAND_OK.forecasts[0].Total_Berat_kg);
    assert.equal(r.json.data.predicted_revenue_rp, DEMAND_OK.forecasts[0].Total_Omzet_Rp);
    assert.equal(stub.calls[0].path, '/api/v1/predict-demand');
    const body = stub.calls[0].body as { n_days: number; as_of: string; history: Array<{ Tanggal: string }> };
    assert.equal(body.as_of, '2026-11-30');
    assert.equal(body.history.length, 21);
  });

  test('FastAPI error or timeout switches to the fallback without hanging', async () => {
    stub.setMode('error');
    const failed = await api('GET', '/dashboard/load-projection?date=2026-12-01');
    assert.equal(failed.json.data.is_fallback, true);
    assert.notEqual(failed.json.data.source, 'MODEL');

    stub.setMode('slow');
    const slow = await api('GET', '/dashboard/load-projection?date=2026-12-01');
    assert.equal(slow.json.data.is_fallback, true);
    assert.ok(slow.elapsedMs < FALLBACK_BUDGET_MS, `took ${slow.elapsedMs} ms`);
  });
});

describe('POST /ai/predict-churn', () => {
  test('forwards 11 DS features to FastAPI /api/v1/predict-churn', async () => {
    const r = await api('POST', '/ai/predict-churn', CHURN_PAYLOAD);
    assert.equal(r.status, 200);
    assert.equal(r.json.data.is_churn, CHURN_OK.is_churn);
    assert.equal(r.json.data.risk_level, 'HIGH');
    assert.equal(r.json.meta.is_fallback, false);
    assert.equal(stub.calls[0].path, '/api/v1/predict-churn');
  });

  test('FastAPI error falls back to deterministic churn risk heuristic', async () => {
    stub.setMode('error');
    const high = await api('POST', '/ai/predict-churn', CHURN_PAYLOAD);
    assert.equal(high.status, 200);
    assert.equal(high.json.meta.is_fallback, true);
    assert.equal(high.json.data.risk_level, 'HIGH');

    const low = await api('POST', '/ai/predict-churn', { ...CHURN_PAYLOAD, recency_hari: 5 });
    assert.equal(low.status, 200);
    assert.equal(low.json.data.risk_level, 'LOW');
    assert.equal(low.json.data.is_churn, false);
  });

  test('rejects invalid DS feature payload via Joi', async () => {
    const r = await api('POST', '/ai/predict-churn', { frequency: 0 });
    assert.equal(r.status, 400);
    assert.equal(stub.calls.length, 0);
  });
});

describe('POST /chat', () => {
  test('forwards multi-turn messages[] to FastAPI /api/v1/chat and logs to ai_parsing_logs', async () => {
    const r = await api('POST', '/chat', {
      session_id: 'sess-demo-1',
      messages: [{ role: 'user', content: 'Express 24 jam berapa per kilo?' }],
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.message.text, CHAT_OK.message.text);
    assert.equal(r.json.data.reply, CHAT_OK.message.text);
    assert.equal(r.json.data.intent, 'TANYA_TARIF');
    assert.equal(r.json.meta.is_fallback, false);
    assert.equal(stub.calls[0].path, '/api/v1/chat');
    assert.equal(await prisma.aiParsingLog.count({ where: { detected_intent: 'TANYA_TARIF' } }), 1);
  });

  test('normalizes single message shorthand and falls back gracefully when FastAPI is offline', async () => {
    await stub.stop();
    try {
      const r = await api('POST', '/chat', {
        session_id: 'sess-demo-2',
        message: 'Saya mau laundry udah saya taruh di pos Wisma Sani',
      });
      assert.equal(r.status, 200);
      assert.equal(r.json.meta.is_fallback, true);
      assert.equal(r.json.data.intent, 'PEMESANAN');
      assert.equal(r.json.data.ui_block.type, 'action_card');
    } finally {
      await stub.start();
    }
  });

  test('rejects empty body or assistant-ending messages[] via Joi', async () => {
    assert.equal((await api('POST', '/chat', {})).status, 400);
    assert.equal(
      (await api('POST', '/chat', { messages: [{ role: 'assistant', content: 'Halo' }] })).status,
      400
    );
    assert.equal(stub.calls.length, 0);
  });
});
