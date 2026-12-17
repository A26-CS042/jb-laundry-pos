import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Request, Response } from 'express';
import { createReadinessHandler, getLiveness } from '../src/controllers/health.controller';

const mockRes = () => {
  const state: { statusCode: number; body: any } = { statusCode: 200, body: null };
  const res = {
    status(code: number) {
      state.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      state.body = payload;
      return this;
    },
  } as unknown as Response;
  return { res, state };
};

test('getLiveness returns 200 gateway health payload without database dependency', () => {
  const { res, state } = mockRes();
  getLiveness({} as Request, res);
  assert.equal(state.statusCode, 200);
  assert.equal(state.body.status, 'success');
  assert.equal(state.body.data.service, 'JB Laundry Backend Gateway');
});

test('createReadinessHandler returns 200 ready when database responds', async () => {
  const handler = createReadinessHandler({
    checkDatabase: async () => [{ '?column?': 1 }],
    checkAiService: async () => ({ status: 200 }),
  });
  const { res, state } = mockRes();
  await handler({ query: {} } as unknown as Request, res);
  assert.equal(state.statusCode, 200);
  assert.equal(state.body.data.status, 'ready');
  assert.equal(state.body.data.checks.database.status, 'up');
});

test('createReadinessHandler returns 503 unavailable without leaking DB credentials or error text', async () => {
  const handler = createReadinessHandler({
    checkDatabase: async () => {
      throw new Error('FATAL: password authentication failed for postgres://user:secret@db.internal:5432/prod');
    },
    checkAiService: async () => ({ status: 200 }),
  });
  const { res, state } = mockRes();
  await handler({ query: {} } as unknown as Request, res);
  assert.equal(state.statusCode, 503);
  assert.equal(state.body.status, 'error');
  const serialized = JSON.stringify(state.body);
  assert.equal(serialized.includes('secret'), false);
  assert.equal(serialized.includes('db.internal'), false);
});

test('createReadinessHandler handles database timeout cleanly with 503', async () => {
  const handler = createReadinessHandler({
    checkDatabase: () => new Promise(() => {}),
    checkAiService: async () => ({ status: 200 }),
    dbTimeoutMs: 25,
  });
  const { res, state } = mockRes();
  await handler({ query: {} } as unknown as Request, res);
  assert.equal(state.statusCode, 503);
});

test('createReadinessHandler returns 200 degraded when check_ai=true and AI service fails', async () => {
  const handler = createReadinessHandler({
    checkDatabase: async () => [{ '?column?': 1 }],
    checkAiService: async () => {
      throw new Error('ECONNREFUSED');
    },
    aiTimeoutMs: 100,
  });
  const { res, state } = mockRes();
  await handler({ query: { check_ai: 'true' } } as unknown as Request, res);
  assert.equal(state.statusCode, 200);
  assert.equal(state.body.data.status, 'degraded');
  assert.equal(state.body.data.checks.database.status, 'up');
  assert.equal(state.body.data.checks.ai_service.status, 'down');
});
