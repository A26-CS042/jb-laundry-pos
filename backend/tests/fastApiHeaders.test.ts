import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeServiceUrl, parseFastApiCustomHeaders } from '../src/config/env';
import { buildFastApiHeaders } from '../src/config/axios';

test('parseFastApiCustomHeaders returns empty object when undefined or blank', () => {
  assert.deepEqual(parseFastApiCustomHeaders(undefined), {});
  assert.deepEqual(parseFastApiCustomHeaders(''), {});
  assert.deepEqual(parseFastApiCustomHeaders('   '), {});
});

test('parseFastApiCustomHeaders parses valid JSON object and trims keys/values', () => {
  const raw =
    '{" CF-Access-Client-Id ":" 9c8cfaeaec47f1b1d4925d34e055a696.access ","CF-Access-Client-Secret":"secret-val"}';
  assert.deepEqual(parseFastApiCustomHeaders(raw), {
    'CF-Access-Client-Id': '9c8cfaeaec47f1b1d4925d34e055a696.access',
    'CF-Access-Client-Secret': 'secret-val',
  });
});

test('parseFastApiCustomHeaders ignores blank keys, blank values, and non-string values', () => {
  const raw = '{"": "abc", "   ": "def", "X-Empty": "   ", "X-Num": 123, "X-Bool": true, "X-Valid": "ok"}';
  assert.deepEqual(parseFastApiCustomHeaders(raw), {
    'X-Valid': 'ok',
  });
});

test('parseFastApiCustomHeaders returns empty object on invalid JSON or non-object JSON without throwing', () => {
  const originalWarn = console.warn;
  const warnings: string[] = [];
  console.warn = (...args: unknown[]) => {
    warnings.push(args.map(String).join(' '));
  };

  try {
    assert.deepEqual(parseFastApiCustomHeaders('{invalid-json'), {});
    assert.deepEqual(parseFastApiCustomHeaders('["a", "b"]'), {});
    assert.deepEqual(parseFastApiCustomHeaders('"abc"'), {});
    assert.deepEqual(parseFastApiCustomHeaders('null'), {});
    assert.equal(warnings.length, 4);
  } finally {
    console.warn = originalWarn;
  }
});

test('buildFastApiHeaders merges optional custom headers with default gateway headers', () => {
  assert.deepEqual(buildFastApiHeaders({}), {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Client-Source': 'express-backend-gateway',
  });

  assert.deepEqual(buildFastApiHeaders({ 'CF-Access-Client-Id': 'id' }), {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Client-Source': 'express-backend-gateway',
    'CF-Access-Client-Id': 'id',
  });
});

test('normalizeServiceUrl trims whitespace and trailing slashes with fallback when blank', () => {
  assert.equal(normalizeServiceUrl(' https://ai.example.com/// '), 'https://ai.example.com');
  assert.equal(normalizeServiceUrl('http://localhost:8000/'), 'http://localhost:8000');
  assert.equal(normalizeServiceUrl('   '), 'http://localhost:8000');
  assert.equal(normalizeServiceUrl(undefined), 'http://localhost:8000');
});
