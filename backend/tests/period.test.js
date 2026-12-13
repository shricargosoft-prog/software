import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMonth, scopeBranchId, shiftMonth, todayIST } from '../src/lib/period.js';

test('today is taken in India time, not UTC', () => {
  // 20:00 UTC on 31 Dec = 01:30 on 1 Jan in India
  assert.equal(todayIST(new Date('2026-12-31T20:00:00Z')), '2027-01-01');
});

test('month range is the 1st up to (not including) the next 1st', () => {
  const m = parseMonth('2024-02');
  assert.equal(m.month, '2024-02');
  assert.equal(m.from.toISOString(), '2024-02-01T00:00:00.000Z');
  assert.equal(m.to.toISOString(), '2024-03-01T00:00:00.000Z');
  assert.equal(m.days, 29);
});

test('bad month falls back to the current month', () => {
  assert.equal(parseMonth('2026-13', new Date('2026-05-10T06:00:00Z')).month, '2026-05');
  assert.equal(parseMonth(undefined, new Date('2026-05-10T06:00:00Z')).month, '2026-05');
});

test('shiftMonth crosses years', () => {
  assert.equal(shiftMonth('2026-01', 1), '2025-12');
  assert.equal(shiftMonth('2026-12', 11), '2026-01');
  assert.equal(shiftMonth('2026-12', -1), '2027-01');
});

test('a branch login is always limited to its own branch', () => {
  assert.equal(scopeBranchId({ branchId: '9' }, { role: 'BRANCH', branch: { id: 2 } }), 2);
  assert.equal(scopeBranchId({}, { role: 'BRANCH', branch: null }), -1);
  assert.equal(scopeBranchId({ branchId: '9' }, { role: 'ADMIN' }), 9);
  assert.equal(scopeBranchId({ branchId: 'x' }, { role: 'ADMIN' }), null);
});
