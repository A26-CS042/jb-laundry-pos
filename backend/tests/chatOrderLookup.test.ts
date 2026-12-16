import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import {
  ChatOrderFinder,
  ChatOrderRow,
  lookupOrderForChat,
  resolveOrderReference,
  toChatOrderReceiptItem,
} from '../src/services/chatOrderLookup.service';
import { WebsiteChatServerAction } from '../src/types/aiDs.types';

// Data sintetis.
const ORDER_ID = '6f1c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f';

const row: ChatOrderRow = {
  id: ORDER_ID,
  order_code: 'JBL-20261208-003',
  tracking_code: 'JBL7K9M2',
  customer_name: 'Pelanggan Demo 3',
  order_status: 'PROCESSING',
  payment_status: 'UNPAID',
  total_price: 35000,
  created_at: new Date('2026-12-08T03:00:00Z'),
};

const lookup = (fields: Omit<WebsiteChatServerAction, 'type'>): WebsiteChatServerAction => ({
  type: 'LOOKUP_ORDER',
  ...fields,
});

const recordingFinder = (result: ChatOrderRow | null = row) => {
  const calls: Prisma.OrderWhereUniqueInput[] = [];
  const finder: ChatOrderFinder = async (where) => {
    calls.push(where);
    return result;
  };
  return { calls, finder };
};

test('resolveOrderReference only accepts an order UUID or an 8-char tracking code', () => {
  assert.deepEqual(resolveOrderReference(lookup({ order_id: ORDER_ID.toUpperCase() })), { kind: 'ORDER_ID', id: ORDER_ID });
  assert.deepEqual(resolveOrderReference(lookup({ order_id: ' #jbl7k9m2 ' })), {
    kind: 'TRACKING_CODE',
    trackingCode: 'JBL7K9M2',
  });
  assert.deepEqual(resolveOrderReference(lookup({ order_id: 'jbl-7k9m2' })), {
    kind: 'TRACKING_CODE',
    trackingCode: 'JBL7K9M2',
  });
  assert.deepEqual(resolveOrderReference(lookup({})), { kind: 'MISSING' });
  assert.deepEqual(resolveOrderReference(lookup({ order_id: '   ', customer_name: 'Pelanggan Demo' })), { kind: 'MISSING' });
  assert.deepEqual(resolveOrderReference(lookup({ order_id: 'Pelanggan Demo 3' })), { kind: 'INVALID' });
  assert.deepEqual(resolveOrderReference(lookup({ order_id: 'JBL-20261208-003' })), { kind: 'INVALID' });
});

test('non-string order_id from upstream never throws and returns ORDER_REFERENCE_REQUIRED', async () => {
  const { calls, finder } = recordingFinder();
  const nonStrings: unknown[] = [12345, 0, true, { code: 'JBL-20261208-003' }, ['JBL-20261208-003']];
  for (const badOrderId of nonStrings) {
    const action = { type: 'LOOKUP_ORDER', order_id: badOrderId } as unknown as WebsiteChatServerAction;
    assert.deepEqual(resolveOrderReference(action), { kind: 'MISSING' });
    const { result, linkedOrderId } = await lookupOrderForChat(action, finder);
    assert.deepEqual(result, {
      type: 'LOOKUP_ORDER',
      found: false,
      matched_by: null,
      reason: 'ORDER_REFERENCE_REQUIRED',
      orders: [],
    });
    assert.equal(linkedOrderId, null);
  }
  assert.equal(calls.length, 0);
});

test('partial customer name never reaches the database nor returns order data', async () => {
  const { calls, finder } = recordingFinder();
  for (const customer_name of ['Demo', 'a', '%', 'Pelanggan Demo 3']) {
    const { result, linkedOrderId } = await lookupOrderForChat(lookup({ customer_name, order_id: null }), finder);
    assert.deepEqual(result, {
      type: 'LOOKUP_ORDER',
      found: false,
      matched_by: null,
      reason: 'ORDER_REFERENCE_REQUIRED',
      orders: [],
    });
    assert.equal(linkedOrderId, null);
  }
  assert.equal(calls.length, 0);
});

