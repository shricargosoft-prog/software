import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cnNumber, validateNote } from '../src/modules/credit-notes/credit-notes.service.js';

test('credit note number and checks', () => {
  assert.equal(cnNumber(7), 'CN-0007');
  const ok = { partyId: '3', noteDate: '2026-12-20', reason: 'LOST', amount: '1500.555', note: ' ', docketNumber: ' D1 ' };
  const r = validateNote(ok, '2026-12-20');
  assert.deepEqual(r.fields, {});
  assert.deepEqual([r.data.partyId, r.data.amount, r.data.note, r.docket], [3, 1500.56, null, 'D1']);
  const bad = (o) => Object.keys(validateNote({ ...ok, ...o }, '2026-12-20').fields);
  assert.deepEqual(bad({ amount: '0' }), ['amount']);
  assert.deepEqual(bad({ amount: '' }), ['amount']);
  assert.deepEqual(bad({ noteDate: '2026-12-21' }), ['noteDate']);
  assert.deepEqual(bad({ reason: 'constructor' }), ['reason']);
  assert.deepEqual(bad({ reason: 'OTHER' }), ['note']);
  assert.deepEqual(bad({ reason: 'OTHER', note: 'tape cut' }), []);
  assert.deepEqual(bad({ partyId: '' }), ['partyId']);
});
