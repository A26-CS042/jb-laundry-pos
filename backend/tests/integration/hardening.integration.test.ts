import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RATE_LIMIT_CHAT_MAX,
  RATE_LIMIT_LOGIN_MAX,
} from '../../src/config/env';
import { resetAllRateLimiters } from '../../src/middlewares/rateLimit.middleware';
import {
  createFastApiStub,
  prisma,
  RawRequest,
  resetDatabase,
  startApp,
  TEST_USERS,
} from './helpers';

let request: RawRequest;
let close: () => Promise<void>;
const stub = createFastApiStub();

before(async () => {
  await stub.start();
  ({ request, close } = await startApp({ asRole: null }));
});

beforeEach(async () => {
  resetAllRateLimiters();
  await resetDatabase();
  stub.setMode('ok');
});

after(async () => {
  resetAllRateLimiters();
  await close();
  await stub.stop();
  await prisma.$disconnect();
});

describe('Security Hardening (CORS, Payload Limit & Rate Limiting)', () => {
  test('CORS echoes allowed origin with credentials and omits header for disallowed origins', async () => {
    const allowed = await request('GET', '/services', {
      headers: { Origin: 'http://localhost:5173' },
    });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    assert.equal(allowed.headers.get('access-control-allow-credentials'), 'true');

    const disallowed = await request('GET', '/services', {
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(disallowed.headers.get('access-control-allow-origin'), null);
  });

  test('rejects request bodies exceeding 256kb with sanitized 413 error', async () => {
    const oversizedPayload = JSON.stringify({ message: 'a'.repeat(300 * 1024) });
    const res = await request('POST', '/chat', { rawBody: oversizedPayload });
    assert.equal(res.status, 413);
    assert.equal(res.json.status, 'error');
    assert.equal(res.json.message, 'Ukuran payload request melebihi batas maksimum yang diizinkan.');
  });

  test('rate limits POST /auth/login after RATE_LIMIT_LOGIN_MAX attempts and keeps /health open', async () => {
    for (let i = 0; i < RATE_LIMIT_LOGIN_MAX; i += 1) {
      const r = await request('POST', '/auth/login', {
        body: { email: TEST_USERS.STAFF.email, password: 'salah-password' },
      });
      assert.equal(r.status, 401, `attempt ${i + 1} should reach auth controller`);
    }

    const blocked = await request('POST', '/auth/login', {
      body: { email: TEST_USERS.STAFF.email, password: 'salah-password' },
    });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.json.status, 'error');
    assert.equal(blocked.headers.get('ratelimit-remaining'), '0');
    assert.ok(blocked.headers.get('retry-after'), 'Retry-After header must be set on 429');

    const health = await request('GET', '/health');
    assert.equal(health.status, 200);
  });

  test('rate limits POST /chat after RATE_LIMIT_CHAT_MAX requests', async () => {
    for (let i = 0; i < RATE_LIMIT_CHAT_MAX; i += 1) {
      const r = await request('POST', '/chat', {
        body: { session_id: 'sess-rl', message: 'Berapa tarif cuci express?' },
      });
      assert.equal(r.status, 200, `chat request ${i + 1} should succeed`);
    }

    const blocked = await request('POST', '/chat', {
      body: { session_id: 'sess-rl', message: 'Berapa tarif cuci express?' },
    });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.json.status, 'error');
    assert.equal(blocked.headers.get('ratelimit-remaining'), '0');
    assert.ok(blocked.headers.get('retry-after'), 'Retry-After header must be set on 429');
  });
});
