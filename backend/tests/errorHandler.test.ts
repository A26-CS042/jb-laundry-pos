import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import errorHandler, { GENERIC_SERVER_ERROR_MESSAGE } from '../src/middlewares/error.middleware';
import AppError from '../src/utils/appError';

const createMockRes = () => {
  const result: { statusCode: number; body: unknown } = { statusCode: 0, body: null };
  const res = {
    status(code: number) {
      result.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      result.body = payload;
      return this;
    },
  } as unknown as Response;
  return { res, result };
};

test('errorHandler sanitizes unhandled 500 errors in production without leaking err.message or stack', (t) => {
  t.mock.method(console, 'error', () => {});
  const originalEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';

  try {
    const { res, result } = createMockRes();
    errorHandler(
      new Error('password=super-secret-db-detail failed at 10.0.0.5'),
      {} as Request,
      res,
      (() => {}) as NextFunction
    );

    assert.equal(result.statusCode, 500);
    assert.deepEqual(result.body, {
      status: 'error',
      message: GENERIC_SERVER_ERROR_MESSAGE,
    });
  } finally {
    process.env.NODE_ENV = originalEnv;
  }
});

test('errorHandler keeps error message and stack in development for debugging', (t) => {
  t.mock.method(console, 'error', () => {});
  const originalEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';

  try {
    const { res, result } = createMockRes();
    const err = new Error('Detail kesalahan dev');
    errorHandler(err, {} as Request, res, (() => {}) as NextFunction);

    assert.equal(result.statusCode, 500);
    const body = result.body as { status: string; message: string; errors?: string };
    assert.equal(body.status, 'error');
    assert.equal(body.message, 'Detail kesalahan dev');
    assert.equal(typeof body.errors, 'string');
    assert.match(body.errors ?? '', /Detail kesalahan dev/);
  } finally {
    process.env.NODE_ENV = originalEnv;
  }
});

test('errorHandler sanitizes Axios errors without leaking err.message or config headers', (t) => {
  const consoleError = t.mock.method(console, 'error', () => {});
  const { res, result } = createMockRes();

  const axiosLikeError = Object.assign(new Error('connect ECONNREFUSED 10.20.30.40:8000'), {
    isAxiosError: true,
    code: 'ECONNREFUSED',
    response: { status: 502 },
    config: {
      headers: {
        'CF-Access-Client-Secret': 'top-secret-token',
      },
    },
  });

  errorHandler(axiosLikeError, {} as Request, res, (() => {}) as NextFunction);

  assert.equal(result.statusCode, 503);
  assert.deepEqual(result.body, {
    status: 'error',
    message: 'Layanan AI/Data Science sedang tidak dapat dijangkau. Silakan coba kembali atau gunakan estimasi standar.',
  });
  assert.equal(JSON.stringify(consoleError.mock.calls).includes('top-secret-token'), false);
});

test('errorHandler maps entity.too.large to 413 and malformed JSON SyntaxError to 400', (t) => {
  const warn = t.mock.method(console, 'warn', () => {});

  const { res: res413, result: out413 } = createMockRes();
  const payloadErr = Object.assign(new Error('request entity too large'), {
    type: 'entity.too.large',
    status: 413,
  });
  errorHandler(payloadErr, {} as Request, res413, (() => {}) as NextFunction);
  assert.equal(out413.statusCode, 413);
  assert.deepEqual(out413.body, {
    status: 'error',
    message: 'Ukuran payload request melebihi batas maksimum yang diizinkan.',
  });

  const { res: res400, result: out400 } = createMockRes();
  const jsonErr = Object.assign(new SyntaxError('Unexpected token'), { status: 400, body: '{bad' });
  errorHandler(jsonErr, {} as Request, res400, (() => {}) as NextFunction);
  assert.equal(out400.statusCode, 400);
  assert.deepEqual(out400.body, {
    status: 'error',
    message: 'Format payload JSON pada request body tidak valid.',
  });
  assert.equal(warn.mock.callCount(), 2);
});

test('errorHandler preserves AppError and maps Prisma codes cleanly', (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(console, 'warn', () => {});

  const { res: resApp, result: outApp } = createMockRes();
  errorHandler(new AppError(422, 'Tarif tidak aktif.', [{ field: 'laundry_type', message: 'Tidak aktif' }]), {} as Request, resApp, (() => {}) as NextFunction);
  assert.equal(outApp.statusCode, 422);
  assert.deepEqual(outApp.body, {
    status: 'error',
    message: 'Tarif tidak aktif.',
    errors: [{ field: 'laundry_type', message: 'Tidak aktif' }],
  });

  const { res: resP2002, result: outP2002 } = createMockRes();
  errorHandler(Object.assign(new Error('Unique'), { code: 'P2002', meta: { target: ['order_code'] } }), {} as Request, resP2002, (() => {}) as NextFunction);
  assert.equal(outP2002.statusCode, 409);

  const { res: resP2025, result: outP2025 } = createMockRes();
  errorHandler(Object.assign(new Error('Not found'), { code: 'P2025' }), {} as Request, resP2025, (() => {}) as NextFunction);
  assert.equal(outP2025.statusCode, 404);

  const { res: resP2003, result: outP2003 } = createMockRes();
  errorHandler(Object.assign(new Error('FK'), { code: 'P2003' }), {} as Request, resP2003, (() => {}) as NextFunction);
  assert.equal(outP2003.statusCode, 400);

  const { res: resP2034, result: outP2034 } = createMockRes();
  errorHandler(Object.assign(new Error('Serialization'), { code: 'P2034' }), {} as Request, resP2034, (() => {}) as NextFunction);
  assert.equal(outP2034.statusCode, 409);

  const { res: resInit, result: outInit } = createMockRes();
  const initErr = new Prisma.PrismaClientInitializationError('db down', '6.4.1');
  errorHandler(initErr, {} as Request, resInit, (() => {}) as NextFunction);
  assert.equal(outInit.statusCode, 503);
});
