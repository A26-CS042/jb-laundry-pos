import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Order, Prisma } from '@prisma/client';
import {
  Api,
  bearerFor,
  CHAT_OK,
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
  // POST /chat dan nota publik diuji tanpa token, sama seperti pelanggan di widget chat.
  ({ api, request, close } = await startApp({ asRole: null }));
});
beforeEach(async () => {
  await resetDatabase();
  stub.setMode('ok');
  stub.setChatReply();
  stub.calls.length = 0;
});
after(async () => {
  await close();
  await stub.stop();
  await prisma.$disconnect();
});

interface LookupAction {
  order_id?: string | null;
  customer_name?: string | null;
}

/** Balasan FastAPI TANYA_STATUS dengan server_action LOOKUP_ORDER sesuai ServerAction di ai-service. */
const lookupReply = (action: LookupAction) => ({
  ...CHAT_OK,
  message: {
    ...CHAT_OK.message,
    text: 'Baik Kak, kami cek status cuciannya ya.',
    blocks: [],
    meta: {
      ...CHAT_OK.message.meta,
      routing_zone: 'llm_adjudication',
      classifier_top_intent: 'TANYA_STATUS',
      resolved_intents: ['TANYA_STATUS'],
      source_label: 'Lacak cucian',
      rag_used: false,
      retrieved_doc_ids: [],
    },
    quick_replies: [],
  },
  server_action: { type: 'LOOKUP_ORDER', order_id: null, customer_name: null, complaint_summary: null, ...action },
});

const askStatus = (
  action: LookupAction,
  message = 'Kak, cek status cucian saya dong',
  headers: Record<string, string> = {}
) => {
  stub.setChatReply(lookupReply(action));
  return request('POST', '/chat', { body: { session_id: 'sess-lookup', message }, headers });
};

const seedOrder = (n: number, overrides: Partial<Prisma.OrderCreateInput> = {}): Promise<Order> =>
  prisma.order.create({
    data: {
      order_code: `JBL-20261208-00${n}`,
      tracking_code: `JBL7K9M${n + 1}`,
      ...customer(n),
      clothing_type: 'BIASA',
      laundry_type: 'REGULER',
      additional_service: 'TIDAK_ADA',
      weight_kg: new Prisma.Decimal(3),
      price_per_kg: 7000,
      kiloan_subtotal: 21000,
      total_price: 21000,
      created_at: new Date(`2026-12-08T0${n}:00:00Z`),
      ...overrides,
    },
  });

const latestChatLog = () => prisma.aiParsingLog.findFirstOrThrow({ orderBy: { created_at: 'desc' } });

