import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRegister, gstr1Excel } from '../src/modules/gstr1/gstr1.service.js';
import { SAC_CODE } from '../src/lib/company.js';
import { INDIA_STATES, STATE_CODES, stateOfGstin } from '../src/lib/india-states.js';
import { BILL_FROM } from '../../frontend/lib/company.js';

const dates = { from: '2026-12-01', to: '2026-12-31' };
let id = 0;
function booking(taxable, gstType, o = {}) {
  const gst = Math.round(taxable * 18) / 100;
  const half = gstType === 'IGST' ? 0 : gst / 2;
  id += 1;
  return {
    id, docketNumber: `D${id}`, bookingDate: new Date('2026-12-05T00:00:00Z'), bookingType: o.party ? 'ACCOUNT' : 'CASH', senderName: 'Ramesh', originState: 'Maharashtra',
    destState: gstType === 'IGST' ? 'Gujarat' : 'Maharashtra', gstType, gstRate: '18', totalCharge: String(taxable), cgstAmount: half, sgstAmount: half, igstAmount: gstType === 'IGST' ? gst : 0, grandTotal: taxable + gst, party: null, ...o,
  };
}
const registered = { id: 7, name: 'Om Traders', gstNumber: '27ABCDE1234F1Z5' };
const plain = { id: 8, name: 'No GST Client', gstNumber: null };

test('every state has its GST code, and the SAC code is the one on the bills', () => {
  assert.deepEqual(Object.keys(STATE_CODES).sort(), [...INDIA_STATES].sort());
  assert.equal(new Set(Object.values(STATE_CODES)).size, INDIA_STATES.length);
  assert.equal(stateOfGstin('24ABCDE1234F1Z5'), 'Gujarat');
  assert.equal(stateOfGstin(null), null);
  assert.equal(SAC_CODE, BILL_FROM.sac);
});

test('B2B: one line per client bill, wrong GST type is marked', () => {
  const r = buildRegister([booking(100, 'CGST_SGST', { party: registered }), booking(50.5, 'CGST_SGST', { party: registered }), booking(200, 'IGST', { party: registered })], dates);
  assert.equal(r.b2b.rows.length, 2);
  const [ok, wrong] = r.b2b.rows;
  assert.deepEqual([ok.number, ok.date, ok.place, ok.dockets, ok.taxable, ok.check], ['ACB-007-261201-261231', '2026-12-31', '27-Maharashtra', 2, 150.5, false]);
  assert.equal(wrong.check, true); // IGST for a client in our own state
  assert.equal(r.b2cOthers.rows.length, 0);
});

test('B2C: cash and clients without GST number by state, large other-state documents one by one', () => {
  const r = buildRegister([booking(100, 'IGST'), booking(300, 'IGST', { party: plain }), booking(100, 'CGST_SGST'), booking(90000, 'IGST'), booking(90000, 'CGST_SGST')], dates);
  assert.deepEqual(r.b2cLarge.rows.map((d) => d.taxable), [90000]);
  assert.deepEqual(r.b2cOthers.rows.map((d) => [d.place, d.taxable, d.dockets]), [['24-Gujarat', 400, 2], ['27-Maharashtra', 90100, 2]]);
  assert.deepEqual(r.noGstClients, ['No GST Client']);
});

test('the parts add up to the total, and the Excel file is made (also when empty)', async () => {
  const r = buildRegister([booking(33.33, 'IGST'), booking(90000, 'IGST'), booking(0.07, 'CGST_SGST', { party: registered })], dates);
  for (const k of ['taxable', 'igst', 'cgst', 'sgst', 'total', 'dockets']) {
    const parts = Math.round((r.b2b.totals[k] + r.b2cLarge.totals[k] + r.b2cOthers.totals[k]) * 100) / 100;
    assert.equal(parts, r.totals[k], k);
    assert.equal(r.sac.totals[k], r.totals[k], k);
  }
  for (const reg of [r, buildRegister([], dates)]) assert.equal((await gstr1Excel(reg)).subarray(0, 2).toString(), 'PK');
});
