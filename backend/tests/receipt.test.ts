import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Order, Prisma, Transaction } from '@prisma/client';
import {
  buildPublicOrderTrack,
  buildReceipt,
  buildWaMeUrl,
  buildWhatsAppText,
  estimateCompletion,
  ReceiptServiceInfo,
  resolveTrackReference,
} from '../src/services/receipt.service';
import { maskPhone, toWaNumber } from '../src/utils/phone';

// Data sintetis; 27 Nov 2026 03:00 UTC = Jumat 10.00 WIB.
const createdAt = new Date('2026-11-27T03:00:00Z');

const order = (overrides: Partial<Order> = {}): Order => ({
  id: '6f1c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f',
  order_code: 'JBL-20261127-001',
  tracking_code: 'JBL7K9M2',
  customer_name: 'Pelanggan Demo 1',
  customer_phone: '081200000001',
  pickup_address: 'Alamat Demo No. 1',
  order_source: 'WHATSAPP',
  clothing_type: 'BIASA',
  laundry_type: 'REGULER',
  additional_service: 'TREATMENT',
  weight_kg: new Prisma.Decimal(3.5),
  price_per_kg: 7000,
  kiloan_subtotal: 25000,
  additional_fee: 10000,
  satuan_price: 0,
  total_price: 35000,
  estimated_completion_at: null,
  estimate_source: null,
  raw_whatsapp_text: 'chat mentah demo',
  ai_intent_result: 'PEMESANAN',
  ai_extracted_metadata: null,
  order_status: 'RECEIVED',
  status_reason: null,
  payment_status: 'UNPAID',
  notes: 'catatan internal demo',
  created_by: null,
  created_at: createdAt,
  updated_at: createdAt,
  ...overrides,
});

const payment = (amount: number, method: Transaction['payment_method'], paidAt: string): Transaction => ({
  id: `trx-${amount}-${method}`,
  order_id: '6f1c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f',
  idempotency_key: null,
  payment_method: method,
  amount,
  paid_at: new Date(paidAt),
  recorded_by: null,
  notes: null,
  created_at: new Date(paidAt),
});

const info: ReceiptServiceInfo = {
  laundry: { name: 'Cuci Komplit Reguler', default_duration_hours: 72 },
  additional: { name: 'Treatment Noda / Khusus', default_duration_hours: null },
};

const BASE_URL = 'https://jblaundry.example.com';

test('toWaNumber converts local and international formats to wa.me digits', () => {
  assert.equal(toWaNumber('081200000001'), '6281200000001');
  assert.equal(toWaNumber('+6281200000001'), '6281200000001');
  assert.equal(toWaNumber('6281200000001'), '6281200000001');
  assert.equal(toWaNumber('12345'), null);
});

test('maskPhone hides the middle digits in local format', () => {
  assert.equal(maskPhone('081200000001'), '0812****0001');
  assert.equal(maskPhone('+6281200000001'), '0812****0001');
});

test('estimateCompletion prefers the DS prediction, then the SLA', () => {
  const predicted = new Date('2026-11-28T08:00:00Z');
  assert.deepEqual(estimateCompletion(order({ estimated_completion_at: predicted }), info), { at: predicted, source: 'MODEL' });
  assert.deepEqual(estimateCompletion(order(), info), { at: new Date('2026-11-30T03:00:00Z'), source: 'SLA' });
});

test('estimateCompletion keeps the stored SLA snapshot even after the tariff SLA changes', () => {
  const snapshot = new Date('2026-11-30T03:00:00Z');
  const fasterSla: ReceiptServiceInfo = { ...info, laundry: { name: 'Cuci Komplit Reguler', default_duration_hours: 24 } };
  assert.deepEqual(estimateCompletion(order({ estimated_completion_at: snapshot, estimate_source: 'SLA' }), fasterSla), {
    at: snapshot,
    source: 'SLA',
  });
  assert.deepEqual(estimateCompletion(order({ estimated_completion_at: snapshot, estimate_source: 'MODEL' }), info), {
    at: snapshot,
    source: 'MODEL',
  });
});

