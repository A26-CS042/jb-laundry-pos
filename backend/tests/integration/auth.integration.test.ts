import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import {
  ApiResponse,
  bearerFor,
  createFastApiStub,
  customer,
  prisma,
  RawRequest,
  resetDatabase,
  startApp,
  TEST_PASSWORD,
  TEST_USERS,
} from './helpers';
import { issueAccessToken } from '../../src/services/auth.service';

// Sama dengan CLIENT_ORIGIN & AUTH_COOKIE_NAME yang dipasang tests/integration/run.ts.
const ORIGIN = 'http://localhost:5173';
const COOKIE_NAME = 'jbl_session';

let request: RawRequest;
let close: () => Promise<void>;
const stub = createFastApiStub();

before(async () => {
  ({ request, close } = await startApp({ asRole: null }));
  await stub.start();
});
beforeEach(async () => {
  await resetDatabase();
  stub.setMode('ok');
});
after(async () => {
  await stub.stop();
  await close();
  await prisma.$disconnect();
});

type Call = [method: string, path: string, body?: unknown];

const orderPayload = (n = 1) => ({ ...customer(n), clothing_type: 'BIASA', laundry_type: 'REGULER', weight_kg: 3.5 });

const CHURN_PAYLOAD = {
  frequency: 3,
  total_belanja_rp: 180000,
  rata_belanja_rp: 60000,
  total_berat_kg: 15,
  rata_berat_kg: 5,
  rasio_express_kilat: 0,
  rasio_satuan: 0,
  freq_layanan_tambahan: 0,
  rata_jeda_hari: 18.5,
  recency_hari: 35,
  tenure_hari: 40,
};

const cashierCalls = (orderId: string): Call[] => [
  ['POST', '/orders', orderPayload(2)],
  ['GET', '/orders'],
  ['GET', `/orders/${orderId}`],
  ['GET', `/orders/${orderId}/whatsapp-link`],
  ['GET', '/transactions'],
  ['POST', '/transactions', { order_id: orderId, payment_method: 'CASH', amount: 1000 }],
  ['POST', '/ai/parse-whatsapp', { raw_chat_text: 'Halo kak mau cuci kiloan 5 kg ya' }],
  ['GET', '/auth/me'],
];

const OWNER_CALLS: Call[] = [
  ['GET', '/dashboard/summary'],
  ['GET', '/dashboard/revenue-trend'],
  ['GET', '/dashboard/service-distribution'],
  ['GET', '/dashboard/load-projection'],
  ['GET', '/reports/cash'],
  ['POST', '/ai/predict-churn', CHURN_PAYLOAD],
];

const login = (email: string, password: string, extra: Record<string, unknown> = {}) =>
  request('POST', '/auth/login', { body: { email, password, ...extra } });

const sessionSetCookie = (r: ApiResponse): string | undefined =>
  r.headers.getSetCookie().find((cookie) => cookie.startsWith(`${COOKIE_NAME}=`));

/** Login lalu kembalikan header Cookie seperti yang dikirim ulang browser. */
const loginCookie = async (role: 'OWNER' | 'STAFF'): Promise<string> => {
  const r = await login(TEST_USERS[role].email, TEST_PASSWORD);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const setCookie = sessionSetCookie(r);
  assert.ok(setCookie, 'login harus memasang cookie sesi');
  return setCookie.split(';')[0];
};

const createOrderAs = async (role: 'OWNER' | 'STAFF', n = 1): Promise<string> => {
  const r = await request('POST', '/orders', { body: orderPayload(n), headers: bearerFor(role) });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return r.json.data.id;
};

