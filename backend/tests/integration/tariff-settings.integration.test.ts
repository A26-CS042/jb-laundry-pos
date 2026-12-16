import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Api, bearerFor, customer, prisma, RawRequest, resetDatabase, startApp } from './helpers';

let api: Api;
let request: RawRequest;
let close: () => Promise<void>;

before(async () => {
  ({ api, request, close } = await startApp());
});

beforeEach(resetDatabase);

after(async () => {
  await close();
  await prisma.$disconnect();
});

const findService = async (dimension: 'LAUNDRY_TYPE' | 'ADDITIONAL_SERVICE', code: string) =>
  prisma.service.findUniqueOrThrow({ where: { dimension_code: { dimension, code } } });

describe('GET /services tariff management extensions', () => {
  test('public GET /services includes id, dimension, and is_active without leaking inactive items', async () => {
    const kilat = await findService('LAUNDRY_TYPE', 'KILAT');
    await prisma.service.update({ where: { id: kilat.id }, data: { is_active: false } });

    const r = await request('GET', '/services');
    assert.equal(r.status, 200);
    assert.equal(r.json.data.laundry_types.length, 3);
    const first = r.json.data.laundry_types[0];
    assert.ok(typeof first.id === 'string' && first.id.length > 0);
    assert.equal(first.dimension, 'LAUNDRY_TYPE');
    assert.equal(first.is_active, true);
  });

  test('include_inactive=true is restricted to OWNER (403 for public and STAFF, 200 for OWNER)', async () => {
    const kilat = await findService('LAUNDRY_TYPE', 'KILAT');
    await prisma.service.update({ where: { id: kilat.id }, data: { is_active: false } });

    const anon = await request('GET', '/services?include_inactive=true');
    assert.equal(anon.status, 403);

    const staff = await request('GET', '/services?include_inactive=true', { headers: bearerFor('STAFF') });
    assert.equal(staff.status, 403);

    const owner = await api('GET', '/services?include_inactive=true');
    assert.equal(owner.status, 200);
    assert.equal(owner.json.data.laundry_types.length, 4);
    const kilatItem = owner.json.data.laundry_types.find((s: { code: string }) => s.code === 'KILAT');
    assert.equal(kilatItem.id, kilat.id);
    assert.equal(kilatItem.is_active, false);
  });
});

