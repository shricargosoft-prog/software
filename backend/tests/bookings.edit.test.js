import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readChange, readDestination, recalculate } from '../src/modules/bookings/bookings.edit.js';

const booking = {
  bookingType: 'CASH', docketNumber: 'D1', bookingDate: new Date('2026-12-01T00:00:00Z'), senderName: 'S', receiverName: 'R',
  destCity: 'Pune', destState: 'Maharashtra', totalBoxes: 2, actualWeight: '10', dimensions: [],
  ratePerKg: '20', fuelPercent: '10', fuelCharge: '20', docketCharge: '50', handlingCharge: '0', odaCharge: '0',
  volDivisor: 27000, volMultiplier: '6', weightRoundStep: '0.5', gstRate: '18', branch: { state: 'Maharashtra' }, party: null,
};

test('destination is read as City, State', () => {
  assert.deepEqual(readDestination(' surat ,  gujarat '), { destCity: 'surat', destState: 'Gujarat' });
  assert.deepEqual(readDestination('New Delhi, Delhi'), { destCity: 'New Delhi', destState: 'Delhi' });
  assert.throws(() => readDestination('Surat'), /City, State/);
  assert.throws(() => readDestination('Surat, Gujrat'), /not a state/);
});

test('changes are checked', () => {
  assert.deepEqual(readChange(booking, 'totalBoxes', '5').data, { totalBoxes: 5 });
  assert.throws(() => readChange(booking, 'totalBoxes', '0'), /whole number/);
  assert.throws(() => readChange(booking, 'docketNumber', ' '), /cannot be empty/);
  assert.throws(() => readChange(booking, 'bookingDate', '2026-02-30'), /valid date/);
  assert.throws(() => readChange({ ...booking, bookingType: 'ACCOUNT' }, 'senderName', 'X'), /cannot be changed/);
  assert.throws(() => readChange(booking, 'totalCharge', '5'), /cannot be changed/);
});

test('money again with the booking own terms', () => {
  // 12.2 kg -> 12.5 kg x 20 = 250, fuel 10% = 25, docket 50 -> 325, same state -> CGST + SGST 9% each
  const m = recalculate(booking, { actualWeight: 12.2 });
  assert.deepEqual([m.chargeableWeight, m.freightCharge, m.fuelCharge, m.totalCharge, m.gstType, m.gstAmount, m.grandTotal], [12.5, 250, 25, 325, 'CGST_SGST', 58.5, 383.5]);
  // to another state: IGST; a typed fuel amount (fuel % 0) stays the same
  const away = recalculate({ ...booking, fuelPercent: '0', fuelCharge: '30' }, { destCity: 'Surat', destState: 'Gujarat' });
  assert.deepEqual([away.freightCharge, away.fuelCharge, away.totalCharge, away.gstType, away.igstAmount], [200, 30, 280, 'IGST', 50.4]);
  // account booking to a place with a client rate takes that rate
  const acc = recalculate({ ...booking, bookingType: 'ACCOUNT' }, { destCity: 'Surat', destState: 'Gujarat' }, [{ state: 'Gujarat', city: 'Surat', rate: 30 }]);
  assert.equal(acc.freightCharge, 300);
  assert.equal(acc.ratePerKg, 30);
});
