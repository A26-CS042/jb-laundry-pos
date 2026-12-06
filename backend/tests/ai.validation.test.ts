import { test } from 'node:test';
import assert from 'node:assert/strict';
import { predictChurnSchema, websiteChatSchema } from '../src/validations/ai.validation';

const VALID_CHURN_PAYLOAD = {
  frequency: 3,
  total_belanja_rp: 180000,
  rata_belanja_rp: 60000,
  total_berat_kg: 15,
  rata_berat_kg: 5,
  rasio_express_kilat: 0.2,
  rasio_satuan: 0,
  freq_layanan_tambahan: 1,
  rata_jeda_hari: 18.5,
  recency_hari: 35,
  tenure_hari: 40,
};

test('predictChurnSchema accepts valid 11 DS features and defaults optional ratios', () => {
  const { error, value } = predictChurnSchema.validate({
    frequency: 1,
    total_belanja_rp: 28000,
    rata_belanja_rp: 28000,
    total_berat_kg: 4,
    rata_berat_kg: 4,
    recency_hari: 5,
    tenure_hari: 0,
  });
  assert.equal(error, undefined);
  assert.equal(value.rasio_express_kilat, 0);
  assert.equal(value.rata_jeda_hari, -1);
});

test('predictChurnSchema rejects out-of-range frequency and ratios', () => {
  assert.ok(predictChurnSchema.validate({ ...VALID_CHURN_PAYLOAD, frequency: 0 }).error);
  assert.ok(predictChurnSchema.validate({ ...VALID_CHURN_PAYLOAD, rasio_satuan: 1.5 }).error);
  assert.ok(predictChurnSchema.validate({ ...VALID_CHURN_PAYLOAD, recency_hari: -1 }).error);
});

test('websiteChatSchema accepts multi-turn messages[] and single message shorthand', () => {
  const multi = websiteChatSchema.validate({
    session_id: 'sess-1',
    messages: [
      { role: 'user', content: 'Harga express berapa?' },
      { role: 'assistant', content: 'Rp10.000/kg' },
      { role: 'user', content: 'Mau pesan jemput ya' },
    ],
  });
  assert.equal(multi.error, undefined);

  const single = websiteChatSchema.validate({
    message: 'Sudah ditaruh di pos Wisma Sani',
    session_id: 'sess-2',
  });
  assert.equal(single.error, undefined);
});

test('websiteChatSchema rejects empty payload or messages[] ending with assistant', () => {
  assert.ok(websiteChatSchema.validate({}).error);
  assert.ok(
    websiteChatSchema.validate({
      messages: [{ role: 'assistant', content: 'Halo' }],
    }).error
  );
  assert.ok(websiteChatSchema.validate({ message: '   ' }).error);
});
