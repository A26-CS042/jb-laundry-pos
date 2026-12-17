import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  bucketStart,
  isValidDateString,
  listBuckets,
  resolveRange,
  startOfBusinessDay,
  toBusinessDateString,
  toUtcBounds,
} from '../src/utils/dateRange';
import { averageBaseline, buildTrendSeries, isUsableModelPrediction, resolveDemandHorizon } from '../src/services/dashboard.service';
import { dateRangeQuery, loadProjectionQuery, revenueTrendQuery } from '../src/validations/dashboard.validation';
import AppError from '../src/utils/appError';

const TZ = 'Asia/Jakarta';

test('a WIB business day starts at 17:00 UTC the previous day', () => {
  assert.equal(startOfBusinessDay('2026-11-27', TZ).toISOString(), '2026-11-26T17:00:00.000Z');
  assert.deepEqual(toUtcBounds({ from: '2026-11-27', to: '2026-11-27' }, TZ), {
    start: new Date('2026-11-26T17:00:00.000Z'),
    end: new Date('2026-11-27T17:00:00.000Z'),
  });
});

test('00:30 WIB belongs to that business day, not the previous UTC day', () => {
  assert.equal(toBusinessDateString(new Date('2026-11-26T17:30:00Z'), TZ), '2026-11-27');
  assert.equal(toBusinessDateString(new Date('2026-11-26T16:59:59Z'), TZ), '2026-11-26');
});

test('date strings are validated strictly', () => {
  assert.ok(isValidDateString('2026-02-28'));
  assert.ok(!isValidDateString('2026-02-30'));
  assert.ok(!isValidDateString('27-11-2026'));
  assert.ok(dateRangeQuery.validate({ from: '2026-13-01' }).error);
  assert.equal(revenueTrendQuery.validate({}).value.granularity, 'day');
  assert.ok(revenueTrendQuery.validate({ granularity: 'year' }).error);
});

test('resolveRange fills defaults from the WIB date of "now"', () => {
  const now = new Date('2026-11-26T18:00:00Z'); // 27 Nov 01:00 WIB
  assert.deepEqual(resolveRange({}, 1, now, TZ), { from: '2026-11-27', to: '2026-11-27' });
  assert.deepEqual(resolveRange({}, 30, now, TZ), { from: '2026-10-29', to: '2026-11-27' });
  assert.deepEqual(resolveRange({ to: '2026-11-10' }, 7, now, TZ), { from: '2026-11-04', to: '2026-11-10' });
});

test('resolveRange rejects reversed and oversized ranges', () => {
  const field = (fn: () => unknown): string | undefined => {
    try {
      fn();
    } catch (err) {
      assert.ok(err instanceof AppError);
      assert.equal(err.statusCode, 400);
      return err.errors?.[0]?.field;
    }
    return undefined;
  };
  assert.equal(field(() => resolveRange({ from: '2026-11-27', to: '2026-11-01' }, 1)), 'to');
  assert.equal(field(() => resolveRange({ from: '2025-01-01', to: '2026-11-27' }, 1)), 'from');
  assert.equal(field(() => resolveRange({ from: '2025-11-27', to: '2026-11-27' }, 1)), undefined); // 366 hari
});