describe('POST /chat LOOKUP_ORDER (endpoint publik)', () => {
  let orders: Order[];

  beforeEach(async () => {
    orders = [
      await seedOrder(1),
      await seedOrder(2, { order_status: 'READY', payment_status: 'PAID' }),
      await seedOrder(3, { order_status: 'PROCESSING' }),
    ];
  });

  /**
   * Data yang diisi backend dari database tidak boleh memuat pesanan selain `shown`.
   * Tanpa `shown`, respons juga tidak boleh memuat tautan nota sama sekali.
   */
  const assertNoOtherOrders = (body: any, shown: Order | null = null): void => {
    const serialized = JSON.stringify(body);
    const resultText = JSON.stringify(body.data.server_action_result);
    for (const order of orders.filter((o) => o.id !== shown?.id)) {
      assert.equal(serialized.includes(order.id), false, `UUID ${order.order_code} bocor`);
      assert.equal(resultText.includes(order.order_code), false, `${order.order_code} bocor`);
      assert.equal(resultText.includes(order.customer_name), false, `${order.customer_name} bocor`);
    }
    if (!shown) {
      assert.equal(serialized.includes('/nota/'), false, 'tautan nota bocor');
    }
  };

  test('partial customer name never returns orders, UUIDs, or nota links', async () => {
    for (const customer_name of ['demo', 'Pelanggan', 'a', '%']) {
      const r = await askStatus({ customer_name }, `Cek cucian atas nama ${customer_name}`);
      assert.equal(r.status, 200);
      assert.deepEqual(r.json.data.server_action_result, {
        type: 'LOOKUP_ORDER',
        found: false,
        matched_by: null,
        reason: 'ORDER_REFERENCE_REQUIRED',
        orders: [],
      });
      assertNoOtherOrders(r.json);
      assert.equal((await latestChatLog()).order_id, null);
    }
  });

  test('generic, partial, or sequential order references are rejected', async () => {
    for (const order_id of [
      'JBL',
      'JBL-20261208',
      'JBL-20261208-00',
      'JBL-20261208-001',
      '#jbl-20261208-002',
      'JBL-20261208-%',
      '%',
      'JB-205',
      'Pelanggan Demo 1',
    ]) {
      const r = await askStatus({ order_id });
      assert.equal(r.status, 200);
      assert.equal(r.json.data.server_action_result.found, false, order_id);
      assert.equal(r.json.data.server_action_result.reason, 'INVALID_ORDER_REFERENCE', order_id);
      assert.deepEqual(r.json.data.server_action_result.orders, []);
      assertNoOtherOrders(r.json);
    }
  });

  test('exact 8-char tracking code (with # prefix, any case) returns only a non-PII status summary', async () => {
    const target = orders[1];
    const r = await askStatus({ order_id: '#jbl7k9m3' }, 'Kak, pesanan #jbl7k9m3 sudah selesai?');
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.data.server_action_result, {
      type: 'LOOKUP_ORDER',
      found: true,
      matched_by: 'TRACKING_CODE',
      reason: null,
      orders: [
        {
          order_code: 'JBL-20261208-002',
          tracking_code: 'JBL7K9M3',
          order_status: 'READY',
          payment_status: 'PAID',
          created_at: '2026-12-08T02:00:00.000Z',
        },
      ],
    });
    assertNoOtherOrders(r.json, target);

    // UUID, tautan nota, nama pelanggan, dan nominal tagihan tidak ikut dikirim.
    const serialized = JSON.stringify(r.json);
    for (const secret of [target.id, '/nota/', target.customer_name, 'total_price']) {
      assert.equal(serialized.includes(secret), false, `${secret} bocor`);
    }

    // Log internal tetap tertaut ke pesanan yang ditanyakan.
    assert.equal((await latestChatLog()).order_id, target.id);
  });

  test('order UUID from the nota link returns the receipt summary of that order only', async () => {
    const target = orders[2];
    const r = await askStatus({ order_id: target.id.toUpperCase() });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.data.server_action_result, {
      type: 'LOOKUP_ORDER',
      found: true,
      matched_by: 'ORDER_ID',
      reason: null,
      orders: [
        {
          id: target.id,
          order_code: 'JBL-20261208-003',
          tracking_code: 'JBL7K9M4',
          order_status: 'PROCESSING',
          payment_status: 'UNPAID',
          created_at: '2026-12-08T03:00:00.000Z',
          customer_name: 'Pelanggan Demo 3',
          total_price: 21000,
          receipt_url: `http://localhost:5173/nota/${target.id}`,
        },
      ],
    });
    assertNoOtherOrders(r.json, target);

    // Pemegang UUID memang sudah bisa membuka nota publik yang sama.
    const receipt = await api('GET', `/orders/${target.id}/receipt`);
    assert.equal(receipt.status, 200);
    assert.equal(receipt.json.data.order_code, 'JBL-20261208-003');
    assert.equal(receipt.json.data.tracking_code, 'JBL7K9M4');
  });

  test('customer_name beside a valid tracking code does not widen the result', async () => {
    const target = orders[0];
    const r = await askStatus({ order_id: 'JBL7K9M2', customer_name: 'Pelanggan Demo' });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.server_action_result.matched_by, 'TRACKING_CODE');
    assert.deepEqual(
      r.json.data.server_action_result.orders.map((o: { tracking_code: string }) => o.tracking_code),
      ['JBL7K9M2']
    );
    assertNoOtherOrders(r.json, target);
    assert.equal(JSON.stringify(r.json).includes(target.id), false);
  });

  test('a cashier session token does not widen the public lookup', async () => {
    const staff = bearerFor('STAFF');
    const byName = await askStatus({ customer_name: 'Pelanggan Demo' }, 'Cek cucian atas nama Pelanggan Demo', staff);
    assert.equal(byName.status, 200);
    assert.equal(byName.json.data.server_action_result.reason, 'ORDER_REFERENCE_REQUIRED');
    assertNoOtherOrders(byName.json);

    const byCode = await askStatus({ order_id: 'JBL7K9M2' }, 'Cek lacak JBL7K9M2', staff);
    assert.equal(byCode.status, 200);
    assert.equal(byCode.json.data.server_action_result.matched_by, 'TRACKING_CODE');
    assertNoOtherOrders(byCode.json, orders[0]);
    assert.equal(JSON.stringify(byCode.json).includes(orders[0].id), false);
  });

  test('well-formed but unknown references report NOT_FOUND', async () => {
    for (const order_id of ['JBL9Z8X7', '00000000-0000-4000-8000-000000000000']) {
      const r = await askStatus({ order_id });
      assert.equal(r.status, 200);
      assert.equal(r.json.data.server_action_result.found, false);
      assert.equal(r.json.data.server_action_result.reason, 'NOT_FOUND', order_id);
      assertNoOtherOrders(r.json);
    }
  });

  test('non-string order_id from upstream returns ORDER_REFERENCE_REQUIRED without 500', async () => {
    for (const badOrderId of [12345, { code: 'JBL7K9M2' }]) {
      const r = await askStatus({ order_id: badOrderId as unknown as string });
      assert.equal(r.status, 200);
      assert.equal(r.json.data.server_action_result.found, false);
      assert.equal(r.json.data.server_action_result.reason, 'ORDER_REFERENCE_REQUIRED');
      assertNoOtherOrders(r.json);
    }
  });

  test('local fallback while FastAPI is offline resolves tracking code or UUID and rejects names/sequential codes', async () => {
    await stub.stop();
    try {
      const byName = await api('POST', '/chat', {
        session_id: 'sess-lookup',
        message: 'Kak, cek status cucian atas nama Demo',
      });
      assert.equal(byName.status, 200);
      assert.equal(byName.json.meta.is_fallback, true);
      assert.equal(byName.json.data.server_action_result.reason, 'ORDER_REFERENCE_REQUIRED');
      assertNoOtherOrders(byName.json);

      const bySequential = await api('POST', '/chat', {
        session_id: 'sess-lookup',
        message: 'Cek status JBL-20261208-002',
      });
      assert.equal(bySequential.status, 200);
      assert.equal(bySequential.json.meta.is_fallback, true);
      assert.equal(bySequential.json.data.server_action_result.reason, 'ORDER_REFERENCE_REQUIRED');
      assertNoOtherOrders(bySequential.json);

      const targetByCode = orders[1];
      const byCode = await api('POST', '/chat', {
        session_id: 'sess-lookup',
        message: 'Kak, cek status cucian #JBL7K9M3 dong',
      });
      assert.equal(byCode.status, 200);
      assert.equal(byCode.json.meta.is_fallback, true);
      assert.deepEqual(byCode.json.data.server_action_result, {
        type: 'LOOKUP_ORDER',
        found: true,
        matched_by: 'TRACKING_CODE',
        reason: null,
        orders: [
          {
            order_code: 'JBL-20261208-002',
            tracking_code: 'JBL7K9M3',
            order_status: 'READY',
            payment_status: 'PAID',
            created_at: '2026-12-08T02:00:00.000Z',
          },
        ],
      });
      assertNoOtherOrders(byCode.json, targetByCode);
      const serializedByCode = JSON.stringify(byCode.json);
      for (const secret of [targetByCode.id, '/nota/', targetByCode.customer_name, 'total_price']) {
        assert.equal(serializedByCode.includes(secret), false, `${secret} bocor di fallback`);
      }

      const targetByUuid = orders[2];
      const byUuid = await api('POST', '/chat', {
        session_id: 'sess-lookup',
        message: `Lacak pesanan ${targetByUuid.id.toUpperCase()}`,
      });
      assert.equal(byUuid.status, 200);
      assert.equal(byUuid.json.meta.is_fallback, true);
      assert.deepEqual(byUuid.json.data.server_action_result, {
        type: 'LOOKUP_ORDER',
        found: true,
        matched_by: 'ORDER_ID',
        reason: null,
        orders: [
          {
            id: targetByUuid.id,
            order_code: 'JBL-20261208-003',
            tracking_code: 'JBL7K9M4',
            order_status: 'PROCESSING',
            payment_status: 'UNPAID',
            created_at: '2026-12-08T03:00:00.000Z',
            customer_name: 'Pelanggan Demo 3',
            total_price: 21000,
            receipt_url: `http://localhost:5173/nota/${targetByUuid.id}`,
          },
        ],
      });
      assertNoOtherOrders(byUuid.json, targetByUuid);
    } finally {
      await stub.start();
    }
  });
});
