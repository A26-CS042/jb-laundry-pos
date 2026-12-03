import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Api, createFastApiStub, DEMAND_OK, prisma, resetDatabase, startApp, STUB_SLOW_MS } from './helpers';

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

describe('POST /ai/parse-whatsapp', () => {
  test('forwards to FastAPI and persists the inference log', async () => {
    const r = await parse('Halo kak, mau cuci kiloan 5 kg reguler ya, dijemput sore');
    assert.equal(r.status, 200);
    assert.equal(r.json.data.intent, 'PEMESANAN');
    assert.equal(r.json.meta.is_fallback, false);
    assert.deepEqual(stub.calls[0], { path: '/api/v1/parse-chat', body: { text: 'Halo kak, mau cuci kiloan 5 kg reguler ya, dijemput sore' } });

    const log = await prisma.aiParsingLog.findUniqueOrThrow({ where: { id: r.json.meta.log_id } });
    assert.equal(log.is_fallback, false);
    assert.equal(log.detected_intent, 'PEMESANAN');
    assert.equal(log.confidence_score, 0.94);
    assert.equal(log.raw_chat_text, 'Halo kak, mau cuci kiloan 5 kg reguler ya, dijemput sore');
  });

  test('FastAPI error falls back to the local parser and is logged as fallback', async () => {
    stub.setMode('error');
    const r = await parse('Kak, cek status cucian saya sudah selesai belum?');
    assert.equal(r.status, 200);
    assert.equal(r.json.meta.is_fallback, true);
    assert.equal(r.json.data.intent, 'TANYA_STATUS');
    assert.equal(r.json.data.entities.needs_manual_review, true);

    const log = await prisma.aiParsingLog.findUniqueOrThrow({ where: { id: r.json.meta.log_id } });
    assert.equal(log.is_fallback, true);
  });

  test('FastAPI timeout falls back within the time budget', async () => {
    stub.setMode('slow');
    const r = await parse('mau cuci 4,5 kg kilat');
    assert.equal(r.status, 200);
    assert.equal(r.json.meta.is_fallback, true);
    assert.equal(r.json.data.entities.estimated_weight_kg, 4.5);
    assert.equal(r.json.data.entities.service_code, 'CKK');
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
  test('uses the FastAPI demand forecast when it is available', async () => {
    const r = await api('GET', '/dashboard/load-projection?date=2026-12-01');
    assert.equal(r.status, 200);
    assert.equal(r.json.data.source, 'MODEL');
    assert.equal(r.json.data.is_fallback, false);
    assert.equal(r.json.data.predicted_orders, DEMAND_OK.predicted_orders);
    assert.equal(r.json.data.predicted_weight_kg, DEMAND_OK.predicted_total_kg);
    assert.deepEqual(stub.calls[0], { path: '/api/v1/predict-demand', body: { date: '2026-12-01' } });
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
