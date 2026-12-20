import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildLedger, entryLines, openBills, validateEntry } from '../src/modules/ledger/ledger.service.js';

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
  assert.deepEqual(bad({ kind: 'TDS', mode: '' }), ['note']); // TDS needs a reason
  assert.deepEqual(bad({ kind: 'TDS', note: '   ' }), ['note']);
  assert.deepEqual(bad({ kind: 'TDS', mode: '', note: '194C' }), []);
});

test('payment with TDS: two lines, the reason is a must', () => {
  const pay = { kind: 'PAYMENT', entryDate: '2026-12-20', amount: '98', mode: 'UPI', billNumber: 'B1' };
  assert.equal(entryLines(pay, '2026-12-20').lines.length, 1);
  assert.deepEqual(Object.keys(entryLines({ ...pay, tdsAmount: '2' }, '2026-12-20').fields), ['tdsReason']);
  assert.deepEqual(Object.keys(entryLines({ ...pay, tdsAmount: '0', tdsReason: 'x' }, '2026-12-20').fields), ['tdsAmount']);
  const { fields, lines } = entryLines({ ...pay, tdsAmount: '2', tdsReason: '194C 2%' }, '2026-12-20');
  assert.deepEqual(fields, {});
  assert.deepEqual(lines.map((l) => [l.kind, l.amount, l.billNumber, l.note]), [['PAYMENT', 98, 'B1', null], ['TDS', 2, 'B1', '194C 2%']]);
});

test('bills to choose from: what is left on each month', () => {
  const days = bookings.map((b) => ({ bookingDate: b.bookingDate, _sum: { grandTotal: b.grandTotal } }));
  const pay = (billNumber, amount, kind = 'PAYMENT') => ({ billNumber, kind, _sum: { amount } });
  const bills = openBills(4, days, [pay('ACB-004-261101-261130', '100'), pay('ACB-004-261101-261115', '0.30', 'TDS'), pay('ACB-005-261101-261130', '9'), pay('own no. 7', '9'), pay('ACB-004-261101-261220', '9')], '2026-12-20');
  assert.deepEqual(bills, [
    { month: '2026-12', number: 'ACB-004-261201-261220', amount: 50, left: 50 },
    { month: '2026-11', number: 'ACB-004-261101-261130', amount: 300.3, left: 200 },
  ]);
});
