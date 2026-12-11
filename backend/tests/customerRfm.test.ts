import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRfmFeatures,
  CustomerOrderFact,
  evaluateChurnCandidates,
  RfmFeatures,
  roundHalfEven,
  toCustomerContact,
} from '../src/services/customer.service';
import { churnRiskListQuery, customerPhoneParam, listCustomersQuery } from '../src/validations/customer.validation';
import { PredictChurnResponse } from '../src/types/aiDs.types';

const TZ = 'Asia/Jakarta';
const AS_OF = '2026-11-30';

/** Order sintetis; `at` dalam UTC (WIB = UTC+7). */
const order = (at: string, overrides: Partial<CustomerOrderFact> = {}): CustomerOrderFact => ({
  customer_name: 'Pelanggan Demo 1',
  created_at: new Date(at),
  order_status: 'COMPLETED',
  clothing_type: 'BIASA',
  laundry_type: 'REGULER',
  additional_service: 'TIDAK_ADA',
  weight_kg: 3,
  total_price: 21000,
  ...overrides,
});

const features = (orders: CustomerOrderFact[], asOf = AS_OF): RfmFeatures => {
  const snapshot = buildRfmFeatures(orders, asOf, TZ);
  assert.ok(snapshot, 'snapshot fitur RFM seharusnya tersedia');
  return snapshot.features;
};

describe('buildRfmFeatures (11 fitur DS)', () => {
  test('single order: sentinel rata_jeda_hari, zero tenure, recency from the WIB date', () => {
    assert.deepEqual(features([order('2026-11-20T03:00:00Z')]), {
      frequency: 1,
      total_belanja_rp: 21000,
      rata_belanja_rp: 21000,
      total_berat_kg: 3,
      rata_berat_kg: 3,
      rasio_express_kilat: 0,
      rasio_satuan: 0,
      freq_layanan_tambahan: 0,
      rata_jeda_hari: -1,
      recency_hari: 10,
      tenure_hari: 0,
    });
  });

  test('two orders on the same WIB day still count as one visit (rata_jeda_hari = -1)', () => {
    const f = features([order('2026-11-25T01:00:00Z'), order('2026-11-25T12:00:00Z', { total_price: 30000 })]);
    assert.equal(f.frequency, 2);
    assert.equal(f.total_belanja_rp, 51000);
    assert.equal(f.rata_belanja_rp, 25500);
    assert.equal(f.rata_jeda_hari, -1);
    assert.equal(f.tenure_hari, 0);
    assert.equal(f.recency_hari, 5);
  });

  test('WIB day boundary: 23:59 and 00:00 WIB are two different visit dates', () => {
    const snapshot = buildRfmFeatures(
      [order('2026-11-26T16:59:59Z'), order('2026-11-26T17:00:00Z')],
      AS_OF,
      TZ
    );
    assert.ok(snapshot);
    assert.equal(snapshot.first_order_date, '2026-11-26');
    assert.equal(snapshot.last_order_date, '2026-11-27');
    assert.equal(snapshot.features.tenure_hari, 1);
    assert.equal(snapshot.features.rata_jeda_hari, 1);
    assert.equal(snapshot.features.recency_hari, 3);
  });

  test('order at 00:30 WIB is not pushed back to the previous UTC day', () => {
    const snapshot = buildRfmFeatures([order('2026-11-29T17:30:00Z')], AS_OF, TZ);
    assert.equal(snapshot?.last_order_date, '2026-11-30');
    assert.equal(snapshot?.features.recency_hari, 0);
  });

  test('rata_jeda_hari averages gaps between distinct visit dates, not between orders', () => {
    const f = features([
      order('2026-11-01T03:00:00Z'),
      order('2026-11-01T05:00:00Z'),
      order('2026-11-04T03:00:00Z'),
      order('2026-11-11T03:00:00Z'),
    ]);
    // 3 tanggal unik, rentang 10 hari -> 10 / 2 = 5.0 (bukan 10 / 3 per order).
    assert.equal(f.tenure_hari, 10);
    assert.equal(f.rata_jeda_hari, 5);
    assert.equal(f.frequency, 4);
  });

  test('rata_jeda_hari is rounded to 1 decimal like the DS notebook', () => {
    const f = features([order('2026-11-01T03:00:00Z'), order('2026-11-05T03:00:00Z'), order('2026-11-08T03:00:00Z'), order('2026-11-11T03:00:00Z')]);
    // 10 hari / 3 jeda = 3.333… -> 3.3
    assert.equal(f.rata_jeda_hari, 3.3);
  });

  test('BIASA_SATUAN and SATUAN count toward rasio_satuan; SATUAN 0 kg is included in rata_berat_kg', () => {
    const f = features([
      order('2026-11-10T03:00:00Z', { clothing_type: 'BIASA_SATUAN', weight_kg: 4, total_price: 60000 }),
      order('2026-11-12T03:00:00Z', { clothing_type: 'SATUAN', weight_kg: 0, total_price: 45000 }),
      order('2026-11-14T03:00:00Z', { clothing_type: 'BIASA', weight_kg: 2.5, total_price: 17500 }),
    ]);
    assert.equal(f.rasio_satuan, 0.667);
    assert.equal(f.total_berat_kg, 6.5);
    assert.equal(f.rata_berat_kg, 2.17);
    assert.equal(f.total_belanja_rp, 122500);
    assert.equal(f.rata_belanja_rp, 40833);
  });

  test('KHUSUS + SETRIKA_EXPRESS is not an Express/Kilat wash but counts as an additional service', () => {
    const f = features([
      order('2026-11-10T03:00:00Z', { laundry_type: 'KHUSUS', additional_service: 'SETRIKA_EXPRESS' }),
      order('2026-11-12T03:00:00Z', { laundry_type: 'EXPRESS' }),
      order('2026-11-14T03:00:00Z', { laundry_type: 'KILAT', additional_service: 'TREATMENT' }),
      order('2026-11-16T03:00:00Z', { laundry_type: 'REGULER', additional_service: 'LAINNYA' }),
    ]);
    assert.equal(f.rasio_express_kilat, 0.5);
    assert.equal(f.freq_layanan_tambahan, 3);
  });

  test('CANCELLED orders are ignored in every feature; only-cancelled history returns null', () => {
    const f = features([
      order('2026-11-01T03:00:00Z', { order_status: 'CANCELLED', laundry_type: 'KILAT', total_price: 999000 }),
      order('2026-11-20T03:00:00Z'),
      order('2026-11-29T03:00:00Z', { order_status: 'CANCELLED', clothing_type: 'SATUAN' }),
    ]);
    assert.equal(f.frequency, 1);
    assert.equal(f.total_belanja_rp, 21000);
    assert.equal(f.rasio_express_kilat, 0);
    assert.equal(f.rasio_satuan, 0);
    assert.equal(f.tenure_hari, 0);
    assert.equal(f.recency_hari, 10);
    assert.equal(buildRfmFeatures([order('2026-11-01T03:00:00Z', { order_status: 'CANCELLED' })], AS_OF, TZ), null);
    assert.equal(buildRfmFeatures([], AS_OF, TZ), null);
  });

  test('input order does not change the result', () => {
    const orders = [
      order('2026-11-14T03:00:00Z', { laundry_type: 'EXPRESS' }),
      order('2026-11-02T03:00:00Z'),
      order('2026-11-09T03:00:00Z', { clothing_type: 'SATUAN', weight_kg: 0 }),
    ];
    assert.deepEqual(features(orders), features([...orders].reverse()));
  });

  test('recency never goes negative for orders dated after as_of', () => {
    assert.equal(features([order('2026-12-02T03:00:00Z')]).recency_hari, 0);
  });
});

