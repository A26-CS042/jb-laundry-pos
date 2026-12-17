import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import { orderCodePrefix } from '../../src/utils/orderCode';
import {
  Api,
  createFastApiStub,
  customer,
  prisma,
  RawRequest,
  resetDatabase,
  startApp,
} from './helpers';

let api: Api;
let request: RawRequest;
let close: () => Promise<void>;
const stub = createFastApiStub();

before(async () => {
  await stub.start();
  ({ api, request, close } = await startApp({ asRole: 'OWNER' }));
});

beforeEach(async () => {
  await resetDatabase();
  stub.setMode('ok');
  stub.calls.length = 0;
  stub.callHeaders.length = 0;
});

after(async () => {
  await close();
  await stub.stop();
  await prisma.$disconnect();
});

describe('CS042-127: Readiness Probe, X-Request-Id Tracing & order_code > 999', () => {
  test('GET /api/v1/health/ready verifies database readiness and optional AI degraded status', async () => {
    const dbOnly = await request('GET', '/health/ready');
    assert.equal(dbOnly.status, 200);
    assert.equal(dbOnly.json.data.status, 'ready');
    assert.equal(dbOnly.json.data.checks.database.status, 'up');

    const withAiOk = await request('GET', '/health/ready?check_ai=true');
    assert.equal(withAiOk.status, 200);
    assert.equal(withAiOk.json.data.status, 'ready');
    assert.equal(withAiOk.json.data.checks.ai_service.status, 'up');

    stub.setMode('error');
    const withAiDown = await request('GET', '/health/ready?check_ai=true');
    assert.equal(withAiDown.status, 200);
    assert.equal(withAiDown.json.data.status, 'degraded');
    assert.equal(withAiDown.json.data.checks.database.status, 'up');
    assert.equal(withAiDown.json.data.checks.ai_service.status, 'down');
  });

  test('X-Request-Id is echoed in responses, sanitized on invalid headers, and forwarded to FastAPI', async () => {
    const inboundId = 'trace-e2e-req-0001';
    const chatRes = await request('POST', '/chat', {
      headers: { 'X-Request-Id': inboundId },
      body: { session_id: 'sess-trace-01', message: 'Berapa tarif reguler?' },
    });
    assert.equal(chatRes.status, 200);
    assert.equal(chatRes.headers.get('x-request-id'), inboundId);
    assert.equal(stub.calls.length, 1);
    assert.equal(stub.callHeaders[0]['x-request-id'], inboundId);

    const sanitizedRes = await request('GET', '/health', {
      headers: { 'X-Request-Id': 'bad' },
    });
    assert.equal(sanitizedRes.status, 200);
    const returnedId = sanitizedRes.headers.get('x-request-id');
    assert.ok(returnedId && returnedId !== 'bad' && returnedId.length >= 8);
  });

  test('createOrder generates sequential order_code past 999 (999 -> 1000 -> 1001)', async () => {
    const prefix = orderCodePrefix(new Date());
    await prisma.order.create({
      data: {
        order_code: `${prefix}999`,
        tracking_code: 'JBL9999A',
        ...customer(9),
        clothing_type: 'BIASA',
        laundry_type: 'REGULER',
        additional_service: 'TIDAK_ADA',
        weight_kg: new Prisma.Decimal(2),
        price_per_kg: 7000,
        kiloan_subtotal: 14000,
        total_price: 14000,
      },
    });

    const r1000 = await api('POST', '/orders', {
      ...customer(1),
      clothing_type: 'BIASA',
      laundry_type: 'REGULER',
      weight_kg: 2,
    });
    assert.equal(r1000.status, 201);
    assert.equal(r1000.json.data.order_code, `${prefix}1000`);

    const r1001 = await api('POST', '/orders', {
      ...customer(2),
      clothing_type: 'BIASA',
      laundry_type: 'REGULER',
      weight_kg: 3,
    });
    assert.equal(r1001.status, 201);
    assert.equal(r1001.json.data.order_code, `${prefix}1001`);
  });
});