test('buckets: weeks start on Monday, months on the 1st', () => {
  assert.equal(bucketStart('2026-11-27', 'week'), '2026-11-23'); // Jumat -> Senin
  assert.equal(bucketStart('2026-11-23', 'week'), '2026-11-23');
  assert.equal(bucketStart('2026-11-29', 'week'), '2026-11-23'); // Minggu
  assert.equal(bucketStart('2026-11-27', 'month'), '2026-11-01');
  assert.deepEqual(listBuckets({ from: '2026-11-25', to: '2026-11-27' }, 'day'), ['2026-11-25', '2026-11-26', '2026-11-27']);
  assert.deepEqual(listBuckets({ from: '2026-11-27', to: '2026-12-08' }, 'week'), ['2026-11-23', '2026-11-30', '2026-12-07']);
  assert.deepEqual(listBuckets({ from: '2026-11-15', to: '2027-01-02' }, 'month'), ['2026-11-01', '2026-12-01', '2027-01-01']);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('trend series fills empty periods with zeros and splits cash by method', () => {
  const series = buildTrendSeries(
    ['2026-11-25', '2026-11-26', '2026-11-27'],
    [
      { bucket: '2026-11-25', payment_method: 'CASH', amount: BigInt(25000), transactions: 1 },
      { bucket: '2026-11-25', payment_method: 'QRIS', amount: BigInt(10000), transactions: 2 },
      { bucket: '2026-11-27', payment_method: 'BCA_TRANSFER', amount: 40000, transactions: 1 },
    ],
    [{ bucket: '2026-11-25', orders: 2, weight_kg: 6.5, billed: BigInt(45000) }]
  );

  assert.deepEqual(series[0], {
    period_start: '2026-11-25',
    cash_in_total: 35000,
    cash: 25000,
    qris: 10000,
    bca_transfer: 0,
    transactions: 3,
    orders: 2,
    weight_kg: 6.5,
    billed: 45000,
  });
  assert.deepEqual(series[1], {
    period_start: '2026-11-26',
    cash_in_total: 0,
    cash: 0,
    qris: 0,
    bca_transfer: 0,
    transactions: 0,
    orders: 0,
    weight_kg: 0,
    billed: 0,
  });
  assert.equal(series[2].bca_transfer, 40000);
});

test('buildTrendSeries accumulates duplicate bucket/method rows accurately in single-pass Map', () => {
  const series = buildTrendSeries(
    ['2026-11-25'],
    [
      { bucket: '2026-11-25', payment_method: 'CASH', amount: BigInt(15000), transactions: 1 },
      { bucket: '2026-11-25', payment_method: 'CASH', amount: 10000, transactions: 2 },
      { bucket: '2026-11-25', payment_method: 'QRIS', amount: BigInt(20000), transactions: 1 },
    ],
    [{ bucket: '2026-11-25', orders: 4, weight_kg: 12.345, billed: BigInt(50000) }]
  );
  assert.deepEqual(series[0], {
    period_start: '2026-11-25',
    cash_in_total: 45000,
    cash: 25000,
    qris: 20000,
    bca_transfer: 0,
    transactions: 4,
    orders: 4,
    weight_kg: 12.35,
    billed: 50000,
  });
});

test('baseline averages same-weekday samples, counting closed days as zero', () => {
  assert.deepEqual(
    averageBaseline([
      { date: '2026-11-20', orders: 10, weight_kg: 32.5 },
      { date: '2026-11-13', orders: 8, weight_kg: 25 },
      { date: '2026-11-06', orders: 0, weight_kg: 0 },
      { date: '2026-10-30', orders: 12, weight_kg: 40 },
    ]),
    { orders: 7.5, weight_kg: 24.38 }
  );
  assert.equal(averageBaseline([{ date: '2026-11-20', orders: 0, weight_kg: 0 }]), null);
  assert.equal(averageBaseline([]), null);
});

test('loadProjectionQuery validates optional date and 1..7 days bounds', () => {
  assert.equal(loadProjectionQuery.validate({}).error, undefined);
  assert.equal(loadProjectionQuery.validate({ days: 7 }).error, undefined);
  assert.equal(loadProjectionQuery.validate({ date: '2026-12-15', days: 3 }).error, undefined);
  assert.ok(loadProjectionQuery.validate({ days: 0 }).error);
  assert.ok(loadProjectionQuery.validate({ days: 8 }).error);
  assert.ok(loadProjectionQuery.validate({ days: 2.5 }).error);
});

test('resolveDemandHorizon defaults to 7 days when date is omitted and keeps explicit date semantics', () => {
  assert.deepEqual(resolveDemandHorizon({}, '2026-12-13'), {
    target: '2026-12-14',
    asOf: '2026-12-13',
    nDays: 7,
  });
  assert.deepEqual(resolveDemandHorizon({ days: 5 }, '2026-12-13'), {
    target: '2026-12-14',
    asOf: '2026-12-13',
    nDays: 5,
  });
  assert.deepEqual(resolveDemandHorizon({ date: '2026-12-14' }, '2026-12-13'), {
    target: '2026-12-14',
    asOf: '2026-12-13',
    nDays: 1,
  });
  assert.deepEqual(resolveDemandHorizon({ date: '2026-12-16' }, '2026-12-13'), {
    target: '2026-12-16',
    asOf: '2026-12-13',
    nDays: 3,
  });
  assert.deepEqual(resolveDemandHorizon({ date: '2026-12-14', days: 7 }, '2026-12-13'), {
    target: '2026-12-14',
    asOf: '2026-12-13',
    nDays: 7,
  });
  assert.deepEqual(resolveDemandHorizon({ date: '2026-12-01' }, '2026-12-13'), {
    target: '2026-12-01',
    asOf: '2026-11-30',
    nDays: 1,
  });
});

test('isUsableModelPrediction rejects default_csv and fallback responses', () => {
  const valid = {
    predictedTotalKg: 42.5,
    predictedOrders: 10,
    predictedRevenueRp: 350000,
    dataSource: 'database_payload',
    forecasts: [],
    isFallback: false,
  };
  assert.equal(isUsableModelPrediction(valid), true);
  assert.equal(
    isUsableModelPrediction({ ...valid, predictedTotalKg: 65.6, dataSource: 'default_csv' }),
    false
  );
  assert.equal(isUsableModelPrediction({ ...valid, isFallback: true }), false);
  assert.equal(
    isUsableModelPrediction({ ...valid, predictedOrders: null, predictedTotalKg: null }),
    false
  );
  assert.equal(isUsableModelPrediction(null), false);
});