describe('roundHalfEven (setara pandas round)', () => {
  test('ties go to the even neighbour', () => {
    assert.equal(roundHalfEven(12500.5), 12500);
    assert.equal(roundHalfEven(12501.5), 12502);
    assert.equal(roundHalfEven(0.125, 2), 0.12);
    assert.equal(roundHalfEven(-2.5), -2);
  });

  test('non-ties round normally', () => {
    assert.equal(roundHalfEven(2 / 3, 3), 0.667);
    assert.equal(roundHalfEven(1 / 3, 3), 0.333);
    assert.equal(roundHalfEven(40833.33), 40833);
    assert.equal(roundHalfEven(0.1 + 0.2, 2), 0.3);
  });
});

describe('evaluateChurnCandidates', () => {
  const MODEL_OK: PredictChurnResponse = {
    status: 'success',
    is_churn: false,
    churn_probability: 0.1,
    risk_level: 'LOW',
    recommended_action: 'Aktif.',
    is_fallback: false,
  };
  const FALLBACK: PredictChurnResponse = { ...MODEL_OK, status: 'fallback', is_fallback: true };
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const candidates = (n: number): RfmFeatures[] =>
    Array.from({ length: n }, (_, i) => ({ ...features([order('2026-11-20T03:00:00Z')]), recency_hari: i }));

  test('keeps at most `concurrency` calls in flight and preserves candidate order', async () => {
    let active = 0;
    let peak = 0;
    const result = await evaluateChurnCandidates(candidates(12), {
      concurrency: 5,
      deadlineMs: 2000,
      predict: async (f) => {
        active += 1;
        peak = Math.max(peak, active);
        await sleep(5);
        active -= 1;
        return { ...MODEL_OK, churn_probability: f.recency_hari / 100 };
      },
    });
    assert.equal(peak, 5);
    assert.deepEqual(
      result.results.map((r) => r.churn_probability),
      Array.from({ length: 12 }, (_, i) => i / 100)
    );
    assert.equal(result.fallback_count, 0);
    assert.equal(result.circuit_open, false);
    assert.equal(result.deadline_exceeded, false);
  });

  test('first FastAPI failure opens the circuit: remaining candidates use the local fallback instantly', async () => {
    let calls = 0;
    const result = await evaluateChurnCandidates(candidates(20), {
      concurrency: 5,
      deadlineMs: 2000,
      predict: async () => {
        calls += 1;
        await sleep(5);
        return FALLBACK;
      },
    });
    assert.ok(calls <= 5, `FastAPI dipanggil ${calls} kali; seharusnya berhenti setelah gelombang pertama`);
    assert.equal(result.circuit_open, true);
    assert.equal(result.deadline_exceeded, false);
    assert.equal(result.fallback_count, 20);
    assert.ok(result.results.every((r) => r.is_fallback && ['LOW', 'MEDIUM', 'HIGH'].includes(String(r.risk_level))));
  });

  test('a failure does not wait for other slow in-flight calls', async () => {
    const started = Date.now();
    const result = await evaluateChurnCandidates(candidates(10), {
      concurrency: 5,
      deadlineMs: 4500,
      predict: async (f) => {
        if (f.recency_hari === 0) return FALLBACK;
        await sleep(400);
        return MODEL_OK;
      },
    });
    assert.ok(Date.now() - started < 200, 'kandidat yang sedang berjalan tidak boleh ditunggu setelah circuit terbuka');
    assert.equal(result.circuit_open, true);
    assert.equal(result.fallback_count, 10);
  });

  test('a rejected predictor is treated as a failure', async () => {
    const result = await evaluateChurnCandidates(candidates(3), {
      concurrency: 1,
      deadlineMs: 2000,
      predict: async () => {
        throw new Error('ECONNREFUSED');
      },
    });
    assert.equal(result.circuit_open, true);
    assert.equal(result.fallback_count, 3);
  });

  test('deadline budget cuts slow calls and reports deadline_exceeded', async () => {
    const started = Date.now();
    const result = await evaluateChurnCandidates(candidates(20), {
      concurrency: 5,
      deadlineMs: 50,
      predict: async () => {
        await sleep(400);
        return MODEL_OK;
      },
    });
    assert.ok(Date.now() - started < 300, 'evaluasi harus berhenti saat anggaran waktu habis');
    assert.equal(result.deadline_exceeded, true);
    assert.equal(result.circuit_open, false);
    assert.equal(result.fallback_count, 20);
  });

  test('empty candidate list resolves immediately', async () => {
    const result = await evaluateChurnCandidates([], { concurrency: 5, deadlineMs: 4500, predict: async () => MODEL_OK });
    assert.deepEqual(result, { results: [], fallback_count: 0, deadline_exceeded: false, circuit_open: false });
  });
});

