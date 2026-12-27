import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkRow, cleanFormat, colIndex, parseRows, stateName, toDate } from '../src/modules/imports/imports.service.js';

test('dates as Excel gives them: date cell, day count, day-first text', () => {
  assert.equal(toDate(new Date(Date.UTC(2026, 11, 5))), '2026-12-05');
  assert.equal(toDate(46361), '2026-12-05');
  assert.equal(toDate('05/12/2026'), '2026-12-05');
  assert.equal(toDate('5-12-26'), '2026-12-05');
  assert.equal(toDate('2026-12-05'), '2026-12-05');
  assert.equal(toDate('31/02/2026'), null);
  assert.equal(toDate('tomorrow'), null);
});

test('state names, also short and old ones', () => {
  assert.equal(stateName('gujarat'), 'Gujarat');
  assert.equal(stateName('GUJRAT'), 'Gujarat');
  assert.equal(stateName('New Delhi'), 'Delhi');
  assert.equal(stateName('Orissa'), 'Odisha');
  assert.equal(stateName('Tamil  Nadu'), 'Tamil Nadu');
  assert.equal(stateName('Atlantis'), null);
});

test('header row found under a title, other column names accepted, empty rows left out', () => {
  const sheet = [
    ['Dispatch list December'],
    ['Sr', 'AWB No.', 'Date', 'Consignee', 'State', 'City', 'Pcs', 'Weight', 'Remarks'],
    [1, 'D-1', new Date(Date.UTC(2026, 11, 5)), 'Om Traders', 'Gujarat', 'Rajkot', 2, 12.5, 'fragile'],
    [null, null, null, null, null, null, null, null, null],
    [2, 'D-2', '06/12/2026', 'Lakshmi', 'Gujrat', 'Surat', 1, 3, null],
  ];
  const { rows, found, unknown } = parseRows(sheet);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((r) => r.row), [3, 5]);
  assert.equal(rows[0].values.docketNumber, 'D-1');
  assert.equal(rows[0].values.bookingDate, '2026-12-05');
  assert.equal(rows[0].values.receiverName, 'Om Traders');
  assert.equal(rows[0].values.actualWeight, '12.5');
  assert.deepEqual(found.sort(), ['actualWeight', 'bookingDate', 'destCity', 'destState', 'docketNumber', 'receiverName', 'totalBoxes']);
  assert.deepEqual(unknown, ['Sr', 'Remarks']);
  assert.throws(() => parseRows([['Name', 'Phone']]), /No "Docket No" column/);
});

const client = { id: 7, name: 'Shree Ganesh Textiles', isActive: true, fuelPercent: null, fuelAmount: null, docketCharge: null };
const ctx = (rate) => ({
  settings: { freightRate: null, fuelPercent: 10, gstRate: 18, volumetricDivisor: 27000, volumetricMultiplier: 6, weightRoundStep: 0.5 },
  parties: [client], byName: new Map([['shreeganeshtextiles', client]]), ratesOf: async () => (rate ? [{ state: '', city: '', rate }] : []),
});
const full = { docketNumber: 'D-1', bookingDate: '2026-12-05', client: 'shree ganesh textiles', destState: 'Gujarat', destCity: 'Rajkot', receiverName: 'Om Traders', totalBoxes: '2', actualWeight: '12' };

test('a complete row is ready; the sender is the client when empty', async () => {
  const c = await checkRow(full, ctx(20));
  assert.deepEqual([c.missing, c.problems], [[], []]);
  assert.equal(c.client.id, 7);
  assert.equal(c.data.senderName, 'Shree Ganesh Textiles');
});

test('missing details are listed, wrong ones explained', async () => {
  const c = await checkRow({ ...full, receiverName: '', actualWeight: '', destState: 'Atlantis', totalBoxes: '1.5' }, ctx(20));
  assert.deepEqual(c.missing, ['receiverName', 'actualWeight']);
  assert.deepEqual(c.problems.map((p) => p.key), ['destState', 'totalBoxes']);
  const none = await checkRow({ ...full, client: '' }, ctx(20));
  assert.deepEqual(none.missing, ['client']);
  const chosen = await checkRow({ ...full, client: '' }, ctx(20), client);
  assert.deepEqual(chosen.missing, []);
  assert.match((await checkRow({ ...full, client: 'Nobody' }, ctx(20))).problems[0].text, /No client named "Nobody"/);
});

test('no rate anywhere = the rate is missing; a rate in the file fills it; a client rate wins', async () => {
  assert.deepEqual((await checkRow(full, ctx(null))).missing, ['customRate']);
  assert.deepEqual((await checkRow({ ...full, customRate: '18' }, ctx(null))).missing, []);
  assert.equal((await checkRow({ ...full, customRate: '18' }, ctx(25))).data.customRate, null);
});

test('column format: field -> letter, data from the start row', () => {
  assert.deepEqual([colIndex('A'), colIndex('Z'), colIndex('AA'), colIndex('a1')], [0, 25, 26, -1]);
  assert.deepEqual(cleanFormat({ columns: { bookingDate: 'a', docketNumber: 'C', receiverName: 'C', nonsense: 'D' }, startRow: '3' }), { columns: { bookingDate: 'A', docketNumber: 'C' }, startRow: 3 });
  const sheet = [['My heading'], ['x', 'y', 'z'], ['05/12/2026', 'skip me', 'D-9', 'Om Traders']];
  const { rows, found } = parseRows(sheet, { columns: { bookingDate: 'A', docketNumber: 'C', receiverName: 'D' }, startRow: 3 });
  assert.deepEqual(rows, [{ row: 3, values: { ...Object.fromEntries(Object.keys(rows[0].values).map((k) => [k, ''])), bookingDate: '2026-12-05', docketNumber: 'D-9', receiverName: 'Om Traders' } }]);
  assert.deepEqual(found.sort(), ['bookingDate', 'docketNumber', 'receiverName']);
});

test('the amount of the file must agree with ours (before or with GST), else the row waits', async () => {
  // 12 kg x Rs 20 = 240 freight + 10% fuel 24 = 264 before GST, 311.52 with 18% GST
  const ok = await checkRow({ ...full, amount: '264' }, ctx(20));
  assert.deepEqual(ok.problems, []);
  assert.deepEqual((await checkRow({ ...full, amount: '311.52' }, ctx(20))).problems, []);
  const wrong = await checkRow({ ...full, amount: '500', fuelCharge: '30' }, ctx(20));
  assert.deepEqual(wrong.problems.map((p) => p.key), ['fuelCharge', 'amount']);
  assert.match(wrong.problems[1].text, /Excel ₹ 500.00, our amount ₹ 264.00 before GST \(₹ 311.52 with GST\)/);
  assert.equal((await checkRow({ ...full, amount: 'abc' }, ctx(20))).problems[0].text, '"abc" is not an amount');
});
