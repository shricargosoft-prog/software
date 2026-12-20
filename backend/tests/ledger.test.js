import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildLedger, validateEntry } from '../src/modules/ledger/ledger.service.js';

const d = (s) => new Date(`${s}T00:00:00Z`);
const bookings = [
  { id: 1, docketNumber: 'A1', bookingDate: d('2026-11-10'), destCity: 'Pune', grandTotal: '100.10' },
  { id: 2, docketNumber: 'A2', bookingDate: d('2026-11-30'), destCity: 'Surat', grandTotal: '200.20' },
  { id: 3, docketNumber: 'A3', bookingDate: d('2026-12-05'), destCity: 'Pune', grandTotal: '50' },
];
const entries = [
  { id: 7, entryDate: d('2026-11-30'), kind: 'PAYMENT', amount: '300', mode: 'UPI', reference: 'UTR1' },
  { id: 8, entryDate: d('2026-12-06'), kind: 'TDS', amount: '5.30' },
  { id: 9, entryDate: d('2026-12-07'), kind: 'CHARGE', amount: '10' },
];
const base = { partyId: 4, opening: 5000, bookings, entries, from: '2026-11-05', to: '2026-12-20' };

test('ledger: monthly bills, payments after the bill of the same day, running balance', () => {
  const l = buildLedger({ ...base, view: 'bills' });
  assert.deepEqual(l.rows.map((r) => [r.date, r.debit, r.credit, r.balance]), [
    ['2026-11-30', 300.3, 0, 350.3],
    ['2026-11-30', 0, 300, 50.3],
    ['2026-12-06', 0, 5.3, 45],
    ['2026-12-07', 10, 0, 55],
    ['2026-12-20', 50, 0, 105],
  ]);
  assert.deepEqual([l.opening, l.debit, l.credit, l.closing], [50, 360.3, 305.3, 105]);
  assert.equal(l.rows[0].number, 'ACB-004-261105-261130');
  assert.deepEqual(l.rows[4].bill, { from: '2026-12-01', to: '2026-12-20' });
});

test('ledger: docket-wise has the same totals; advance is below 0', () => {
  const l = buildLedger({ ...base, view: 'dockets' });
  assert.equal(l.rows.length, 6);
  assert.equal(l.closing, 105);
  assert.equal(buildLedger({ ...base, opening: 0, bookings: [], view: 'bills' }).closing, -295.3);
});

test('ledger entry checks', () => {
  const ok = { kind: 'PAYMENT', entryDate: '2026-12-20', amount: '12.345', mode: 'UPI', reference: ' x ' };
  const r = validateEntry(ok, '2026-12-20');
  assert.deepEqual(r.fields, {});
  assert.deepEqual([r.data.amount, r.data.reference, r.data.note], [12.35, 'x', null]);
  const bad = (o) => Object.keys(validateEntry({ ...ok, ...o }, '2026-12-20').fields);
  assert.deepEqual(bad({ amount: '-5' }), ['amount']);
  assert.deepEqual(bad({ amount: '' }), ['amount']);
  assert.deepEqual(bad({ entryDate: '2026-12-21' }), ['entryDate']);
  assert.deepEqual(bad({ mode: '' }), ['mode']);
  assert.deepEqual(bad({ kind: 'toString' }), ['kind']);
  assert.deepEqual(bad({ kind: 'TDS', mode: '' }), []);
});