describe('customer contact & validation', () => {
  test('contact exposes local, masked, and wa.me numbers', () => {
    assert.deepEqual(toCustomerContact('081200000001'), {
      customer_phone: '081200000001',
      customer_phone_masked: '0812****0001',
      wa_number: '6281200000001',
    });
  });

  test('churn-risk list limit defaults to 10 and is capped at 20', () => {
    assert.deepEqual(churnRiskListQuery.validate({}).value, { limit: 10, min_recency_days: 0 });
    assert.ok(churnRiskListQuery.validate({ limit: 21 }).error);
    assert.ok(churnRiskListQuery.validate({ limit: 0 }).error);
    assert.ok(churnRiskListQuery.validate({ min_recency_days: -1 }).error);
    assert.ok(churnRiskListQuery.validate({ risk_level: 'CRITICAL' }).error);
    assert.equal(churnRiskListQuery.validate({ limit: '20', risk_level: 'HIGH' }).value.limit, 20);
  });

  test('directory query defaults and limits', () => {
    assert.deepEqual(listCustomersQuery.validate({}).value, { page: 1, limit: 20, sort_by: 'last_order_at', sort_order: 'desc' });
    assert.ok(listCustomersQuery.validate({ limit: 101 }).error);
    assert.ok(listCustomersQuery.validate({ sort_by: 'customer_name' }).error);
    assert.ok(listCustomersQuery.validate({ search: 'x'.repeat(101) }).error);
  });

  test('phone param accepts 08 / 62 / +62 formats only', () => {
    for (const phone of ['081200000001', '6281200000001', '+6281200000001']) {
      assert.equal(customerPhoneParam.validate({ phone }).error, undefined, phone);
    }
    for (const phone of ['12345', '0812-0000-0001', 'abc', '+1555000000']) {
      assert.ok(customerPhoneParam.validate({ phone }).error, phone);
    }
  });
});
