import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayTotals, readDay, toRow } from '../src/modules/daily-report/daily-report.service.js';

const base = {
  id: 1, docketNumber: 'D1', bookingDate: new Date('2026-12-20'), bookingType: 'CASH', toPay: false, createdAt: new Date('2026-12-20T05:00:00Z'),
  senderName: 'Ramesh', receiverName: 'Suresh', originState: 'Maharashtra', destCity: 'Surat', destState: 'Gujarat',
  invoiceNumber: null, invoiceAmount: null, invoices: [], totalBoxes: 2, actualWeight: 10.25, volumetricWeight: 4, chargeableWeight: 10.5,
  ratePerKg: 20, fuelPercent: 10, freightCharge: 210, fuelCharge: 21, docketCharge: 30, handlingCharge: 0, odaCharge: 0, totalCharge: 261.1,
  gstType: 'IGST', gstRate: 18, cgstAmount: 0, sgstAmount: 0, igstAmount: 47, gstAmount: 47, grandTotal: 308.1,
  currentStatus: 'BOOKED', branch: { name: 'Bhiwandi', city: 'Bhiwandi' }, party: null, createdBy: { name: 'Admin' },
  dimensions: [{ lengthCm: 40, widthCm: 30.5, heightCm: 20, quantity: 2 }], ewayBills: [{ ewayBillNumber: '123456789012' }],
};

test('readDay: empty = today, a later day or a bad date is refused', () => {
  assert.equal(readDay('', '2026-12-27').day, '2026-12-27');
  assert.equal(readDay('2026-12-01', '2026-12-27').day, '2026-12-01');
  assert.throws(() => readDay('2026-12-28', '2026-12-27'), /after today/);
  assert.throws(() => readDay('2026-02-30', '2026-12-27'), /valid date/);
});

test('toRow: client of an account booking, invoices, dimensions, time in IST', () => {
  const r = toRow({ ...base, bookingType: 'ACCOUNT', party: { name: 'ABC Traders' }, invoices: [{ number: 'A1', amount: 100 }, { number: 'A2', amount: '50.5' }] }, 3);
  assert.equal(r.serial, 3);
  assert.equal(r.client, 'ABC Traders');
  assert.equal(r.invoiceNumber, 'A1, A2');
  assert.equal(r.invoiceAmount, 150.5);
  assert.deepEqual(r.dims, ['40×30.5×20 ×2']);
  assert.deepEqual(r.eway, ['123456789012']);
  assert.equal(r.time.replace(/\s/g, ' ').toLowerCase(), '10:30 am');
  assert.equal(toRow({ ...base, invoiceNumber: 'OLD', invoiceAmount: 99 }, 1).invoiceNumber, 'OLD');
});

test('dayTotals: cancelled left out; cash, account and To Pay apart; no rounding drift', () => {
  const rows = [
    toRow(base, 1),
    toRow({ ...base, id: 2, toPay: true, grandTotal: 0.1, totalCharge: 0.1, gstAmount: 0 }, 2),
    toRow({ ...base, id: 3, bookingType: 'ACCOUNT', grandTotal: 0.2, totalCharge: 0.2, gstAmount: 0 }, 3),
    toRow({ ...base, id: 4, currentStatus: 'CANCELLED', grandTotal: 1000 }, 4),
  ];
  const t = dayTotals(rows);
  assert.equal(t.bookings, 3);
  assert.equal(t.cancelled, 1);
  assert.equal(t.boxes, 6);
  assert.equal(t.chargeable, 31.5);
  assert.equal(t.total, 308.4);
  assert.equal(t.taxable, 261.4);
  assert.deepEqual(t.cash, { bookings: 2, total: 308.2 });
  assert.deepEqual(t.account, { bookings: 1, total: 0.2 });
  assert.deepEqual(t.toPay, { bookings: 1, total: 0.1 });
});