test('estimateCompletion for KHUSUS follows the ironing variant SLA', () => {
  const khusus = order({ laundry_type: 'KHUSUS', additional_service: 'SETRIKA_EXPRESS' });
  assert.deepEqual(estimateCompletion(khusus, { ...info, additional: { name: 'Setrika Express', default_duration_hours: null } }), {
    at: null,
    source: null,
  });
  assert.deepEqual(estimateCompletion(khusus, { ...info, additional: { name: 'Setrika Express', default_duration_hours: 24 } }), {
    at: new Date('2026-11-28T03:00:00Z'),
    source: 'SLA',
  });
});

test('public receipt masks the phone and leaves out private fields', () => {
  const receipt = buildReceipt({ ...order(), transactions: [] }, info, BASE_URL);
  const json = JSON.stringify(receipt);

  assert.equal(receipt.customer_phone_masked, '0812****0001');
  assert.equal(receipt.receipt_url, `${BASE_URL}/nota/6f1c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f`);
  assert.equal(receipt.service.weight_kg, 3.5);
  for (const secret of ['081200000001', 'Alamat Demo', 'catatan internal', 'chat mentah', 'PEMESANAN']) {
    assert.ok(!json.includes(secret), `receipt must not contain "${secret}"`);
  }
});

test('receipt payment summary sums partial payments and lists methods once', () => {
  const receipt = buildReceipt(
    {
      ...order(),
      transactions: [
        payment(10000, 'CASH', '2026-11-27T03:05:00Z'),
        payment(5000, 'CASH', '2026-11-27T04:00:00Z'),
        payment(5000, 'QRIS', '2026-11-27T05:00:00Z'),
      ],
    },
    info,
    BASE_URL
  );
  assert.equal(receipt.payment.amount_paid, 20000);
  assert.equal(receipt.payment.amount_due, 15000);
  assert.deepEqual(receipt.payment.methods, ['CASH', 'QRIS']);
  assert.deepEqual(receipt.payment.last_paid_at, new Date('2026-11-27T05:00:00Z'));
});

test('WhatsApp text has the order summary and no phone, address or notes', () => {
  const text = buildWhatsAppText(buildReceipt({ ...order(), transactions: [] }, info, BASE_URL));

  assert.match(text, /^Halo Kak Pelanggan Demo 1,/);
  assert.ok(text.includes('No. Nota: JBL-20261127-001'));
  assert.ok(text.includes('Kode Lacak: JBL7K9M2'));
  assert.ok(text.includes('Layanan: Cuci Komplit Reguler (3,5 kg)'));
  assert.ok(text.includes('Tambahan: Treatment Noda / Khusus'));
  assert.ok(text.includes('Total: Rp35.000'));
  assert.ok(text.includes('Pembayaran: Belum dibayar'));
  assert.ok(text.includes('Estimasi selesai: Senin, 30 November 2026 pukul 10.00 WIB'));
  assert.ok(text.endsWith(`Nota digital: ${BASE_URL}/nota/6f1c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f`));
  for (const secret of ['0812', 'Alamat Demo', 'catatan internal']) {
    assert.ok(!text.includes(secret), `text must not contain "${secret}"`);
  }
});

test('WhatsApp text variants for KHUSUS, SATUAN and payment states', () => {
  const khusus = buildWhatsAppText(
    buildReceipt(
      {
        ...order({ laundry_type: 'KHUSUS', additional_service: 'SETRIKA_EXPRESS', weight_kg: new Prisma.Decimal(4), payment_status: 'PAID' }),
        transactions: [payment(35000, 'QRIS', '2026-11-27T03:05:00Z')],
      },
      { laundry: { name: 'Khusus Setrika (Tanpa Cuci)', default_duration_hours: null }, additional: { name: 'Setrika Express', default_duration_hours: null } },
      BASE_URL
    )
  );
  assert.ok(khusus.includes('Layanan: Setrika Express (4 kg)'));
  assert.ok(!khusus.includes('Tambahan:'));
  assert.ok(khusus.includes('Pembayaran: Lunas (QRIS)'));
  assert.ok(khusus.includes('Estimasi selesai: akan dikonfirmasi kasir'));

  const satuan = buildWhatsAppText(
    buildReceipt(
      {
        ...order({ clothing_type: 'SATUAN', additional_service: 'TIDAK_ADA', weight_kg: new Prisma.Decimal(0), satuan_price: 35000 }),
        transactions: [payment(10000, 'CASH', '2026-11-27T03:05:00Z')],
      },
      info,
      BASE_URL
    )
  );
  assert.ok(satuan.includes('Layanan: Cucian satuan (Cuci Komplit Reguler)'));
  assert.ok(satuan.includes('Pembayaran: Dibayar Rp10.000 (Tunai), sisa Rp25.000'));
});

