import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyClientTerms, calculateBooking, findClientRate } from '../src/lib/calc.js';
import { validateAccountBooking } from '../src/modules/bookings/bookings.validation.js';
import { validateCharges, validateRate } from '../src/modules/rates/rates.service.js';

const rates = [
  { state: '', city: '', rate: 25 },
  { state: 'Gujarat', city: '', rate: 18 },
  { state: 'Gujarat', city: 'Ahmedabad', rate: 15 },
  { state: 'Maharashtra', city: 'Pune', rate: 9.5 },
];

test('client rate: city first, then whole state, then all other destinations', () => {
  const rate = (s, c, list = rates) => findClientRate(list, s, c)?.rate ?? null;
  assert.equal(rate('Gujarat', 'Ahmedabad'), 15);
  assert.equal(rate('Gujarat', ' ahmedabad '), 15); // typed by hand
  assert.equal(rate('Gujarat', 'Surat'), 18);
  assert.equal(rate('Maharashtra', 'Pune'), 9.5);
  assert.equal(rate('Maharashtra', 'Nashik'), 25);
  assert.equal(rate('Kerala', 'Pune'), 25); // same city name, another state
  assert.equal(rate('Maharashtra', 'Nashik', rates.slice(1)), null);
  assert.equal(rate('Gujarat', 'Surat', []), null);
  assert.equal(calculateBooking({ actualWeight: 10, destState: 'Gujarat' }, { freightRate: rate('Gujarat', 'Surat') }).freightCharge, 180);
});

test('client rate: wrong input is refused', () => {
  assert.deepEqual(validateRate({ state: 'Gujarat', city: ' Rann  of Kutch ', rate: '12.345' }), { fields: {}, data: { state: 'Gujarat', city: 'Rann of Kutch', rate: 12.35 } });
  assert.deepEqual(validateRate({ rate: 20 }).fields, {});
  assert.ok(validateRate({ state: 'Gujrat', rate: 5 }).fields.destination);
  assert.ok(validateRate({ city: 'Pune', rate: 5 }).fields.destination);
  for (const rate of ['', null, undefined, 0, -1, 'abc', 100001, [], '0.001']) assert.ok(validateRate({ state: 'Gujarat', rate }).fields.rate, String(rate));
});

test('fixed charges: the same for every destination, over the general ones', () => {
  const settings = { freightRate: 10, fuelPercent: 10 };
  const book = (charges, o = {}) => {
    const t = applyClientTerms({ actualWeight: 10, destState: 'Gujarat', destCity: 'Surat', docketCharge: 5, customFuel: 1, customRate: 1, ...o }, settings, { rates, charges });
    const c = calculateBooking(t.input, t.settings);
    return [c.freightCharge, c.fuelCharge, c.docketCharge];
  };
  const none = { fuelPercent: null, fuelAmount: null, docketCharge: null };
  assert.deepEqual(book(none), [180, 18, 5]);
  assert.deepEqual(book({ ...none, fuelPercent: 12.5, docketCharge: 50 }), [180, 22.5, 50]);
  assert.deepEqual(book({ ...none, fuelAmount: 40, docketCharge: 50 }, { destState: 'Kerala', destCity: 'Kochi' }), [250, 40, 50]);
  assert.deepEqual(book({ fuelPercent: 0, fuelAmount: null, docketCharge: 0 }), [180, 0, 0]); // 0 = no charge
});

test('fixed charges: empty = not fixed, wrong numbers refused', () => {
  assert.deepEqual(validateCharges({ fuel: '', docketCharge: ' ' }), { fields: {}, data: { fuelPercent: null, fuelAmount: null, docketCharge: null } });
  assert.deepEqual(validateCharges({ fuel: '0', docketCharge: 45.555 }).data, { fuelPercent: 0, fuelAmount: null, docketCharge: 45.56 });
  assert.deepEqual(validateCharges({ fuel: 250, fuelType: 'AMOUNT' }).data, { fuelPercent: null, fuelAmount: 250, docketCharge: null });
  assert.ok(validateCharges({ fuel: 250 }).fields.fuel); // 250 %
  assert.ok(validateCharges({ docketCharge: -1 }).fields.docketCharge);
  assert.ok(validateCharges({ docketCharge: 'abc' }).fields.docketCharge);
});

test('account booking: a typed rate counts only while the client has none for the destination', () => {
  const rate = (o, list) => {
    const t = applyClientTerms({ actualWeight: 1, customRate: 7, ...o }, { freightRate: 20, fuelPercent: 10 }, { rates: list });
    return calculateBooking(t.input, t.settings).ratePerKg;
  };
  assert.equal(rate({ destState: 'Maharashtra', destCity: 'Pune' }, rates), 9.5);
  assert.equal(rate({ destState: 'Kerala', destCity: 'Kochi' }, []), 7);
  assert.equal(rate({ destState: 'Kerala', destCity: 'Kochi', customRate: null }, []), 20);
  const check = (customRate) => validateAccountBooking({ partyId: 1, customRate }).errors.customRate;
  assert.equal(check(12), undefined);
  assert.equal(check(''), undefined);
  for (const bad of [0, -1, 'abc', 0.001, 100001]) assert.ok(check(bad), String(bad));
});
