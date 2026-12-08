import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NextFunction, Request, Response } from 'express';
import { resolvePositiveInt } from '../src/config/env';
import { createRateLimiter } from '../src/middlewares/rateLimit.middleware';

const invokeLimiter = (
  limiter: ReturnType<typeof createRateLimiter>,
  ip: string
): { calledNext: boolean; statusCode: number; body: unknown; headers: Record<string, string> } => {
  let calledNext = false;
  let statusCode = 200;
  let body: unknown = null;
  const headers: Record<string, string> = {};

  const req = { ip, socket: { remoteAddress: ip } } as unknown as Request;
  const res = {
    setHeader(name: string, value: string) {
      headers[name] = value;
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: unknown) {
      body = payload;
      return this;
    },
  } as unknown as Response;

  limiter(req, res, (() => {
    calledNext = true;
  }) as NextFunction);

  return { calledNext, statusCode, body, headers };
};

test('createRateLimiter allows requests up to max, blocks max+1 with 429, and resets after windowMs', () => {
  let currentTime = 1_000_000;
  const limiter = createRateLimiter({
    windowMs: 60_000,
    max: 3,
    message: 'Batas tercapai.',
    now: () => currentTime,
  });

  const first = invokeLimiter(limiter, '203.0.113.10');
  assert.equal(first.calledNext, true);
  assert.equal(first.headers['RateLimit-Limit'], '3');
  assert.equal(first.headers['RateLimit-Remaining'], '2');
  assert.equal(first.headers['RateLimit-Reset'], '60');

  const second = invokeLimiter(limiter, '203.0.113.10');
  assert.equal(second.calledNext, true);
  assert.equal(second.headers['RateLimit-Remaining'], '1');

  const third = invokeLimiter(limiter, '203.0.113.10');
  assert.equal(third.calledNext, true);
  assert.equal(third.headers['RateLimit-Remaining'], '0');

  const fourth = invokeLimiter(limiter, '203.0.113.10');
  assert.equal(fourth.calledNext, false);
  assert.equal(fourth.statusCode, 429);
  assert.equal(fourth.headers['RateLimit-Remaining'], '0');
  assert.equal(fourth.headers['Retry-After'], '60');
  assert.deepEqual(fourth.body, { status: 'error', message: 'Batas tercapai.' });

  // Advance clock past windowMs -> quota resets cleanly.
  currentTime += 60_000;
  const afterReset = invokeLimiter(limiter, '203.0.113.10');
  assert.equal(afterReset.calledNext, true);
  assert.equal(afterReset.headers['RateLimit-Remaining'], '2');
});

test('createRateLimiter isolates distinct IPs and normalizes IPv4-mapped IPv6 addresses', () => {
  const currentTime = 2_000_000;
  const limiter = createRateLimiter({
    windowMs: 60_000,
    max: 2,
    message: 'Terlalu banyak permintaan.',
    now: () => currentTime,
  });

  assert.equal(invokeLimiter(limiter, '::ffff:192.0.2.10').headers['RateLimit-Remaining'], '1');
  assert.equal(invokeLimiter(limiter, '192.0.2.10').headers['RateLimit-Remaining'], '0');
  assert.equal(invokeLimiter(limiter, '192.0.2.10').statusCode, 429);

  // Different IP keeps its own full quota.
  const otherIp = invokeLimiter(limiter, '192.0.2.99');
  assert.equal(otherIp.calledNext, true);
  assert.equal(otherIp.headers['RateLimit-Remaining'], '1');
});

test('createRateLimiter bounds store size with maxEntries by pruning expired and oldest entries', () => {
  let currentTime = 3_000_000;
  const limiter = createRateLimiter({
    windowMs: 10_000,
    max: 1,
    message: 'Penuh.',
    maxEntries: 2,
    now: () => currentTime,
  });

  assert.equal(invokeLimiter(limiter, '10.0.0.1').calledNext, true);
  assert.equal(invokeLimiter(limiter, '10.0.0.2').calledNext, true);
  // Store is at capacity (2); inserting 10.0.0.3 evicts oldest (10.0.0.1).
  assert.equal(invokeLimiter(limiter, '10.0.0.3').calledNext, true);
  // 10.0.0.1 was evicted, so calling it again starts a fresh entry instead of 429.
  assert.equal(invokeLimiter(limiter, '10.0.0.1').calledNext, true);

  currentTime += 20_000;
  assert.equal(invokeLimiter(limiter, '10.0.0.4').calledNext, true);
});

test('resolvePositiveInt accepts positive integers and falls back with warning on invalid values', (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  assert.equal(resolvePositiveInt(undefined, 20, 'RATE_LIMIT_LOGIN_MAX'), 20);
  assert.equal(resolvePositiveInt('   ', 20, 'RATE_LIMIT_LOGIN_MAX'), 20);
  assert.equal(resolvePositiveInt(' 45 ', 20, 'RATE_LIMIT_LOGIN_MAX'), 45);
  assert.equal(resolvePositiveInt('0', 20, 'RATE_LIMIT_LOGIN_MAX'), 20);
  assert.equal(resolvePositiveInt('-5', 20, 'RATE_LIMIT_LOGIN_MAX'), 20);
  assert.equal(resolvePositiveInt('abc', 20, 'RATE_LIMIT_LOGIN_MAX'), 20);
  assert.equal(warn.mock.callCount(), 3);
});