test('WhatsApp text for a RECEIVED order is unchanged by the status lifecycle', () => {
  const text = buildWhatsAppText(buildReceipt({ ...order(), transactions: [] }, info, BASE_URL, 'JB Laundry'));
  assert.equal(
    text,
    [
      'Halo Kak Pelanggan Demo 1,',
      'terima kasih sudah mempercayakan cucian ke JB Laundry.',
      '',
      'No. Nota: JBL-20261127-001',
      'Kode Lacak: JBL7K9M2',
      'Layanan: Cuci Komplit Reguler (3,5 kg)',
      'Tambahan: Treatment Noda / Khusus',
      'Total: Rp35.000',
      'Pembayaran: Belum dibayar',
      'Estimasi selesai: Senin, 30 November 2026 pukul 10.00 WIB',
      '',
      `Nota digital: ${BASE_URL}/nota/6f1c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f`,
    ].join('\n')
  );
});

test('WhatsApp text shows the status and drops the estimate once the laundry is ready', () => {
  const textFor = (overrides: Partial<Order>): string =>
    buildWhatsAppText(buildReceipt({ ...order(overrides), transactions: [] }, info, BASE_URL));

  const processing = textFor({ order_status: 'PROCESSING' });
  assert.ok(processing.includes('Status pesanan: Sedang diproses'));
  assert.ok(processing.includes('Estimasi selesai: Senin, 30 November 2026 pukul 10.00 WIB'));

  const expected: Array<[Partial<Order>, string]> = [
    [{ order_status: 'READY', order_source: 'WHATSAPP' }, 'Status pesanan: Siap diantar'],
    [{ order_status: 'READY', order_source: 'WALK_IN' }, 'Status pesanan: Siap diambil'],
    [{ order_status: 'COMPLETED' }, 'Status pesanan: Selesai'],
    [{ order_status: 'CANCELLED' }, 'Status pesanan: Dibatalkan'],
  ];
  for (const [overrides, line] of expected) {
    const text = textFor(overrides);
    assert.ok(text.includes(line), `${JSON.stringify(overrides)} should include "${line}"`);
    assert.ok(!text.includes('Estimasi selesai'), `${JSON.stringify(overrides)} should not show an estimate`);
  }
});

test('control characters in the customer name cannot break the message', () => {
  const text = buildWhatsAppText(
    buildReceipt({ ...order({ customer_name: 'Pelanggan\n\nDemo\t2' }), transactions: [] }, info, BASE_URL)
  );
  assert.match(text, /^Halo Kak Pelanggan Demo 2,\n/);
});

test('wa.me URL encodes the whole message', () => {
  const text = 'Halo Kak Demo,\nTotal: Rp35.000 & lunas?';
  const url = buildWaMeUrl('6281200000001', text);
  assert.ok(url.startsWith('https://wa.me/6281200000001?text='));
  assert.ok(!/\s/.test(url), 'URL must not contain raw whitespace');
  assert.deepEqual([...new URL(url).searchParams.keys()], ['text'], '& in the message must not create extra params');
  assert.equal(new URL(url).searchParams.get('text'), text);
});

test('resolveTrackReference accepts 8-char tracking codes or UUIDs and rejects sequential/partial/name inputs', () => {
  assert.deepEqual(resolveTrackReference('JBL7K9M2'), {
    kind: 'TRACKING_CODE',
    trackingCode: 'JBL7K9M2',
  });
  assert.deepEqual(resolveTrackReference(' #jbl7k9m2 '), {
    kind: 'TRACKING_CODE',
    trackingCode: 'JBL7K9M2',
  });
  assert.deepEqual(resolveTrackReference('jbl-7k9m2'), {
    kind: 'TRACKING_CODE',
    trackingCode: 'JBL7K9M2',
  });
  assert.deepEqual(resolveTrackReference('6F1C2D4E-1A2B-4C3D-8E9F-0A1B2C3D4E5F'), {
    kind: 'ORDER_ID',
    id: '6f1c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f',
  });

  for (const invalid of [
    '',
    '   ',
    'JBL-20261127-001',
    '#jbl - 20261127 - 001',
    'JBL-20261127',
    'JBL0K9M2',
    'Pelanggan Demo 1',
    'JBL-%',
    'x'.repeat(81),
  ]) {
    assert.equal(resolveTrackReference(invalid), null, `expected null for ${JSON.stringify(invalid)}`);
  }
});

