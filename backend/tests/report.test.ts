import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCashReport, ReportLine } from '../src/services/report.service';

const TZ = 'Asia/Jakarta';
const NOW = new Date('2026-10-12T05:00:00Z'); // Senin 12 Okt 2026 12.00 WIB

const names = new Map([
  ['LAUNDRY_TYPE:REGULER', 'Cuci Komplit Reguler'],
  ['LAUNDRY_TYPE:EXPRESS', 'Cuci Komplit Express'],
  ['LAUNDRY_TYPE:KHUSUS', 'Khusus Setrika (Tanpa Cuci)'],
  ['ADDITIONAL_SERVICE:SETRIKA_EXPRESS', 'Setrika Express'],
]);

const line = (paidAt: string, method: ReportLine['payment_method'], amount: number, order: Partial<ReportLine['order']> = {}): ReportLine => ({
  paid_at: new Date(paidAt),
  payment_method: method,
  amount,
  order: {
    order_code: 'JBL-20261006-001',
    customer_name: 'Pelanggan Demo 1',
    clothing_type: 'BIASA',
    laundry_type: 'REGULER',
    additional_service: 'TIDAK_ADA',
    weight_kg: 3,
    ...order,
  },
});

const operational = { count: 3, total_weight_kg: 5, total_billed: 76000, outstanding: 35000 };

const lines: ReportLine[] = [
  line('2026-10-05T17:35:00Z', 'CASH', 21000), // 06 Okt 00.35 WIB
  line('2026-10-06T16:55:00Z', 'QRIS', 10000, { order_code: 'JBL-20261006-002', laundry_type: 'EXPRESS', weight_kg: 2 }), // 06 Okt 23.55
  line('2026-10-06T17:10:00Z', 'BCA_TRANSFER', 10000, { order_code: 'JBL-20261006-002', laundry_type: 'EXPRESS', weight_kg: 2 }), // 07 Okt 00.10
];

test('totals per method come from the printed lines and always list all three methods', () => {
  const report = buildCashReport({ range: { from: '2026-10-06', to: '2026-10-08' }, lines, operational, serviceNames: names, now: NOW, timeZone: TZ });

  assert.equal(report.summary.cash_in_total, 41000);
  assert.equal(report.summary.cash_in_total_label, 'Rp41.000');
  assert.equal(report.summary.transactions, 3);
  assert.deepEqual(
    report.by_method.map((m) => [m.method, m.label, m.amount, m.transactions]),
    [
      ['CASH', 'Tunai', 21000, 1],
      ['QRIS', 'QRIS', 10000, 1],
      ['BCA_TRANSFER', 'Transfer BCA', 10000, 1],
    ]
  );
  assert.equal(report.by_method.reduce((sum, m) => sum + m.amount, 0), report.summary.cash_in_total);
});

test('daily table groups by WIB date and zero-fills empty days', () => {
  const report = buildCashReport({ range: { from: '2026-10-06', to: '2026-10-08' }, lines, operational, serviceNames: names, now: NOW, timeZone: TZ });

  assert.deepEqual(
    report.daily.map((d) => [d.date, d.label, d.cash, d.qris, d.bca_transfer, d.total, d.transactions]),
    [
      ['2026-10-06', 'Selasa, 6 Okt 2026', 21000, 10000, 0, 31000, 2],
      ['2026-10-07', 'Rabu, 7 Okt 2026', 0, 0, 10000, 10000, 1],
      ['2026-10-08', 'Kamis, 8 Okt 2026', 0, 0, 0, 0, 0],
    ]
  );
});

test('header, transaction rows and labels are print-ready', () => {
  const report = buildCashReport({ range: { from: '2026-10-06', to: '2026-10-08' }, lines, operational, serviceNames: names, now: NOW, timeZone: TZ });

  assert.equal(report.report.title, 'Laporan Rekapitulasi Kas');
  assert.equal(report.report.period.label, '6 Oktober 2026 - 8 Oktober 2026');
  assert.equal(report.report.period.days, 3);
  assert.equal(report.report.generated_at_label, 'Senin, 12 Oktober 2026 pukul 12.00 WIB');
  assert.deepEqual(report.transactions[0], {
    no: 1,
    paid_at: new Date('2026-10-05T17:35:00Z'),
    paid_at_label: '06/10/2026 00.35',
    order_code: 'JBL-20261006-001',
    customer_name: 'Pelanggan Demo 1',
    service_label: 'Cuci Komplit Reguler - 3 kg',
    payment_method: 'CASH',
    payment_method_label: 'Tunai',
    amount: 21000,
    amount_label: 'Rp21.000',
  });
  assert.equal(report.operational.outstanding_label, 'Rp35.000');
  assert.equal(report.is_empty, false);
  assert.equal(report.empty_message, null);
  assert.ok(!JSON.stringify(report).includes('customer_phone'));
});

test('service labels cover ironing-only, satuan and mixed orders', () => {
  const report = buildCashReport({
    range: { from: '2026-10-06', to: '2026-10-06' },
    lines: [
      line('2026-10-06T03:00:00Z', 'CASH', 32000, { laundry_type: 'KHUSUS', additional_service: 'SETRIKA_EXPRESS', weight_kg: 4 }),
      line('2026-10-06T04:00:00Z', 'CASH', 35000, { clothing_type: 'SATUAN', laundry_type: 'EXPRESS', weight_kg: 0 }),
      line('2026-10-06T05:00:00Z', 'CASH', 40000, { clothing_type: 'BIASA_SATUAN', laundry_type: 'EXPRESS', weight_kg: 2.5 }),
    ],
    operational,
    serviceNames: names,
    now: NOW,
    timeZone: TZ,
  });
  assert.deepEqual(
    report.transactions.map((t) => t.service_label),
    ['Setrika Express - 4 kg', 'Cuci Komplit Express - satuan', 'Cuci Komplit Express - 2,5 kg + satuan']
  );
  assert.equal(report.report.period.label, '6 Oktober 2026');
});

test('an empty period returns zeros and a nihil message instead of failing', () => {
  const report = buildCashReport({
    range: { from: '2026-09-01', to: '2026-09-01' },
    lines: [],
    operational: { count: 0, total_weight_kg: 0, total_billed: 0, outstanding: 0 },
    serviceNames: names,
    now: NOW,
    timeZone: TZ,
  });
  assert.equal(report.is_empty, true);
  assert.equal(report.empty_message, 'Nihil transaksi: tidak ada kas masuk pada periode 1 September 2026.');
  assert.equal(report.summary.cash_in_total, 0);
  assert.equal(report.by_method.length, 3);
  assert.equal(report.daily.length, 1);
  assert.deepEqual(report.transactions, []);
});

test('single-pass accumulator sums multiple lines in the same day and method accurately', () => {
  const report = buildCashReport({
    range: { from: '2026-10-06', to: '2026-10-06' },
    lines: [
      line('2026-10-06T01:00:00Z', 'CASH', 15000),
      line('2026-10-06T02:00:00Z', 'CASH', 25000),
      line('2026-10-06T03:00:00Z', 'QRIS', 18000),
    ],
    operational,
    serviceNames: names,
    now: NOW,
    timeZone: TZ,
  });
  assert.equal(report.summary.cash_in_total, 58000);
  assert.equal(report.by_method.find((m) => m.method === 'CASH')?.amount, 40000);
  assert.equal(report.by_method.find((m) => m.method === 'CASH')?.transactions, 2);
  assert.equal(report.daily[0].total, 58000);
  assert.equal(report.daily[0].transactions, 3);
});
