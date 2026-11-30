import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
  parseCookies,
  extractTokenFromHeaders,
  getSessionSecret,
  resolveUserWorkspace,
} from './authCrypto.ts';

test('hashPassword and verifyPassword validate matching and non-matching passwords', () => {
  const hash = hashPassword('TaihoAdmin#2026');
  assert.ok(hash.includes(':'));
  assert.equal(verifyPassword('TaihoAdmin#2026', hash), true);
  assert.equal(verifyPassword('WrongPass123', hash), false);
  assert.equal(verifyPassword('', hash), false);
  assert.equal(verifyPassword('TaihoAdmin#2026', null), false);
  assert.equal(verifyPassword('TaihoAdmin#2026', 'malformed'), false);
});

test('hashPassword produces unique salted hashes for identical passwords', () => {
  const hashA = hashPassword('TaihoAdmin#2026');
  const hashB = hashPassword('TaihoAdmin#2026');
  assert.notEqual(hashA, hashB);
  assert.equal(verifyPassword('TaihoAdmin#2026', hashA), true);
  assert.equal(verifyPassword('TaihoAdmin#2026', hashB), true);
});

test('signSessionToken and verifySessionToken enforce signature, expiry, roles, and branch scopes', () => {
  const secret = getSessionSecret('unit-test-secret');
  const now = 1700000000;
  const token = signSessionToken(
    {
      id: 1,
      uid: 'admin-taiho',
      email: 'admin@taihotrader.com',
      name: 'Taiho Admin',
      role: 'admin',
      roles: ['admin'],
      allowedBranchIds: [],
    },
    secret,
    3600,
    now
  );

  const validPayload = verifySessionToken(token, secret, now + 100);
  assert.ok(validPayload);
  assert.equal(validPayload.email, 'admin@taihotrader.com');
  assert.deepEqual(validPayload.roles, ['admin']);
  assert.equal(validPayload.workspace, 'real');

  // Expired
  assert.equal(verifySessionToken(token, secret, now + 3600), null);

  // Tampered payload or wrong secret
  const tampered = `${token.slice(0, -4)}AAAA`;
  assert.equal(verifySessionToken(tampered, secret, now + 100), null);
  assert.equal(verifySessionToken(token, 'wrong-secret', now + 100), null);
});

test('demo workspace resolution works cleanly', () => {
  assert.equal(resolveUserWorkspace({ workspace: 'real' }), 'real');
  assert.equal(resolveUserWorkspace({ workspace: 'demo' }), 'demo');
});

test('parseCookies and extractTokenFromHeaders prefer Bearer over taiho_session cookie', () => {
  const cookies = parseCookies('foo=bar; taiho_session=cookie-tok-123; theme=dark');
  assert.equal(cookies.taiho_session, 'cookie-tok-123');
  assert.equal(cookies.theme, 'dark');

  assert.equal(
    extractTokenFromHeaders({
      authorization: 'Bearer bearer-tok-999',
      cookie: 'taiho_session=cookie-tok-123',
    }),
    'bearer-tok-999'
  );

  assert.equal(
    extractTokenFromHeaders({
      cookie: 'taiho_session=cookie-tok-123',
    }),
    'cookie-tok-123'
  );

  assert.equal(extractTokenFromHeaders({}), null);
});
