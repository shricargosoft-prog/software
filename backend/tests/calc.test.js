import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateBooking } from '../src/lib/calc.js';
import { validateAccountBooking, validateCashBooking } from '../src/modules/bookings/bookings.validation.js';

const settings = {
  volumetricDivisor: 27000,
  volumetricMultiplier: 6,
  gstRate: 18,
  branchState: 'Gujarat',
  weightRoundStep: 0.5,
  fuelPercent: 10,
  freightRate: 20,
};

test('cupboard: volumetric weight is higher, so it is charged', () => {
  // 120 x 60 x 180 cm -> 1,296,000 / 27000 * 6 = 288 kg
  const r = calculateBooking(
    { actualWeight: 30, dimensions: [{ length: 120, width: 60, height: 180, quantity: 1 }] },
    settings,
  );
  assert.equal(r.volumetricWeight, 288);
  assert.equal(r.chargeableWeight, 288);
  assert.equal(r.chargedBy, 'VOLUMETRIC');
});

test('heavy small box: actual weight is charged; quantity multiplies', () => {
  // 30x30x30 = 27000 / 27000 * 6 = 6 kg per box, x3 = 18 kg
  const r = calculateBooking(
    { actualWeight: 50, dimensions: [{ length: 30, width: 30, height: 30, quantity: 3 }, { length: '', width: '', height: '' }] },
    settings,
  );
  assert.equal(r.volumetricWeight, 18);
  assert.equal(r.chargeableWeight, 50);
  assert.equal(r.chargedBy, 'ACTUAL');
  assert.equal(r.dimensions.length, 1);
});

test('same state as branch -> CGST 9% + SGST 9%', () => {
  // ₹20/kg × 25 kg = 500 freight, fuel 10% = 50, docket 50
  const r = calculateBooking({ destState: 'gujarat', actualWeight: 25, docketCharge: 50 }, settings);
  assert.equal(r.freightCharge, 500);
  assert.equal(r.fuelCharge, 50);
  assert.equal(r.totalCharge, 600);
  assert.equal(r.gstType, 'CGST_SGST');
  assert.equal(r.cgstAmount, 54);
  assert.equal(r.sgstAmount, 54);
  assert.equal(r.igstAmount, 0);
  assert.equal(r.grandTotal, 708);
});

test('other state -> IGST 18%', () => {
  // ₹20/kg × 25 kg = 500, fuel 50
  const r = calculateBooking({ destState: 'Maharashtra', actualWeight: 25 }, settings);
  assert.equal(r.gstType, 'IGST');
  assert.equal(r.totalCharge, 550);
  assert.equal(r.igstAmount, 99);
  assert.equal(r.grandTotal, 649);
});

test('settings are used (custom divisor, GST rate, fuel %)', () => {
  const r = calculateBooking(
    { destState: 'Delhi', dimensions: [{ length: 50, width: 50, height: 50, quantity: 1 }] },
    { volumetricDivisor: 5000, volumetricMultiplier: 1, gstRate: 5, branchState: 'Gujarat', fuelPercent: 0, freightRate: 4 },
  );
  assert.equal(r.volumetricWeight, 25);
  assert.equal(r.freightCharge, 100);
  assert.equal(r.fuelCharge, 0);
  assert.equal(r.igstAmount, 5);
});

test('freight = higher of actual charge and volumetric charge (cupboard)', () => {
  // ₹25/kg: actual 30 kg = 750, volumetric 288 kg = 7200 -> freight 7200
  const r = calculateBooking(
    { destState: 'Maharashtra', actualWeight: 30, docketCharge: 50, dimensions: [{ length: 120, width: 60, height: 180, quantity: 1 }] },
    { ...settings, freightRate: 25 },
  );
  assert.equal(r.ratePerKg, 25);
  assert.equal(r.actualCharge, 750);
  assert.equal(r.volumetricCharge, 7200);
  assert.equal(r.freightCharge, 7200);
  assert.equal(r.fuelCharge, 720);
  assert.equal(r.totalCharge, 7970);
  assert.equal(r.igstAmount, 1434.6);
  assert.equal(r.grandTotal, 9404.6);
});

test('cash booking: typed rate and fuel replace the automatic ones', () => {
  const r = calculateBooking({ destState: 'Gujarat', actualWeight: 10, customRate: '25.5', customFuel: '40' }, settings);
  assert.deepEqual([r.ratePerKg, r.freightCharge, r.fuelCharge, r.fuelPercent, r.totalCharge], [25.5, 255, 40, 0, 295]);
  const auto = calculateBooking({ destState: 'Gujarat', actualWeight: 10, customRate: '', customFuel: null }, settings);
  assert.deepEqual([auto.freightCharge, auto.fuelCharge], [200, 20]);
  assert.equal(calculateBooking({ actualWeight: 10, customFuel: 0 }, settings).fuelCharge, 0, 'no fuel charge is allowed');
  assert.equal(calculateBooking({ actualWeight: 10, customRate: 30 }, { ...settings, freightRate: null }).freightCharge, 300);
});

