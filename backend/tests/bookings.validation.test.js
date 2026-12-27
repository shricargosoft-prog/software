import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateCashBooking } from '../src/modules/bookings/bookings.validation.js';

test('several invoices: numbers joined, amounts added, empty rows dropped', () => {
  const base = { docketNumber: 'D1', bookingDate: '2026-12-01', destState: 'Gujarat', destCity: 'Surat', senderName: 'S', receiverName: 'R', totalBoxes: 1, actualWeight: 2 };
  const many = validateCashBooking({ ...base, invoices: [{ number: ' INV-1 ', amount: '1000.5' }, { number: '', amount: '' }, { number: 'INV-2', amount: 250 }, { number: 'INV-3', amount: '' }] });
  assert.deepEqual(many.data.invoices, [{ number: 'INV-1', amount: 1000.5 }, { number: 'INV-2', amount: 250 }, { number: 'INV-3', amount: null }]);
  assert.equal(many.data.invoiceNumber, 'INV-1, INV-2, INV-3');
  assert.equal(many.data.invoiceAmount, 1250.5);
  const one = validateCashBooking({ ...base, invoiceNumber: 'X', invoiceAmount: '99' }); // Excel import sends one
  assert.deepEqual(one.data.invoices, [{ number: 'X', amount: 99 }]);
  const none = validateCashBooking({ ...base, invoices: [{ number: '', amount: '' }] });
  assert.deepEqual([none.data.invoices, none.data.invoiceNumber, none.data.invoiceAmount], [[], null, null]);
  assert.match(validateCashBooking({ ...base, invoices: [{ number: 'A', amount: 1 }, { number: 'B', amount: -5 }] }).errors.invoiceAmount, /Invoice 2/);
  assert.match(validateCashBooking({ ...base, invoices: Array.from({ length: 21 }, () => ({ number: 'A' })) }).errors.invoiceAmount, /At most 20/);
});
