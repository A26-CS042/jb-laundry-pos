import test from 'node:test';
import assert from 'node:assert/strict';
import AppError from '../src/utils/appError';
import { formatRoundingSettings, validateServiceUpdate } from '../src/services/tariff.service';
import { listServicesQuery, serviceIdParam, updateService } from '../src/validations/service.validation';
import { updateSettings } from '../src/validations/setting.validation';

const assertAppError422 = (fn: () => unknown, field: string) => {
  assert.throws(fn, (err: unknown) => {
    assert.ok(err instanceof AppError);
    assert.equal(err.statusCode, 422);
    assert.equal(err.errors?.[0]?.field, field);
    return true;
  });
};

test('validateServiceUpdate blocks deactivating foundational POS tariffs', () => {
  for (const service of [
    { dimension: 'LAUNDRY_TYPE' as const, code: 'REGULER', pricing_unit: 'PER_KG' as const },
    { dimension: 'LAUNDRY_TYPE' as const, code: 'KHUSUS', pricing_unit: 'PER_KG' as const },
    { dimension: 'ADDITIONAL_SERVICE' as const, code: 'TIDAK_ADA', pricing_unit: 'PER_KG' as const },
    { dimension: 'ADDITIONAL_SERVICE' as const, code: 'LAINNYA', pricing_unit: 'PER_KG' as const },
  ]) {
    assertAppError422(() => validateServiceUpdate(service, { is_active: false }), 'is_active');
  }
});

test('validateServiceUpdate allows deactivating non-foundational tariffs', () => {
  assert.doesNotThrow(() =>
    validateServiceUpdate(
      { dimension: 'LAUNDRY_TYPE', code: 'KILAT', pricing_unit: 'PER_KG' },
      { is_active: false }
    )
  );
  assert.doesNotThrow(() =>
    validateServiceUpdate(
      { dimension: 'ADDITIONAL_SERVICE', code: 'TREATMENT', pricing_unit: 'PER_ORDER' },
      { is_active: false }
    )
  );
});

test('validateServiceUpdate locks KHUSUS and TIDAK_ADA prices to zero while allowing LAINNYA PER_KG range', () => {
  for (const service of [
    { dimension: 'LAUNDRY_TYPE' as const, code: 'KHUSUS', pricing_unit: 'PER_KG' as const },
    { dimension: 'ADDITIONAL_SERVICE' as const, code: 'TIDAK_ADA', pricing_unit: 'PER_ORDER' as const },
  ]) {
    assertAppError422(() => validateServiceUpdate(service, { price: 5000 }), 'price');
    assert.doesNotThrow(() => validateServiceUpdate(service, { price: 0 }));
  }

  const lainnya = { dimension: 'ADDITIONAL_SERVICE' as const, code: 'LAINNYA', pricing_unit: 'PER_KG' as const };
  assertAppError422(() => validateServiceUpdate(lainnya, { price: 499 }), 'price');
  assertAppError422(() => validateServiceUpdate(lainnya, { price: 500_001 }), 'price');
  assert.doesNotThrow(() => validateServiceUpdate(lainnya, { price: 5000 }));
});

test('validateServiceUpdate enforces price bounds for PER_KG and PER_ORDER tariffs', () => {
  const perKgPaid = { dimension: 'LAUNDRY_TYPE' as const, code: 'REGULER', pricing_unit: 'PER_KG' as const };
  assertAppError422(() => validateServiceUpdate(perKgPaid, { price: 499 }), 'price');
  assertAppError422(() => validateServiceUpdate(perKgPaid, { price: 500_001 }), 'price');
  assert.doesNotThrow(() => validateServiceUpdate(perKgPaid, { price: 500 }));
  assert.doesNotThrow(() => validateServiceUpdate(perKgPaid, { price: 500_000 }));

  const perOrderPaid = { dimension: 'ADDITIONAL_SERVICE' as const, code: 'TREATMENT', pricing_unit: 'PER_ORDER' as const };
  assertAppError422(() => validateServiceUpdate(perOrderPaid, { price: -1 }), 'price');
  assertAppError422(() => validateServiceUpdate(perOrderPaid, { price: 1_000_001 }), 'price');
  assert.doesNotThrow(() => validateServiceUpdate(perOrderPaid, { price: 0 }));
  assert.doesNotThrow(() => validateServiceUpdate(perOrderPaid, { price: 1_000_000 }));
});

test('validateServiceUpdate enforces default_duration_hours bounds 1..720 or null', () => {
  const service = { dimension: 'LAUNDRY_TYPE' as const, code: 'EXPRESS', pricing_unit: 'PER_KG' as const };
  assertAppError422(() => validateServiceUpdate(service, { default_duration_hours: 0 }), 'default_duration_hours');
  assertAppError422(() => validateServiceUpdate(service, { default_duration_hours: 721 }), 'default_duration_hours');
  assert.doesNotThrow(() => validateServiceUpdate(service, { default_duration_hours: 1 }));
  assert.doesNotThrow(() => validateServiceUpdate(service, { default_duration_hours: 720 }));
  assert.doesNotThrow(() => validateServiceUpdate(service, { default_duration_hours: null }));
});

test('Joi schemas validate params, query, updateService, and updateSettings payloads', () => {
  assert.ok(serviceIdParam.validate({ id: '00000000-0000-4000-8000-000000000001' }).error === undefined);
  assert.ok(serviceIdParam.validate({ id: 'not-a-uuid' }).error !== undefined);

  assert.equal(listServicesQuery.validate({}).value.include_inactive, false);
  assert.equal(listServicesQuery.validate({ include_inactive: 'true' }).value.include_inactive, true);
  assert.ok(listServicesQuery.validate({ include_inactive: 'bukan-boolean' }).error !== undefined);

  assert.ok(updateService.validate({}).error !== undefined);
  assert.ok(updateService.validate({ price: 8500 }).error === undefined);

  assert.ok(updateSettings.validate({}).error !== undefined);
  assert.ok(updateSettings.validate({ price_rounding_mode: 'UP' }).error !== undefined);
  assert.ok(updateSettings.validate({ price_rounding_unit: 250 }).error !== undefined);
  assert.ok(
    updateSettings.validate({ price_rounding_mode: 'FLOOR', price_rounding_unit: 500 }).error === undefined
  );
});

test('formatRoundingSettings maps RoundingRule into API key shape', () => {
  assert.deepEqual(formatRoundingSettings({ mode: 'FLOOR', unit: 500 }), {
    price_rounding_mode: 'FLOOR',
    price_rounding_unit: 500,
  });
});