test('account booking keeps the automatic fuel, wrong typed values are refused', () => {
  const { data } = validateAccountBooking({ customRate: 1, customFuel: 1 });
  assert.deepEqual([data.customRate, data.customFuel], [1, null]); // the rate: see rates.test.js
  const { errors } = validateCashBooking({ customRate: -5, customFuel: 'abc' });
  assert.ok(errors.customRate && errors.customFuel);
});

test('a typed freight amount is ignored (rate × weight only)', () => {
  const r = calculateBooking({ destState: 'Gujarat', actualWeight: 10, freightCharge: 99999, fuelCharge: 5 }, settings);
  assert.equal(r.freightCharge, 200);
  assert.equal(r.fuelCharge, 20);
});

test('freight uses the rounded weight (12.37 kg -> 12.5 kg × ₹20 = ₹250)', () => {
  const r = calculateBooking({ destState: 'Gujarat', actualWeight: 12.37 }, settings);
  assert.equal(r.freightCharge, 250);
  assert.equal(r.fuelCharge, 25);
});

test('same rate for every destination state', () => {
  for (const destState of ['Gujarat', 'Kerala', 'Delhi', 'Assam']) {
    assert.equal(calculateBooking({ destState, actualWeight: 10 }, settings).freightCharge, 200);
  }
});

test('rate not set -> ratePerKg is null and freight 0; rate 0 is allowed', () => {
  const r = calculateBooking({ destState: 'Kerala', actualWeight: 10 }, { ...settings, freightRate: null });
  assert.equal(r.ratePerKg, null);
  assert.equal(r.freightCharge, 0);
  const zero = calculateBooking({ destState: 'Kerala', actualWeight: 10 }, { ...settings, freightRate: 0 });
  assert.equal(zero.ratePerKg, 0, 'a rate of 0 is allowed and is not "missing"');
});

test('GST type fixed for a client wins over the destination state', () => {
  const same = calculateBooking({ destState: 'Gujarat', actualWeight: 10 }, { ...settings, gstType: 'IGST' });
  assert.deepEqual([same.gstType, same.cgstAmount, same.sgstAmount, same.igstAmount], ['IGST', 0, 0, same.gstAmount]);
  const other = calculateBooking({ destState: 'Kerala', actualWeight: 10 }, { ...settings, gstType: 'CGST_SGST' });
  assert.deepEqual([other.gstType, other.igstAmount, other.cgstAmount], ['CGST_SGST', 0, other.sgstAmount]);
  assert.equal(calculateBooking({ destState: 'Kerala', actualWeight: 10 }, { ...settings, gstType: null }).gstType, 'IGST');
});

test('calc files are identical in backend and frontend', () => {
  const backend = readFileSync(new URL('../src/lib/calc.js', import.meta.url), 'utf8');
  const frontend = readFileSync(new URL('../../frontend/lib/calc.js', import.meta.url), 'utf8');
  assert.equal(frontend, backend, 'frontend/lib/calc.js must be a copy of backend/src/lib/calc.js');
});

test('chargeable weight is rounded UP to the next 0.5 kg', () => {
  const cases = [[12.37, 12.5], [12.5, 12.5], [12.51, 13], [0.1, 0.5], [30, 30], [7.01, 7.5]];
  for (const [actual, expected] of cases) {
    const r = calculateBooking({ actualWeight: actual }, settings);
    assert.equal(r.chargeableWeight, expected, `${actual} kg should be charged as ${expected} kg`);
  }
});

test('rounding step is a setting: 1 kg step, and 0 = no rounding', () => {
  assert.equal(calculateBooking({ actualWeight: 12.1 }, { ...settings, weightRoundStep: 1 }).chargeableWeight, 13);
  assert.equal(calculateBooking({ actualWeight: 12.37 }, { ...settings, weightRoundStep: 0 }).chargeableWeight, 12.37);
});

test('volumetric weight is also rounded up', () => {
  // 50x40x30 = 60000 / 27000 * 6 = 13.33 kg -> 13.5
  const r = calculateBooking({ actualWeight: 5, dimensions: [{ length: 50, width: 40, height: 30, quantity: 1 }] }, settings);
  assert.equal(r.volumetricWeight, 13.33);
  assert.equal(r.chargeableWeight, 13.5);
});

test('account booking: handling and ODA are added before GST', () => {
  const r = calculateBooking(
    { actualWeight: 25, docketCharge: 50, handlingCharge: 100, odaCharge: 200, destState: 'Maharashtra' },
    { freightRate: 20, fuelPercent: 10, gstRate: 18, branchState: 'Gujarat', weightRoundStep: 0.5 },
  );
  assert.equal(r.freightCharge, 500);
  assert.equal(r.totalCharge, 900);
  assert.equal(r.igstAmount, 162);
  assert.equal(r.grandTotal, 1062);
});
