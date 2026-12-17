import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REQUEST_ID_PATTERN, resolveRequestId } from '../src/middlewares/requestId.middleware';
import { getRequestId, runWithRequestContext } from '../src/utils/requestContext';

test('resolveRequestId preserves valid trace IDs and replaces invalid/injection inputs with UUID v4', () => {
  const valid = 'trace-abc_123.XYZ';
  assert.equal(resolveRequestId(valid), valid);

  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  for (const invalid of [
    undefined,
    '',
    'short',
    'bad\r\nX-Injected: true',
    'invalid spaces 123',
    'a'.repeat(65),
  ]) {
    const generated = resolveRequestId(invalid);
    assert.match(generated, uuidRe);
    assert.match(generated, REQUEST_ID_PATTERN);
  }
});

test('runWithRequestContext isolates X-Request-Id across concurrent async tasks', async () => {
  assert.equal(getRequestId(), undefined);

  const [a, b] = await Promise.all([
    runWithRequestContext({ requestId: 'req-alpha-001' }, async () => {
      await new Promise((r) => setTimeout(r, 15));
      return getRequestId();
    }),
    runWithRequestContext({ requestId: 'req-bravo-002' }, async () => {
      await new Promise((r) => setTimeout(r, 5));
      return getRequestId();
    }),
  ]);

  assert.equal(a, 'req-alpha-001');
  assert.equal(b, 'req-bravo-002');
  assert.equal(getRequestId(), undefined);
});
