import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isOriginAllowed,
  parseClientOrigins,
  resolveDefaultPublicWebUrl,
  resolveTrustProxy,
} from '../src/config/env';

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

test('isOriginAllowed limits * to a single hostname label', () => {
  const previewAllowed = ['https://*.vercel.app'];
  assert.equal(isOriginAllowed('https://jb-laundry-git-feature-x-a26.vercel.app', previewAllowed), true);
  assert.equal(isOriginAllowed('https://evil.com?.vercel.app', previewAllowed), false);
  assert.equal(isOriginAllowed('https://a@evil.vercel.app', previewAllowed), false);
  assert.equal(isOriginAllowed('https://evil.com/.vercel.app', previewAllowed), false);
  assert.equal(isOriginAllowed('https://a.b.vercel.app', previewAllowed), false);
});

test('resolveDefaultPublicWebUrl prefers a public https origin over localhost and skips wildcards', () => {
  assert.equal(
    resolveDefaultPublicWebUrl(['http://localhost:5173', 'https://*.vercel.app', 'https://jb-laundry.vercel.app']),
    'https://jb-laundry.vercel.app'
  );
  assert.equal(
    resolveDefaultPublicWebUrl(['https://localhost:5173', 'https://jb-laundry.vercel.app']),
    'https://jb-laundry.vercel.app'
  );
});

test('resolveDefaultPublicWebUrl falls back to the first concrete origin, then localhost:5173', () => {
  assert.equal(resolveDefaultPublicWebUrl(['http://localhost:5173', 'https://*.vercel.app']), 'http://localhost:5173');
  assert.equal(resolveDefaultPublicWebUrl(['https://*.vercel.app']), 'http://localhost:5173');
});

test('resolveTrustProxy defaults to 1 hop on Vercel or production and 0 elsewhere', () => {
  assert.equal(resolveTrustProxy(undefined, { vercel: '1', nodeEnv: 'development' }), 1);
  assert.equal(resolveTrustProxy(undefined, { nodeEnv: 'production' }), 1);
  assert.equal(resolveTrustProxy('', { vercel: ' ', nodeEnv: 'development' }), 0);
  assert.equal(resolveTrustProxy('   ', { nodeEnv: 'test' }), 0);
});

test('resolveTrustProxy honours an explicit hop count', () => {
  assert.equal(resolveTrustProxy('0', { vercel: '1', nodeEnv: 'production' }), 0);
  assert.equal(resolveTrustProxy(' 2 ', { nodeEnv: 'development' }), 2);
});

test('resolveTrustProxy rejects non-numeric values such as true and keeps the default', (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  assert.equal(resolveTrustProxy('true', { nodeEnv: 'production' }), 1);
  assert.equal(resolveTrustProxy('-1', { nodeEnv: 'development' }), 0);
  assert.equal(resolveTrustProxy('1.5', { vercel: '1', nodeEnv: 'development' }), 1);
  assert.equal(warn.mock.callCount(), 3);
});
