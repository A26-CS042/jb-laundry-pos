import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { resolveAuthCookieConfig, resolveJwtSecret } from '../src/config/env';
import {
  authorize,
  createCookieOriginGuard,
  extractAccessToken,
  isTrustedMutationOrigin,
  resolveRequestOrigin,
} from '../src/middlewares/auth.middleware';
import { issueAccessToken, requireJwtSecret, verifyAccessToken } from '../src/services/auth.service';
import AppError from '../src/utils/appError';

const SECRET = 'unit-test-only-jwt-secret-0123456789abcdef';
const USER = { id: '00000000-0000-4000-8000-00000000a001', role: 'OWNER' as const };

const expectAppError = (fn: () => unknown, statusCode: number, message?: RegExp): void => {
  assert.throws(
    fn,
    (err: unknown) => err instanceof AppError && err.statusCode === statusCode && (!message || message.test(err.message))
  );
};

test('resolveJwtSecret treats blank and short secrets as not configured', () => {
  assert.equal(resolveJwtSecret(undefined), null);
  assert.equal(resolveJwtSecret('   '), null);
  assert.equal(resolveJwtSecret('terlalu-pendek'), null);
  assert.equal(resolveJwtSecret(`  ${SECRET}  `), SECRET);
});

test('resolveAuthCookieConfig defaults to SameSite=Lax and turns Secure on only in production', () => {
  assert.deepEqual(resolveAuthCookieConfig({}, 'development'), { name: 'jbl_session', sameSite: 'lax', secure: false });
  assert.deepEqual(resolveAuthCookieConfig({}, 'production'), { name: 'jbl_session', sameSite: 'lax', secure: true });
});

test('resolveAuthCookieConfig reads env overrides and forces Secure for SameSite=None', () => {
  assert.deepEqual(
    resolveAuthCookieConfig({ name: 'pos_auth', sameSite: 'Strict', secure: 'TRUE', domain: ' .domain-umkm.com ' }, 'development'),
    { name: 'pos_auth', sameSite: 'strict', secure: true, domain: '.domain-umkm.com' }
  );
  assert.equal(resolveAuthCookieConfig({ sameSite: 'none', secure: 'false' }, 'production').secure, true);
  assert.deepEqual(
    resolveAuthCookieConfig({ name: 'nama buruk;', sameSite: 'longgar', secure: 'ya', domain: 'evil.com/path' }, 'development'),
    { name: 'jbl_session', sameSite: 'lax', secure: false }
  );
});

test('extractAccessToken prefers the cookie and parses Bearer headers strictly', () => {
  assert.deepEqual(extractAccessToken('token-cookie', 'Bearer token-header'), { token: 'token-cookie', source: 'cookie' });
  assert.deepEqual(extractAccessToken(undefined, 'Bearer token-header'), { token: 'token-header', source: 'bearer' });
  assert.deepEqual(extractAccessToken('', 'bearer token-header'), { token: 'token-header', source: 'bearer' });
  assert.equal(extractAccessToken(undefined, 'Bearer'), null);
  assert.equal(extractAccessToken(undefined, 'Bearer dua bagian'), null);
  assert.equal(extractAccessToken(undefined, 'Basic dXNlcjpwYXNz'), null);
  assert.equal(extractAccessToken({ nested: 'object' }, undefined), null);
});

test('resolveRequestOrigin falls back to the origin of the Referer', () => {
  assert.equal(resolveRequestOrigin('http://localhost:5173', 'https://lain.example.com/x'), 'http://localhost:5173');
  assert.equal(resolveRequestOrigin(undefined, 'http://localhost:5173/kasir?tab=1'), 'http://localhost:5173');
  assert.equal(resolveRequestOrigin(undefined, 'bukan url'), null);
  assert.equal(resolveRequestOrigin(undefined, undefined), null);
});

test('isTrustedMutationOrigin requires a listed origin and never trusts the bare * pattern', () => {
  const allowed = ['http://localhost:5173', 'https://*.domain-umkm.com', '*'];
  assert.equal(isTrustedMutationOrigin('http://localhost:5173', allowed), true);
  assert.equal(isTrustedMutationOrigin('https://kasir.domain-umkm.com', allowed), true);
  assert.equal(isTrustedMutationOrigin('https://evil.example.com', allowed), false);
  assert.equal(isTrustedMutationOrigin('null', allowed), false);
  assert.equal(isTrustedMutationOrigin(null, allowed), false);
});

test('issueAccessToken and verifyAccessToken round-trip the user id and role', () => {
  const { token, expiresAt } = issueAccessToken(USER, 3600, SECRET);
  assert.deepEqual(verifyAccessToken(token, SECRET), { sub: USER.id, role: 'OWNER' });
  assert.ok(Math.abs(expiresAt.getTime() - (Date.now() + 3600_000)) < 2000);
});