describe('PATCH /services/:id', () => {
  test('enforces OWNER RBAC, UUID param check, empty body rejection, and 404 for unknown ID', async () => {
    const express = await findService('LAUNDRY_TYPE', 'EXPRESS');

    const anon = await request('PATCH', `/services/${express.id}`, { body: { price: 11_000 } });
    assert.equal(anon.status, 401);

    const staff = await request('PATCH', `/services/${express.id}`, {
      headers: bearerFor('STAFF'),
      body: { price: 11_000 },
    });
    assert.equal(staff.status, 403);

    const badUuid = await api('PATCH', '/services/bukan-uuid', { price: 11_000 });
    assert.equal(badUuid.status, 400);

    const emptyBody = await api('PATCH', `/services/${express.id}`, {});
    assert.equal(emptyBody.status, 400);

    const notFound = await api('PATCH', '/services/00000000-0000-4000-8000-999999999999', { price: 11_000 });
    assert.equal(notFound.status, 404);
  });

  test('enforces 422 structural and range business guards', async () => {
    const reguler = await findService('LAUNDRY_TYPE', 'REGULER');
    const khusus = await findService('LAUNDRY_TYPE', 'KHUSUS');
    const tidakAda = await findService('ADDITIONAL_SERVICE', 'TIDAK_ADA');
    const lainnya = await findService('ADDITIONAL_SERVICE', 'LAINNYA');
    const treatment = await findService('ADDITIONAL_SERVICE', 'TREATMENT');

    for (const baseService of [reguler, khusus, tidakAda, lainnya]) {
      const r = await api('PATCH', `/services/${baseService.id}`, { is_active: false });
      assert.equal(r.status, 422, `${baseService.code} should reject deactivation`);
    }

    for (const zeroService of [khusus, tidakAda]) {
      const r = await api('PATCH', `/services/${zeroService.id}`, { price: 1000 });
      assert.equal(r.status, 422, `${zeroService.code} should lock price at 0`);
    }

    assert.equal((await api('PATCH', `/services/${lainnya.id}`, { price: 499 })).status, 422);
    const updatedLainnya = await api('PATCH', `/services/${lainnya.id}`, { price: 5500 });
    assert.equal(updatedLainnya.status, 200);
    assert.equal(updatedLainnya.json.data.price, 5500);

    assert.equal((await api('PATCH', `/services/${reguler.id}`, { price: 499 })).status, 422);
    assert.equal((await api('PATCH', `/services/${reguler.id}`, { price: 500_001 })).status, 422);
    assert.equal((await api('PATCH', `/services/${treatment.id}`, { price: 1_000_001 })).status, 422);
    assert.equal((await api('PATCH', `/services/${reguler.id}`, { default_duration_hours: 0 })).status, 422);
    assert.equal((await api('PATCH', `/services/${reguler.id}`, { default_duration_hours: 721 })).status, 422);
  });

  test('updates tariff and reactivation without mutating existing order snapshots, and blocks SATUAN when laundry_type is inactive', async () => {
    const createdOrder = await api('POST', '/orders', {
      ...customer(1),
      clothing_type: 'BIASA',
      laundry_type: 'REGULER',
      additional_service: 'TIDAK_ADA',
      weight_kg: 3,
    });
    assert.equal(createdOrder.status, 201);
    const originalTotal = createdOrder.json.data.total_price;

    const reguler = await findService('LAUNDRY_TYPE', 'REGULER');
    const priceUp = await api('PATCH', `/services/${reguler.id}`, { price: 9_000, default_duration_hours: 36 });
    assert.equal(priceUp.status, 200);
    assert.equal(priceUp.json.data.price, 9_000);
    assert.equal(priceUp.json.data.default_duration_hours, 36);

    const existingOrder = await prisma.order.findUniqueOrThrow({ where: { id: createdOrder.json.data.id } });
    assert.equal(existingOrder.total_price, originalTotal);
    assert.equal(existingOrder.price_per_kg, 7_000);

    const kilat = await findService('LAUNDRY_TYPE', 'KILAT');
    const deactivate = await api('PATCH', `/services/${kilat.id}`, { is_active: false });
    assert.equal(deactivate.status, 200);
    assert.equal(deactivate.json.data.is_active, false);

    const blockedSatuan = await api('POST', '/orders', {
      ...customer(2),
      clothing_type: 'SATUAN',
      laundry_type: 'KILAT',
      satuan_price: 25_000,
    });
    assert.equal(blockedSatuan.status, 422);
    assert.equal(blockedSatuan.json.errors[0].field, 'laundry_type');

    const reactivate = await api('PATCH', `/services/${kilat.id}`, { is_active: true });
    assert.equal(reactivate.status, 200);
    assert.equal(reactivate.json.data.is_active, true);
  });
});

describe('GET and PATCH /settings', () => {
  test('GET /settings allows STAFF and OWNER while rejecting unauthenticated requests', async () => {
    const anon = await request('GET', '/settings');
    assert.equal(anon.status, 401);

    const staff = await request('GET', '/settings', { headers: bearerFor('STAFF') });
    assert.equal(staff.status, 200);
    assert.deepEqual(staff.json.data, { price_rounding_mode: 'NEAREST', price_rounding_unit: 1000 });
    assert.equal(staff.headers.get('cache-control'), 'no-store');

    const owner = await api('GET', '/settings');
    assert.equal(owner.status, 200);
    assert.deepEqual(owner.json.data, { price_rounding_mode: 'NEAREST', price_rounding_unit: 1000 });
  });

  test('PATCH /settings is OWNER-only, validates allowlist, and updates atomically', async () => {
    const anon = await request('PATCH', '/settings', { body: { price_rounding_mode: 'FLOOR' } });
    assert.equal(anon.status, 401);

    const staff = await request('PATCH', '/settings', {
      headers: bearerFor('STAFF'),
      body: { price_rounding_mode: 'FLOOR' },
    });
    assert.equal(staff.status, 403);

    const empty = await api('PATCH', '/settings', {});
    assert.equal(empty.status, 400);

    const badMode = await api('PATCH', '/settings', { price_rounding_mode: 'CEIL' });
    assert.equal(badMode.status, 400);

    const badUnit = await api('PATCH', '/settings', { price_rounding_unit: 250 });
    assert.equal(badUnit.status, 400);

    const updated = await api('PATCH', '/settings', {
      price_rounding_mode: 'FLOOR',
      price_rounding_unit: 500,
    });
    assert.equal(updated.status, 200);
    assert.deepEqual(updated.json.data, { price_rounding_mode: 'FLOOR', price_rounding_unit: 500 });
    assert.equal(updated.headers.get('cache-control'), 'no-store');

    const afterServices = await request('GET', '/services');
    assert.deepEqual(afterServices.json.data.rounding, { mode: 'FLOOR', unit: 500 });
  });
});
