import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STATUS_LABELS, misExcel, misFileName, periodText, toRow } from '../src/modules/mis/mis.service.js';
import { readEmails } from '../src/modules/mis/mis.routes.js';
import { STATUS_LABELS as WEB_LABELS } from '../../frontend/lib/tracking.js';

const settings = { eddSameStateDays: 3, eddOtherStateDays: 7 };
const booking = {
  id: 1, docketNumber: 'D1', bookingDate: new Date('2026-12-30T00:00:00Z'), senderName: 'Ramesh', receiverName: 'R', originState: 'Gujarat',
  destCity: 'Surat', destState: 'Gujarat', invoiceNumber: null, totalBoxes: 2, actualWeight: '4.5', expectedDeliveryDate: null,
  currentStatus: 'BOOKED', branch: { city: 'Ahmedabad' }, party: null, trackingEvents: [],
};

test('status words are the same on the website and in the report', () => assert.deepEqual(STATUS_LABELS, WEB_LABELS));

test('EDD: booking date + days of same / other state, always from the settings of now', () => {
  assert.equal(toRow(booking, 1, settings).edd, '2027-01-02');
  assert.equal(toRow({ ...booking, destState: 'Delhi' }, 1, settings).edd, '2027-01-06');
  assert.equal(toRow({ ...booking, expectedDeliveryDate: new Date('2027-02-01T00:00:00Z') }, 1, { eddSameStateDays: 5, eddOtherStateDays: 7 }).edd, '2027-01-04'); // an old saved date does not count
});

test('ADD is the delivery date in India, only once delivered', () => {
  const trackingEvents = [{ createdAt: new Date('2027-01-01T20:00:00Z') }]; // 1:30 am on 2 Jan in India
  assert.equal(toRow({ ...booking, trackingEvents }, 1, settings).add, null);
  assert.equal(toRow({ ...booking, currentStatus: 'DELIVERED', trackingEvents }, 1, settings).add, '2027-01-02');
});

test('emails are cleaned, repeats removed, wrong ones found', () => {
  assert.deepEqual(readEmails([' A@x.com ', 'a@x.com', 'b@y.in']).emails, ['a@x.com', 'b@y.in']);
  assert.equal(readEmails(['a@x.com', 'wrong']).bad, 'wrong');
});

test('Excel file and names', async () => {
  const file = await misExcel([toRow(booking, 1, settings)]);
  assert.equal(file.subarray(0, 2).toString(), 'PK');
  assert.match(misFileName('Demo & Sons'), /^MIS-Report-Demo-Sons-\d{4}-\d\d-\d\d\.xlsx$/);
  assert.equal(periodText({ from: '2026-12-01', to: '2026-12-05' }), '01 Dec 2026 to 05 Dec 2026');
  assert.equal(periodText({}), 'all dates');
});

test('MIS edits change only what the client sees, the real values stay', async () => {
  const { cleanEdit } = await import('../src/modules/mis/mis.service.js');
  const settings = { eddSameStateDays: 2, eddOtherStateDays: 6 };
  const base = {
    id: 9, docketNumber: 'D1', bookingDate: new Date('2027-01-01T00:00:00Z'), bookingType: 'ACCOUNT', senderName: 'S',
    receiverName: 'R', originState: 'Gujarat', destCity: 'Surat', destState: 'Gujarat', invoiceNumber: 'INV', totalBoxes: 3,
    actualWeight: 12.5, currentStatus: 'OUTWARD', branch: { city: 'Ahmedabad' }, party: { id: 4, name: 'P' }, pod: null, trackingEvents: [],
  };
  const plain = toRow(base, 1, settings);
  assert.equal(plain.statusText, 'In Transit');
  assert.equal(plain.edited, null);
  const values = cleanEdit({ receiver: '  New Receiver ', boxes: '5', add: '2027-01-03', status: 'Delivered', invoiceNumber: '' });
  assert.deepEqual(values, { receiver: 'New Receiver', invoiceNumber: null, boxes: 5, add: '2027-01-03', status: 'Delivered' });
  const row = toRow({ ...base, misEdit: { values, hidden: false, updatedAt: new Date(), updatedBy: { name: 'Admin' } } }, 1, settings);
  assert.equal(row.receiver, 'New Receiver');
  assert.equal(row.boxes, 5);
  assert.equal(row.invoiceNumber, '');
  assert.equal(row.add, '2027-01-03');
  assert.equal(row.statusText, 'Delivered');
  assert.equal(row.status, 'OUTWARD'); // the real status is not changed
  assert.deepEqual(row.edited.real, { receiver: 'R', invoiceNumber: 'INV', boxes: 3, add: null, status: 'In Transit' });
  assert.throws(() => cleanEdit({ docketNumber: ' ' }), /cannot be empty/);
  assert.throws(() => cleanEdit({ edd: '2027-02-30' }), /valid date/);
  assert.throws(() => cleanEdit({ boxes: '2.5' }), /whole number/);
  assert.throws(() => cleanEdit({ weight: 'abc' }), /number/);
});