describe('POST /auth/login', () => {
  test('sets an HttpOnly session cookie and returns the profile without the password hash', async () => {
    const r = await login(TEST_USERS.STAFF.email, TEST_PASSWORD);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.deepEqual(r.json.data.user, {
      id: TEST_USERS.STAFF.id,
      name: TEST_USERS.STAFF.name,
      email: TEST_USERS.STAFF.email,
      role: 'STAFF',
    });
    assert.equal(r.json.data.token_type, 'Bearer');

    const claims = jwt.decode(r.json.data.access_token) as jwt.JwtPayload;
    assert.equal(claims.sub, TEST_USERS.STAFF.id);
    assert.equal((claims.exp as number) - (claims.iat as number), 12 * 60 * 60);
    assert.equal(new Date(r.json.data.expires_at).getTime(), (claims.exp as number) * 1000);

    const cookie = sessionSetCookie(r) ?? '';
    assert.match(cookie, /; HttpOnly/i);
    assert.match(cookie, /; SameSite=Lax/i);
    assert.match(cookie, /; Path=\//);
    assert.doesNotMatch(cookie, /Max-Age|Expires/i, 'tanpa remember_me cookie hanya berlaku selama sesi browser');
    assert.doesNotMatch(cookie, /; Secure/i);
  });

  test('remember_me keeps the cookie and the token for 7 days', async () => {
    const r = await login(TEST_USERS.OWNER.email, TEST_PASSWORD, { remember_me: true });
    assert.equal(r.status, 200);
    assert.match(sessionSetCookie(r) ?? '', /Max-Age=604800/);
    const claims = jwt.decode(r.json.data.access_token) as jwt.JwtPayload;
    assert.equal((claims.exp as number) - (claims.iat as number), 7 * 24 * 60 * 60);
  });

  test('matches the email case-insensitively', async () => {
    const r = await login('KASIR.Uji@Example.COM', TEST_PASSWORD);
    assert.equal(r.status, 200);
    assert.equal(r.json.data.user.id, TEST_USERS.STAFF.id);
  });

  test('a wrong password and an unknown email get the same 401 and no cookie', async () => {
    const wrong = await login(TEST_USERS.STAFF.email, 'kata-sandi-keliru');
    const unknown = await login('belum.terdaftar@example.com', TEST_PASSWORD);
    for (const r of [wrong, unknown]) {
      assert.equal(r.status, 401);
      assert.equal(r.json.message, 'Email atau kata sandi salah.');
      assert.equal(sessionSetCookie(r), undefined);
    }
  });

  test('a deactivated account is refused with 403 even with the right password', async () => {
    await prisma.user.update({ where: { id: TEST_USERS.STAFF.id }, data: { is_active: false } });
    const r = await login(TEST_USERS.STAFF.email, TEST_PASSWORD);
    assert.equal(r.status, 403);
    assert.equal(sessionSetCookie(r), undefined);
  });

  test('rejects an invalid payload with 400', async () => {
    const r = await request('POST', '/auth/login', { body: { email: 'bukan-email', password: '' } });
    assert.equal(r.status, 400);
    assert.deepEqual(r.json.errors.map((e: { field: string }) => e.field).sort(), ['email', 'password']);
  });
});

describe('authenticate', () => {
  test('accepts the session cookie and the Bearer token on GET /auth/me', async () => {
    const viaCookie = await request('GET', '/auth/me', { headers: { Cookie: await loginCookie('STAFF') } });
    assert.equal(viaCookie.status, 200);
    assert.deepEqual(viaCookie.json.data, {
      id: TEST_USERS.STAFF.id,
      name: TEST_USERS.STAFF.name,
      email: TEST_USERS.STAFF.email,
      role: 'STAFF',
    });

    const viaBearer = await request('GET', '/auth/me', { headers: bearerFor('OWNER') });
    assert.equal(viaBearer.status, 200);
    assert.equal(viaBearer.json.data.role, 'OWNER');
    assert.equal(viaBearer.headers.get('cache-control'), 'no-store');
  });

  test('rejects missing, malformed, expired and foreign-signed tokens with 401', async () => {
    const foreign = jwt.sign({ role: 'OWNER' }, 'secret-lain-yang-tidak-dikenal-server-0123456789', {
      subject: TEST_USERS.OWNER.id,
      issuer: 'jb-laundry-backend',
      audience: 'jb-laundry-pos',
      expiresIn: 600,
    });
    const expired = issueAccessToken(TEST_USERS.OWNER, -60).token;
    const cases: Array<Record<string, string>> = [
      {},
      { Authorization: 'Bearer bukan.token.jwt' },
      { Authorization: `Basic ${Buffer.from('pemilik:rahasia').toString('base64')}` },
      { Authorization: `Bearer ${foreign}` },
      { Authorization: `Bearer ${expired}` },
      { Cookie: `${COOKIE_NAME}=bukan-token` },
    ];
    for (const headers of cases) {
      const r = await request('GET', '/auth/me', { headers });
      assert.equal(r.status, 401, JSON.stringify(headers));
      assert.equal(r.json.status, 'error');
    }
  });

  test('a token stops working as soon as the account is deactivated or deleted', async () => {
    const headers = bearerFor('STAFF');
    assert.equal((await request('GET', '/orders', { headers })).status, 200);

    await prisma.user.update({ where: { id: TEST_USERS.STAFF.id }, data: { is_active: false } });
    assert.equal((await request('GET', '/orders', { headers })).status, 401);

    await prisma.user.delete({ where: { id: TEST_USERS.STAFF.id } });
    assert.equal((await request('GET', '/orders', { headers })).status, 401);
  });

  test('a demoted owner loses owner access without logging out', async () => {
    const headers = bearerFor('OWNER');
    assert.equal((await request('GET', '/dashboard/summary', { headers })).status, 200);
    await prisma.user.update({ where: { id: TEST_USERS.OWNER.id }, data: { role: 'STAFF' } });
    assert.equal((await request('GET', '/dashboard/summary', { headers })).status, 403);
  });

  test('the cookie takes priority over the Bearer header', async () => {
    const r = await request('GET', '/dashboard/summary', {
      headers: { Cookie: await loginCookie('STAFF'), ...bearerFor('OWNER') },
    });
    assert.equal(r.status, 403);
  });
});

describe('access matrix', () => {
  test('public endpoints stay open without a token', async () => {
    const orderId = await createOrderAs('STAFF');
    const publicCalls: Call[] = [
      ['GET', '/health'],
      ['GET', '/services'],
      ['GET', `/orders/${orderId}/receipt`],
      ['POST', '/chat', { message: 'Berapa tarif cuci express?' }],
      ['POST', '/auth/logout'],
    ];
    for (const [method, path, body] of publicCalls) {
      const r = await request(method, path, { body });
      assert.equal(r.status, 200, `${method} ${path}: ${JSON.stringify(r.json)}`);
    }
  });

  test('cashier and owner endpoints answer 401 without a token, before validating input', async () => {
    const orderId = await createOrderAs('STAFF');
    for (const [method, path, body] of [...cashierCalls(orderId), ...OWNER_CALLS]) {
      const r = await request(method, path, { body });
      assert.equal(r.status, 401, `${method} ${path}`);
    }
    assert.equal((await request('POST', '/orders', { body: { weight_kg: -1 } })).status, 401);
    assert.equal(await prisma.order.count(), 1);
    assert.equal(await prisma.transaction.count(), 0);
  });

  test('STAFF can use every cashier endpoint but gets 403 on owner endpoints', async () => {
    const staff = bearerFor('STAFF');
    const orderId = await createOrderAs('STAFF');
    for (const [method, path, body] of cashierCalls(orderId)) {
      const r = await request(method, path, { body, headers: staff });
      assert.ok([200, 201].includes(r.status), `${method} ${path}: ${r.status} ${JSON.stringify(r.json)}`);
    }
    for (const [method, path, body] of OWNER_CALLS) {
      const r = await request(method, path, { body, headers: staff });
      assert.equal(r.status, 403, `${method} ${path}`);
      assert.equal(r.json.message, 'Akses ditolak: fitur ini khusus pemilik usaha.');
    }
  });

  test('OWNER can use every owner endpoint', async () => {
    const owner = bearerFor('OWNER');
    for (const [method, path, body] of OWNER_CALLS) {
      const r = await request(method, path, { body, headers: owner });
      assert.equal(r.status, 200, `${method} ${path}: ${JSON.stringify(r.json)}`);
    }
  });
});

describe('audit trail', () => {
  test('orders, payments and AI parsing logs record the signed-in user', async () => {
    const staff = bearerFor('STAFF');
    const orderId = await createOrderAs('STAFF');
    const payment = await request('POST', '/transactions', {
      body: { order_id: orderId, payment_method: 'QRIS', amount: 25000 },
      headers: staff,
    });
    const parsed = await request('POST', '/ai/parse-whatsapp', {
      body: { raw_chat_text: 'Halo kak mau cuci kiloan 5 kg ya' },
      headers: staff,
    });
    assert.deepEqual([payment.status, parsed.status], [201, 200]);

    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).created_by, TEST_USERS.STAFF.id);
    assert.equal((await prisma.transaction.findFirstOrThrow({ where: { order_id: orderId } })).recorded_by, TEST_USERS.STAFF.id);
    assert.equal((await prisma.aiParsingLog.findFirstOrThrow()).requested_by, TEST_USERS.STAFF.id);
  });
});

