import { test } from 'node:test';
import assert from 'node:assert/strict';
import { billLines, billNumber } from '../src/modules/acb/acb.service.js';
import { amountInWords } from '../../frontend/lib/words.js';

const row = (o = {}) => ({
  id: 1, docketNumber: 'D1', bookingDate: new Date('2026-12-05T00:00:00Z'), receiverName: 'R', destCity: 'Pune', destState: 'Maharashtra', invoiceNumber: null,
  totalBoxes: 2, chargeableWeight: '5.5', gstRate: '18', freightCharge: '100.10', fuelCharge: '10.01', docketCharge: '0', handlingCharge: '0', odaCharge: '0',
  totalCharge: '110.11', cgstAmount: '9.91', sgstAmount: '9.91', igstAmount: '0', gstAmount: '19.82', grandTotal: '129.93', ...o,
});

test('bill totals are exact and split CGST / SGST / IGST', () => {
  const r = billLines([row(), row({ id: 2, cgstAmount: '0', sgstAmount: '0', igstAmount: '19.82' }), row({ id: 3 })]);
  assert.equal(r.totals.dockets, 3);
  assert.equal(r.totals.boxes, 6);
  assert.equal(r.totals.weight, 16.5);
  assert.equal(r.totals.taxable, 330.33);
  assert.equal(r.totals.cgst, 19.82);
  assert.equal(r.totals.igst, 19.82);
  assert.equal(r.totals.total, 389.79);
  assert.equal(r.gstRate, 18);
  assert.deepEqual(r.items.map((i) => i.sr), [1, 2, 3]);
  assert.equal(r.items[0].date, '2026-12-05');
  assert.equal(billLines([row(), row({ gstRate: '12' })]).gstRate, null);
});

test('same client and dates give the same bill number', () => {
  assert.equal(billNumber(7, '2026-12-01', '2026-12-31'), 'ACB-007-261201-261231');
});

test('amount in words, Indian style', () => {
  assert.equal(amountInWords(0), 'Rupees Zero Only');
  assert.equal(amountInWords(129.93), 'Rupees One Hundred Twenty Nine and Ninety Three Paise Only');
  assert.equal(amountInWords(1234567), 'Rupees Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven Only');
  assert.equal(amountInWords(20000000.5), 'Rupees Two Crore and Fifty Paise Only');
});

test('credit notes come off the bill after GST', async () => {
  const { withCredits } = await import('../src/modules/acb/acb.service.js');
  const bill = { items: [], totals: { total: 1000.1 }, gstRate: 18 };
  const notes = [{ id: 1, number: 'CN-0001', date: '2026-12-05', reasonText: 'Parcel lost', docket: { number: 'D1' }, amount: 254.28, gst: 45.77, total: 300.05 }, { id: 2, number: 'CN-0002', date: '2026-12-06', reasonText: 'Other', docket: null, amount: 0.05, gst: 0, total: 0.05 }];
  const b = withCredits(bill, notes);
  assert.deepEqual([b.totals.total, b.totals.credit, b.totals.net], [1000.1, 300.1, 700]);
  assert.deepEqual(b.credits.map((c) => [c.number, c.docket]), [['CN-0001', 'D1'], ['CN-0002', '']]);
  assert.deepEqual(withCredits(bill, []).totals.net, 1000.1);
});

test('bill date: chosen on the page, empty = today, not before To, not after today', async () => {
  const { readBillDate } = await import('../src/modules/acb/acb.service.js');
  assert.equal(readBillDate('', '2026-12-15', '2026-12-27'), '2026-12-27');
  assert.equal(readBillDate('2026-12-20', '2026-12-15', '2026-12-27'), '2026-12-20');
  assert.equal(readBillDate('2026-12-15', '2026-12-15', '2026-12-27'), '2026-12-15');
  assert.throws(() => readBillDate('2026-12-14', '2026-12-15', '2026-12-27'), /before the To date/);
  assert.throws(() => readBillDate('2026-12-28', '2026-12-15', '2026-12-27'), /after today/);
  assert.throws(() => readBillDate('2026-02-30', '2026-01-15', '2026-12-27'), /valid bill date/);
});
