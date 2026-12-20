import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookingWhere } from '../src/modules/bookings/bookings.list.js';

const admin = { role: 'ADMIN' };

test('docket search looks at the docket number only', () => {
  const w = bookingWhere({ month: 'all', docket: ' AB12 ' }, admin);
  assert.deepEqual(w, { docketNumber: { contains: 'AB12', mode: 'insensitive' } });
});

test('a walk-in sender means cash bookings of exactly that name', () => {
  const w = bookingWhere({ month: 'all', sender: 'Ramesh', type: 'ACCOUNT' }, admin);
  assert.equal(w.bookingType, 'CASH');
  assert.deepEqual(w.senderName, { equals: 'Ramesh', mode: 'insensitive' });
});

test('a branch login stays in its own branch with any filter', () => {
  const w = bookingWhere({ month: 'all', partyId: '5', docket: 'x', sender: 'y', branchId: '9' }, { role: 'BRANCH', branch: { id: 2 } });
  assert.equal(w.branchId, 2);
});

test('from and to dates are both included', () => {
  const w = bookingWhere({ month: 'all', from: '2026-12-01', to: '2026-12-05' }, admin);
  assert.equal(w.bookingDate.gte.toISOString().slice(0, 10), '2026-12-01');
  assert.equal(w.bookingDate.lte.toISOString().slice(0, 10), '2026-12-05');
});
