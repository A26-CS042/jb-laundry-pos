import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOriginAllowed, parseClientOrigins } from '../src/config/env';

test('parseClientOrigins defaults to localhost:5173 when undefined or blank', () => {
  assert.deepEqual(parseClientOrigins(undefined), ['http://localhost:5173']);
  assert.deepEqual(parseClientOrigins(''), ['http://localhost:5173']);
  assert.deepEqual(parseClientOrigins('   ,  , '), ['http://localhost:5173']);
});

test('parseClientOrigins normalizes trailing slashes and trims comma-separated origins', () => {
  assert.deepEqual(parseClientOrigins('http://localhost:5173/'), ['http://localhost:5173']);
  assert.deepEqual(
    parseClientOrigins(' http://localhost:5173/ , , https://jb-laundry.vercel.app/// '),
    ['http://localhost:5173', 'https://jb-laundry.vercel.app']
  );
});

test('isOriginAllowed permits requests without an Origin header (curl, server-to-server)', () => {
  assert.equal(isOriginAllowed(undefined, ['http://localhost:5173']), true);
});

test('isOriginAllowed matches exact origins with or without trailing slashes and rejects others', () => {
  const allowed = ['http://localhost:5173', 'https://jb-laundry.vercel.app'];
  assert.equal(isOriginAllowed('http://localhost:5173', allowed), true);
  assert.equal(isOriginAllowed('https://jb-laundry.vercel.app/', allowed), true);
  assert.equal(isOriginAllowed('https://evil.example.com', allowed), false);
});

test('isOriginAllowed supports wildcard * and subdomain wildcard patterns', () => {
  assert.equal(isOriginAllowed('https://anything.example.com', ['*']), true);

  const previewAllowed = ['http://localhost:5173', 'https://*.vercel.app'];
  assert.equal(isOriginAllowed('https://jb-laundry-preview.vercel.app', previewAllowed), true);
  assert.equal(isOriginAllowed('https://evil-vercel.app', previewAllowed), false);
  assert.equal(isOriginAllowed('https://foo.vercel.app.evil.com', previewAllowed), false);
});