test('buildPublicOrderTrack omits PII and keeps id/receipt_url exclusive to ORDER_ID lookups', () => {
  const trackedByCode = buildPublicOrderTrack(
    {
      ...order({ status_reason: 'Menunggu pelunasan' }),
      transactions: [payment(15000, 'QRIS', '2026-11-27T04:00:00Z')],
    },
    info,
    'TRACKING_CODE',
    BASE_URL
  );
  const codeJson = JSON.stringify(trackedByCode);

  assert.equal(trackedByCode.matched_by, 'TRACKING_CODE');
  assert.equal(trackedByCode.order_code, 'JBL-20261127-001');
  assert.equal(trackedByCode.tracking_code, 'JBL7K9M2');
  assert.equal(trackedByCode.status_reason, 'Menunggu pelunasan');
  assert.equal(trackedByCode.estimated_completion_at, '2026-11-30T03:00:00.000Z');
  assert.deepEqual(trackedByCode.payment, {
    status: 'UNPAID',
    amount_paid: 15000,
    amount_due: 20000,
    methods: ['QRIS'],
  });
  assert.ok(!('id' in trackedByCode));
  assert.ok(!('receipt_url' in trackedByCode));
  for (const secret of [
    '6f1c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f',
    'receipt_url',
    'Pelanggan Demo 1',
    '081200000001',
    'Alamat Demo',
    'catatan internal',
    'chat mentah',
    'PEMESANAN',
  ]) {
    assert.ok(!codeJson.includes(secret), `TRACKING_CODE payload must not contain "${secret}"`);
  }

  const trackedById = buildPublicOrderTrack({ ...order(), transactions: [] }, info, 'ORDER_ID', BASE_URL);
  const idJson = JSON.stringify(trackedById);
  assert.equal(trackedById.matched_by, 'ORDER_ID');
  assert.equal(trackedById.tracking_code, 'JBL7K9M2');
  assert.equal('id' in trackedById ? trackedById.id : undefined, '6f1c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f');
  assert.equal(
    'receipt_url' in trackedById ? trackedById.receipt_url : undefined,
    `${BASE_URL}/nota/6f1c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f`
  );
  for (const secret of ['Pelanggan Demo 1', '081200000001', 'Alamat Demo', 'catatan internal']) {
    assert.ok(!idJson.includes(secret), `ORDER_ID track payload must not contain "${secret}"`);
  }
});

test('public receipt exposes sanitized satuan_items and dry_clean_items without leaking private metadata', () => {
  const receipt = buildReceipt(
    {
      ...order({
        clothing_type: 'SATUAN',
        satuan_price: 118000,
        total_price: 118000,
        ai_extracted_metadata: {
          satuan_items: [
            {
              id: 'bed-cover',
              name: 'Bed Cover [K]',
              quantity: 1,
              unit_price: 28000,
              subtotal: 28000,
              size: 'K',
            },
            {
              id: 'sprei',
              name: 'Sprei Biasa (12 Sarung Bantal)',
              quantity: 1,
              unit_price: 30000,
              subtotal: 30000,
              sprei_type: 'BIASA',
              pillowcase_count: 12,
            },
          ],
          dry_clean_items: [
            {
              id: 'dc-selimut',
              name: 'Selimut [J]',
              quantity: 2,
              unit_price: 30000,
              subtotal: 60000,
              size: 'J',
            },
          ],
          raw_chat: 'rahasia pelanggan',
          phone: '081299998888',
          internal_note: 'catatan sensitif',
        },
      }),
      transactions: [],
    },
    info,
    BASE_URL
  );

  assert.deepEqual(receipt.pricing.satuan_items, [
    {
      id: 'bed-cover',
      name: 'Bed Cover [K]',
      quantity: 1,
      unit_price: 28000,
      subtotal: 28000,
      size: 'K',
    },
    {
      id: 'sprei',
      name: 'Sprei Biasa (12 Sarung Bantal)',
      quantity: 1,
      unit_price: 30000,
      subtotal: 30000,
      sprei_type: 'BIASA',
      pillowcase_count: 12,
    },
  ]);
  assert.deepEqual(receipt.pricing.dry_clean_items, [
    {
      id: 'dc-selimut',
      name: 'Selimut [J]',
      quantity: 2,
      unit_price: 30000,
      subtotal: 60000,
      size: 'J',
    },
  ]);

  const json = JSON.stringify(receipt);
  for (const secret of ['rahasia pelanggan', '081299998888', 'catatan sensitif']) {
    assert.ok(!json.includes(secret), `receipt must not expose "${secret}"`);
  }
});

