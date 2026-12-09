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
    parseClientOrigins(' http://localhost:5173/ , , https://domain-umkm.com/// '),
    ['http://localhost:5173', 'https://domain-umkm.com']
  );
});

test('parseClientOrigins rejects open wildcard * and invalid origin patterns (fail-closed)', (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  assert.deepEqual(parseClientOrigins('*'), []);
  assert.deepEqual(parseClientOrigins('https://*, http://localhost:5173, *'), ['http://localhost:5173']);
  assert.deepEqual(parseClientOrigins('https://*.com, *://domain-umkm.com, null'), []);
  assert.equal(warn.mock.callCount(), 6);
});

test('isOriginAllowed permits requests without an Origin header (curl, server-to-server)', () => {
  assert.equal(isOriginAllowed(undefined, ['http://localhost:5173']), true);
});

test('isOriginAllowed matches exact origins with or without trailing slashes and rejects others', () => {
  const allowed = ['http://localhost:5173', 'https://domain-umkm.com'];
  assert.equal(isOriginAllowed('http://localhost:5173', allowed), true);
  assert.equal(isOriginAllowed('https://domain-umkm.com/', allowed), true);
  assert.equal(isOriginAllowed('https://evil.example.com', allowed), false);
});

test('isOriginAllowed rejects open wildcard * and null origin while supporting strict subdomain wildcards', () => {
  assert.equal(isOriginAllowed('https://anything.example.com', ['*']), false);
  assert.equal(isOriginAllowed('null', ['null', 'http://localhost:5173']), false);
  assert.equal(isOriginAllowed('https://domain-umkm.com', []), false);

  const subdomainAllowed = ['http://localhost:5173', 'https://*.domain-umkm.com'];
  assert.equal(isOriginAllowed('https://kasir.domain-umkm.com', subdomainAllowed), true);
  assert.equal(isOriginAllowed('https://evil-domain-umkm.com', subdomainAllowed), false);
  assert.equal(isOriginAllowed('https://foo.domain-umkm.com.evil.com', subdomainAllowed), false);
});

test('isOriginAllowed limits * to a single hostname label', () => {
  const subdomainAllowed = ['https://*.domain-umkm.com'];
  assert.equal(isOriginAllowed('https://kasir-pos.domain-umkm.com', subdomainAllowed), true);
  assert.equal(isOriginAllowed('https://evil.com?.domain-umkm.com', subdomainAllowed), false);
  assert.equal(isOriginAllowed('https://a@evil.domain-umkm.com', subdomainAllowed), false);
  assert.equal(isOriginAllowed('https://evil.com/.domain-umkm.com', subdomainAllowed), false);
  assert.equal(isOriginAllowed('https://a.b.domain-umkm.com', subdomainAllowed), false);
});

test('resolveDefaultPublicWebUrl prefers a public https origin over localhost and skips wildcards', () => {
  assert.equal(
    resolveDefaultPublicWebUrl(['http://localhost:5173', 'https://*.domain-umkm.com', 'https://domain-umkm.com']),
    'https://domain-umkm.com'
  );
  assert.equal(
    resolveDefaultPublicWebUrl(['https://localhost:5173', 'https://domain-umkm.com']),
    'https://domain-umkm.com'
  );
});

test('resolveDefaultPublicWebUrl falls back to the first concrete origin, then localhost:5173', () => {
  assert.equal(resolveDefaultPublicWebUrl(['http://localhost:5173', 'https://*.domain-umkm.com']), 'http://localhost:5173');
  assert.equal(resolveDefaultPublicWebUrl(['https://*.domain-umkm.com']), 'http://localhost:5173');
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