test('verifyAccessToken rejects expired, tampered, foreign, unsigned and malformed tokens with 401', () => {
  const { token } = issueAccessToken(USER, 3600, SECRET);
  const [header, payload, signature] = token.split('.');
  const unsigned = `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${payload}.`;
  const tamperedPayload = Buffer.from(JSON.stringify({ ...(jwt.decode(token) as object), sub: 'akun-lain' })).toString('base64url');
  const noIssuer = jwt.sign({ role: 'OWNER' }, SECRET, { subject: USER.id, expiresIn: 60 });
  const unknownRole = jwt.sign({ role: 'ADMIN' }, SECRET, {
    subject: USER.id,
    issuer: 'jb-laundry-backend',
    audience: 'jb-laundry-pos',
    expiresIn: 60,
  });

  expectAppError(() => verifyAccessToken(issueAccessToken(USER, -10, SECRET).token, SECRET), 401, /berakhir/);
  expectAppError(() => verifyAccessToken(token, 'secret-lain-yang-juga-cukup-panjang-0123456789'), 401);
  expectAppError(() => verifyAccessToken(unsigned, SECRET), 401);
  expectAppError(() => verifyAccessToken(`${header}.${tamperedPayload}.${signature}`, SECRET), 401);
  expectAppError(() => verifyAccessToken(noIssuer, SECRET), 401);
  expectAppError(() => verifyAccessToken(unknownRole, SECRET), 401);
  expectAppError(() => verifyAccessToken('bukan-jwt', SECRET), 401);
});

test('a missing JWT_SECRET fails closed with 500 instead of issuing or accepting tokens', () => {
  expectAppError(() => requireJwtSecret(null), 500, /JWT_SECRET/);
  assert.equal(requireJwtSecret(SECRET), SECRET);
  expectAppError(() => issueAccessToken(USER, 60, null), 500, /JWT_SECRET/);
  expectAppError(() => verifyAccessToken('token-apa-saja', null), 500, /JWT_SECRET/);
});

const runCookieOriginGuard = (
  cookies: Record<string, unknown> | undefined,
  headers: Record<string, string | undefined> = {}
): unknown => {
  let forwarded: unknown = 'next tidak dipanggil';
  const req = {
    cookies,
    get: (name: string) => headers[name.toLowerCase()],
  } as unknown as Request;
  createCookieOriginGuard(['http://localhost:5173'], 'jbl_session')(req, {} as Response, (err?: unknown) => {
    forwarded = err;
  });
  return forwarded;
};

test('createCookieOriginGuard allows cookieless requests and enforces Origin/Referer when cookie is present', () => {
  assert.equal(runCookieOriginGuard(undefined), undefined);
  assert.equal(runCookieOriginGuard({}), undefined);
  assert.equal(runCookieOriginGuard({ jbl_session: '' }), undefined);
  assert.equal(runCookieOriginGuard({ jbl_session: 'expired-or-active' }, { origin: 'http://localhost:5173' }), undefined);
  assert.equal(
    runCookieOriginGuard({ jbl_session: 'expired-or-active' }, { referer: 'http://localhost:5173/kasir' }),
    undefined
  );

  for (const headers of [{}, { origin: 'null' }, { origin: 'https://evil.example.com' }]) {
    const err = runCookieOriginGuard({ jbl_session: 'expired-or-active' }, headers);
    assert.ok(err instanceof AppError && err.statusCode === 403, JSON.stringify(headers));
  }
});

const runAuthorize = (roles: Parameters<typeof authorize>, user?: Request['user']): unknown => {
  let forwarded: unknown = 'next tidak dipanggil';
  authorize(...roles)({ user } as Request, {} as Response, (err?: unknown) => {
    forwarded = err;
  });
  return forwarded;
};

test('authorize lets allowed roles through and answers 401 or 403 otherwise', () => {
  assert.equal(runAuthorize(['OWNER'], { id: USER.id, role: 'OWNER' }), undefined);
  assert.equal(runAuthorize(['STAFF', 'OWNER'], { id: USER.id, role: 'STAFF' }), undefined);

  const forbidden = runAuthorize(['OWNER'], { id: USER.id, role: 'STAFF' });
  assert.ok(forbidden instanceof AppError && forbidden.statusCode === 403);
  assert.equal(forbidden.message, 'Akses ditolak: fitur ini khusus pemilik usaha.');

  const anonymous = runAuthorize(['STAFF', 'OWNER']);
  assert.ok(anonymous instanceof AppError && anonymous.statusCode === 401);
});