test('public order track exposes sanitized satuan_items and dry_clean_items without leaking private metadata', () => {
  const trackedOrder = {
    ...order({
      clothing_type: 'SATUAN',
      satuan_price: 73000,
      total_price: 73000,
      ai_extracted_metadata: {
        satuan_items: [
          {
            id: 'sprei',
            name: 'Sprei Rample (6 Sarung Bantal)',
            quantity: 1,
            unit_price: 20000,
            subtotal: 20000,
            sprei_type: 'RAMPLE',
            pillowcase_count: 6,
          },
          {
            id: 'bed-cover',
            name: 'Bed Cover [K]',
            quantity: 1,
            unit_price: 28000,
            subtotal: 28000,
            size: 'K',
          },
        ],
        dry_clean_items: [
          {
            id: 'dc-selimut',
            name: 'Selimut [B]',
            quantity: 1,
            unit_price: 25000,
            subtotal: 25000,
            size: 'B',
          },
        ],
        raw_chat: 'rahasia track pelanggan',
        internal_note: 'jangan tampilkan',
      },
    }),
    transactions: [],
  };

  for (const mode of ['TRACKING_CODE', 'ORDER_ID'] as const) {
    const tracked = buildPublicOrderTrack(trackedOrder, info, mode, BASE_URL);
    assert.equal(tracked.pricing.satuan_items.length, 2);
    assert.equal(tracked.pricing.satuan_items[0].sprei_type, 'RAMPLE');
    assert.equal(tracked.pricing.satuan_items[0].pillowcase_count, 6);
    assert.equal(tracked.pricing.satuan_items[1].size, 'K');
    assert.deepEqual(tracked.pricing.dry_clean_items, [
      {
        id: 'dc-selimut',
        name: 'Selimut [B]',
        quantity: 1,
        unit_price: 25000,
        subtotal: 25000,
        size: 'B',
      },
    ]);
    const serialized = JSON.stringify(tracked);
    for (const secret of ['rahasia track pelanggan', 'jangan tampilkan']) {
      assert.ok(!serialized.includes(secret), `${mode} track must not expose "${secret}"`);
    }
  }
});

test('WhatsApp text appends itemized satuan and dry clean lines when present', () => {
  const withItems = buildWhatsAppText(
    buildReceipt(
      {
        ...order({
          clothing_type: 'SATUAN',
          satuan_price: 73000,
          total_price: 73000,
          ai_extracted_metadata: {
            satuan_items: [
              {
                id: 'bed-cover',
                name: 'Bed Cover [K]',
                quantity: 1,
                unit_price: 28000,
                subtotal: 28000,
                size: 'K',
              },
            ],
            dry_clean_items: [
              {
                id: 'dc-selimut',
                name: 'Selimut [J]',
                quantity: 1,
                unit_price: 45000,
                subtotal: 45000,
                size: 'J',
              },
            ],
          },
        }),
        transactions: [],
      },
      info,
      BASE_URL
    )
  );

  assert.ok(withItems.includes('Rincian satuan: 1x Bed Cover [K] (Rp28.000)'));
  assert.ok(withItems.includes('Rincian dry clean: 1x Selimut [J] (Rp45.000)'));
});
