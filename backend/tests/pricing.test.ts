import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateOrderPrice,
  resolveSlaHours,
  roundKiloanPrice,
  RoundingRule,
  TariffTable,
} from '../src/services/pricing.service';
import AppError from '../src/utils/appError';

test('resolveSlaHours uses the ironing variant for KHUSUS and the laundry type otherwise', () => {
  assert.equal(resolveSlaHours('REGULER', { default_duration_hours: 72 }, { default_duration_hours: 6 }), 72);
  assert.equal(resolveSlaHours('KHUSUS', { default_duration_hours: 72 }, { default_duration_hours: 24 }), 24);
  assert.equal(resolveSlaHours('KHUSUS', { default_duration_hours: 72 }, { default_duration_hours: null }), null);
  assert.equal(resolveSlaHours('EXPRESS', undefined, undefined), null);
  assert.equal(resolveSlaHours('KILAT', { default_duration_hours: 0 }, undefined), null);
});

// Tarif uji mengikuti Project Hub (26 Nov 2026); di runtime nilai ini berasal dari tabel services.
const tariffs: TariffTable = {
  laundry: {
    REGULER: { pricing_unit: 'PER_KG', price: 7000 },
    EXPRESS: { pricing_unit: 'PER_KG', price: 10000 },
    KILAT: { pricing_unit: 'PER_KG', price: 12000 },
    KHUSUS: { pricing_unit: 'PER_KG', price: 0 },
  },
  additional: {
    TIDAK_ADA: { pricing_unit: 'PER_ORDER', price: 0 },
    SETRIKA: { pricing_unit: 'PER_KG', price: 6000 },
    SETRIKA_EXPRESS: { pricing_unit: 'PER_KG', price: 8000 },
    SETRIKA_KILAT: { pricing_unit: 'PER_KG', price: 10000 },
    TREATMENT: { pricing_unit: 'PER_ORDER', price: 10000 },
    LAINNYA: { pricing_unit: 'PER_KG', price: 5000, default_duration_hours: 48 },
  },
};

const nearest: RoundingRule = { mode: 'NEAREST', unit: 1000 };
const floor: RoundingRule = { mode: 'FLOOR', unit: 1000 };

const assertAppError = (fn: () => unknown, statusCode: number, field: string): void => {
  assert.throws(fn, (err: unknown) => {
    assert.ok(err instanceof AppError);
    assert.equal(err.statusCode, statusCode);
    assert.equal(err.errors?.[0]?.field, field);
    return true;
  });
};

test('roundKiloanPrice: nearest rounds half up to the next thousand', () => {
  assert.equal(roundKiloanPrice(3.5, 7000, nearest), 25000); // 24.500
  assert.equal(roundKiloanPrice(3.4, 7000, nearest), 24000); // 23.800
  assert.equal(roundKiloanPrice(2.35, 7000, nearest), 16000); // 16.450, rawan galat float
});

test('roundKiloanPrice: floor always rounds down', () => {
  assert.equal(roundKiloanPrice(3.5, 7000, floor), 24000);
  assert.equal(roundKiloanPrice(2.99, 12000, floor), 35000); // 35.880
});

test('BIASA REGULER without add-on', () => {
  const result = calculateOrderPrice(
    { clothing_type: 'BIASA', laundry_type: 'REGULER', additional_service: 'TIDAK_ADA', weight_kg: 3.5, satuan_price: 0 },
    tariffs,
    nearest
  );
  assert.deepEqual(result, {
    price_per_kg: 7000,
    kiloan_subtotal: 25000,
    additional_fee: 0,
    satuan_price: 0,
    total_price: 25000,
  });
});

test('BIASA KILAT with TREATMENT adds flat fee per nota', () => {
  const result = calculateOrderPrice(
    { clothing_type: 'BIASA', laundry_type: 'KILAT', additional_service: 'TREATMENT', weight_kg: 2, satuan_price: 0 },
    tariffs,
    nearest
  );
  assert.equal(result.kiloan_subtotal, 24000);
  assert.equal(result.additional_fee, 10000);
  assert.equal(result.total_price, 34000);
});

test('KHUSUS uses the ironing tariff instead of the laundry tariff', () => {
  const result = calculateOrderPrice(
    { clothing_type: 'BIASA', laundry_type: 'KHUSUS', additional_service: 'SETRIKA_EXPRESS', weight_kg: 4, satuan_price: 0 },
    tariffs,
    nearest
  );
  assert.equal(result.price_per_kg, 8000);
  assert.equal(result.kiloan_subtotal, 32000);
  assert.equal(result.total_price, 32000);
});

test('ironing add-on outside KHUSUS is a label only (follows Project Hub formula)', () => {
  const result = calculateOrderPrice(
    { clothing_type: 'BIASA', laundry_type: 'EXPRESS', additional_service: 'SETRIKA', weight_kg: 1, satuan_price: 0 },
    tariffs,
    nearest
  );
  assert.equal(result.additional_fee, 0);
  assert.equal(result.total_price, 10000);
});

