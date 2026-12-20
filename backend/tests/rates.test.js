import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateBooking, findClientRate } from '../src/lib/calc.js';
import { validateRate } from '../src/modules/rates/rates.service.js';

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