describe('CSRF origin check for cookie sessions', () => {
  test('cookie-based mutations need an allowed Origin or Referer', async () => {
    const cookie = await loginCookie('STAFF');
    const post = (headers: Record<string, string>, n: number) =>
      request('POST', '/orders', { body: orderPayload(n), headers: { Cookie: cookie, ...headers } });

    assert.equal((await post({ Origin: ORIGIN }, 1)).status, 201);
    assert.equal((await post({ Referer: `${ORIGIN}/kasir` }, 2)).status, 201);

    for (const headers of [{ Origin: 'https://evil.example.com' }, { Origin: 'null' }, {}]) {
      const r = await post(headers, 3);
      assert.equal(r.status, 403, JSON.stringify(headers));
    }
    assert.equal(await prisma.order.count(), 2);
  });

  test('Bearer mutations and cookie reads are not subject to the Origin check', async () => {
    assert.equal((await request('POST', '/orders', { body: orderPayload(), headers: bearerFor('STAFF') })).status, 201);
    assert.equal((await request('GET', '/orders', { headers: { Cookie: await loginCookie('STAFF') } })).status, 200);
  });
});

describe('POST /auth/logout', () => {
  test('clears the session cookie with the same attributes it was set with', async () => {
    const r = await request('POST', '/auth/logout', {
      headers: { Cookie: await loginCookie('OWNER'), Origin: ORIGIN },
    });
    assert.equal(r.status, 200);
    const cleared = sessionSetCookie(r) ?? '';
    assert.match(cleared, new RegExp(`^${COOKIE_NAME}=;`));
    assert.match(cleared, /Expires=Thu, 01 Jan 1970 00:00:00 GMT/);
    assert.match(cleared, /; Path=\//);
    assert.match(cleared, /; HttpOnly/i);
    assert.match(cleared, /; SameSite=Lax/i);
  });

  test('rejects cookie-bearing logout with untrusted, null, or missing Origin', async () => {
    const cookie = await loginCookie('OWNER');
    for (const headers of [{ Origin: 'https://evil.example.com' }, { Origin: 'null' }, {}]) {
      const r = await request('POST', '/auth/logout', { headers: { Cookie: cookie, ...headers } });
      assert.equal(r.status, 403, JSON.stringify(headers));
      assert.equal(sessionSetCookie(r), undefined);
    }
  });

  test('still clears an expired or malformed cookie when Origin is trusted', async () => {
    const expired = issueAccessToken(TEST_USERS.OWNER, -60).token;
    for (const token of [expired, 'bukan-token-valid']) {
      const r = await request('POST', '/auth/logout', {
        headers: { Cookie: `${COOKIE_NAME}=${token}`, Origin: ORIGIN },
      });
      assert.equal(r.status, 200);
      assert.match(sessionSetCookie(r) ?? '', new RegExp(`^${COOKIE_NAME}=;`));
    }
  });
});