test('generic, partial, or sequential order references are rejected before querying', async () => {
  const { calls, finder } = recordingFinder();
  for (const order_id of [
    'JBL',
    'JBL-20261208',
    'JBL-20261208-003',
    '#jbl-20261208-003',
    'JBL-20261208-%',
    'JB-205',
    '%',
    'Pelanggan Demo',
  ]) {
    const { result } = await lookupOrderForChat(lookup({ order_id, customer_name: 'Pelanggan Demo' }), finder);
    assert.equal(result.found, false);
    assert.equal(result.reason, 'INVALID_ORDER_REFERENCE', order_id);
    assert.deepEqual(result.orders, []);
  }
  assert.equal(calls.length, 0);
});

test('exact 8-char tracking code returns status only, without UUID, nota link, name, or amount', async () => {
  const { calls, finder } = recordingFinder();
  const { result, linkedOrderId } = await lookupOrderForChat(
    lookup({ order_id: '#jbl7k9m2', customer_name: 'Pelanggan Demo' }),
    finder
  );

  assert.deepEqual(calls, [{ tracking_code: 'JBL7K9M2' }]);
  assert.deepEqual(result, {
    type: 'LOOKUP_ORDER',
    found: true,
    matched_by: 'TRACKING_CODE',
    reason: null,
    orders: [
      {
        order_code: 'JBL-20261208-003',
        tracking_code: 'JBL7K9M2',
        order_status: 'PROCESSING',
        payment_status: 'UNPAID',
        created_at: '2026-12-08T03:00:00.000Z',
      },
    ],
  });
  const serialized = JSON.stringify(result);
  for (const secret of [ORDER_ID, '/nota/', 'Pelanggan Demo 3', '35000']) {
    assert.equal(serialized.includes(secret), false, `leaked ${secret}`);
  }
  // Relasi log internal tetap tercatat walau UUID tidak dikirim ke klien.
  assert.equal(linkedOrderId, ORDER_ID);
});

test('order UUID from the nota link returns the receipt summary and link', async () => {
  const { calls, finder } = recordingFinder();
  const { result, linkedOrderId } = await lookupOrderForChat(lookup({ order_id: ORDER_ID.toUpperCase() }), finder);

  assert.deepEqual(calls, [{ id: ORDER_ID }]);
  assert.equal(result.found, true);
  assert.equal(result.matched_by, 'ORDER_ID');
  assert.deepEqual(result.orders, [toChatOrderReceiptItem(row)]);
  assert.equal(linkedOrderId, ORDER_ID);
});

test('toChatOrderReceiptItem builds the public nota link from the order UUID', () => {
  assert.deepEqual(toChatOrderReceiptItem(row, 'https://jblaundry.example'), {
    id: ORDER_ID,
    order_code: 'JBL-20261208-003',
    tracking_code: 'JBL7K9M2',
    order_status: 'PROCESSING',
    payment_status: 'UNPAID',
    created_at: '2026-12-08T03:00:00.000Z',
    customer_name: 'Pelanggan Demo 3',
    total_price: 35000,
    receipt_url: `https://jblaundry.example/nota/${ORDER_ID}`,
  });
});

test('unknown reference or database failure returns no order data', async (t) => {
  const missing = await lookupOrderForChat(lookup({ order_id: 'JBL9Z8X7' }), recordingFinder(null).finder);
  assert.deepEqual(missing, {
    result: { type: 'LOOKUP_ORDER', found: false, matched_by: null, reason: 'NOT_FOUND', orders: [] },
    linkedOrderId: null,
  });

  const warn = t.mock.method(console, 'warn', () => undefined);
  const failing: ChatOrderFinder = async () => {
    throw new Error('connection refused');
  };
  const failed = await lookupOrderForChat(lookup({ order_id: 'JBL7K9M2' }), failing);
  assert.equal(failed.result.reason, 'LOOKUP_UNAVAILABLE');
  assert.deepEqual(failed.result.orders, []);
  assert.equal(failed.linkedOrderId, null);
  assert.equal(warn.mock.callCount(), 1);
});
