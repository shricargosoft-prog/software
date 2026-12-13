import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLimiter, hashPassword, passwordProblem, sixDigitCode, verifyPassword } from '../src/lib/security.js';

test('password hash: right password passes, wrong fails', async () => {
  const hash = await hashPassword('secret-pass-1');
  assert.ok(hash.startsWith('scrypt$'));
  assert.equal(await verifyPassword('secret-pass-1', hash), true);
  assert.equal(await verifyPassword('secret-pass-2', hash), false);
  assert.equal(await verifyPassword('anything', 'not-a-hash'), false);
  assert.notEqual(await hashPassword('same'), await hashPassword('same'), 'salt makes hashes different');
});

test('password rules', () => {
  assert.ok(passwordProblem('short'));
  assert.ok(passwordProblem('12345678'), 'default password cannot be chosen again');
  assert.equal(passwordProblem('a-good-password'), null);
});

test('OTP is always 6 digits', () => {
  for (let i = 0; i < 200; i++) assert.match(sixDigitCode(), /^\d{6}$/);
});

test('rate limiter blocks after max hits', () => {
  const l = createLimiter({ max: 2, windowMs: 60_000 });
  assert.equal(l.hit('a'), true);
  assert.equal(l.hit('a'), true);
  assert.equal(l.hit('a'), false);
  assert.equal(l.hit('b'), true);
  l.reset('a');
  assert.equal(l.hit('a'), true);
});