test('SATUAN total equals the manual satuan_price', () => {
  const result = calculateOrderPrice(
    { clothing_type: 'SATUAN', laundry_type: 'REGULER', additional_service: 'TIDAK_ADA', weight_kg: 0, satuan_price: 35000 },
    tariffs,
    nearest
  );
  assert.deepEqual(result, {
    price_per_kg: 0,
    kiloan_subtotal: 0,
    additional_fee: 0,
    satuan_price: 35000,
    total_price: 35000,
  });
});

test('BIASA_SATUAN adds kiloan cost and manual satuan_price', () => {
  const result = calculateOrderPrice(
    { clothing_type: 'BIASA_SATUAN', laundry_type: 'EXPRESS', additional_service: 'TIDAK_ADA', weight_kg: 2.5, satuan_price: 15000 },
    tariffs,
    nearest
  );
  assert.equal(result.kiloan_subtotal, 25000);
  assert.equal(result.satuan_price, 15000);
  assert.equal(result.total_price, 40000);
});

test('rejects KHUSUS without an ironing variant', () => {
  assertAppError(
    () =>
      calculateOrderPrice(
        { clothing_type: 'BIASA', laundry_type: 'KHUSUS', additional_service: 'TIDAK_ADA', weight_kg: 2, satuan_price: 0 },
        tariffs,
        nearest
      ),
    422,
    'additional_service'
  );
});

test('rejects a kiloan cost that rounds to Rp0', () => {
  assertAppError(
    () =>
      calculateOrderPrice(
        { clothing_type: 'BIASA', laundry_type: 'REGULER', additional_service: 'TIDAK_ADA', weight_kg: 0.05, satuan_price: 0 },
        tariffs,
        nearest
      ),
    422,
    'weight_kg'
  );
});

test('rejects a laundry type whose tariff is missing or inactive', () => {
  const withoutKilat: TariffTable = { ...tariffs, laundry: { ...tariffs.laundry, KILAT: undefined } };
  assertAppError(
    () =>
      calculateOrderPrice(
        { clothing_type: 'BIASA', laundry_type: 'KILAT', additional_service: 'TIDAK_ADA', weight_kg: 1, satuan_price: 0 },
        withoutKilat,
        nearest
      ),
    422,
    'laundry_type'
  );
});

test('rejects SATUAN order when selected laundry_type tariff is inactive or missing', () => {
  const withoutKilat: TariffTable = { ...tariffs, laundry: { ...tariffs.laundry, KILAT: undefined } };
  assertAppError(
    () =>
      calculateOrderPrice(
        {
          clothing_type: 'SATUAN',
          laundry_type: 'KILAT',
          additional_service: 'TIDAK_ADA',
          weight_kg: 0,
          satuan_price: 35_000,
        },
        withoutKilat,
        nearest
      ),
    422,
    'laundry_type'
  );
});

test('rejects SATUAN order when selected additional_service tariff is inactive or missing', () => {
  const withoutTreatment: TariffTable = { ...tariffs, additional: { ...tariffs.additional, TREATMENT: undefined } };
  assertAppError(
    () =>
      calculateOrderPrice(
        {
          clothing_type: 'SATUAN',
          laundry_type: 'KHUSUS',
          additional_service: 'TREATMENT',
          weight_kg: 0,
          satuan_price: 35_000,
        },
        withoutTreatment,
        nearest
      ),
    422,
    'additional_service'
  );
});

test('Cuci Saja / Cuci Kering (REGULER + LAINNYA) uses LAINNYA PER_KG tariff and 48h SLA', () => {
  const withSla: TariffTable = {
    laundry: { ...tariffs.laundry, REGULER: { pricing_unit: 'PER_KG', price: 7000, default_duration_hours: 72 } },
    additional: { ...tariffs.additional },
  };
  const breakdown = calculateOrderPrice(
    { clothing_type: 'BIASA', laundry_type: 'REGULER', additional_service: 'LAINNYA', weight_kg: 3.5, satuan_price: 0 },
    withSla,
    nearest
  );
  assert.deepEqual(breakdown, {
    price_per_kg: 5000,
    kiloan_subtotal: 18000, // 3.5 * 5000 = 17.500 -> nearest half-up 18.000
    additional_fee: 0,
    satuan_price: 0,
    total_price: 18000,
  });
  assert.equal(resolveSlaHours('REGULER', withSla.laundry.REGULER, withSla.additional.LAINNYA, 'LAINNYA'), 48);

  const expressPlusLainnya = calculateOrderPrice(
    { clothing_type: 'BIASA', laundry_type: 'EXPRESS', additional_service: 'LAINNYA', weight_kg: 3, satuan_price: 0 },
    withSla,
    nearest
  );
  assert.equal(expressPlusLainnya.price_per_kg, 10000);
  assert.equal(expressPlusLainnya.total_price, 30000);
});
