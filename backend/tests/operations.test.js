import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isJpeg, manifestNumber, pendingWhere, whyNotReady } from '../src/modules/operations/operations.service.js';

const b = { docketNumber: 'D1', currentStatus: 'BOOKED', branchId: 1, currentBranchId: null, branch: { name: 'Hub' } };

test('a parcel can leave only from the branch that has it', () => {
  assert.equal(whyNotReady(b, 1), '');
  assert.match(whyNotReady(b, 2), /at Hub/);
  const moved = { ...b, currentStatus: 'INWARD', currentBranchId: 2, currentBranch: { name: 'Surat' } };
  assert.equal(whyNotReady(moved, 2), '');
  assert.match(whyNotReady(moved, 1), /at Surat/);
  assert.equal(whyNotReady({ ...b, currentStatus: 'DELIVERY_FAILED' }, 1), '');
});

test('parcels on the road, delivered or cancelled cannot be sent again', () => {
  for (const [currentStatus, words] of [['OUTWARD', /Inward first/], ['OUT_FOR_DELIVERY', /out for delivery/], ['CROSSING', /crossing/], ['DELIVERED', /delivered/], ['CANCELLED', /cancelled/]]) {
    assert.match(whyNotReady({ ...b, currentStatus }, 1), words);
  }
});

test('manifest numbers and photo check', () => {
  assert.equal(manifestNumber({ type: 'DRS', id: 7 }), 'DRS-0007');
  assert.equal(manifestNumber({ type: 'OUTWARD', id: 12345 }), 'OUT-12345');
  assert.equal(manifestNumber({ type: 'CROSSING', id: 3 }), 'CRS-0003');
  assert.equal(isJpeg(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200)])), true);
  assert.equal(isJpeg(Buffer.from('<svg onload=alert(1)>'.repeat(20))), false);
  assert.equal(isJpeg({}), false);
});

test('pending: DRS = in the godown of the branch that has the parcel, POD = out for delivery', () => {
  assert.deepEqual(pendingWhere('pod', null), { currentStatus: { in: ['OUT_FOR_DELIVERY', 'CROSSING'] } });
  const drs = pendingWhere('drs', 2);
  assert.deepEqual(drs.OR, [{ currentBranchId: 2 }, { currentBranchId: null, branchId: 2 }]);
  // exactly the parcels that can go on a DRS
  for (const currentStatus of ['BOOKED', 'INWARD', 'DELIVERY_FAILED', 'OUTWARD', 'OUT_FOR_DELIVERY', 'CROSSING', 'DELIVERED', 'CANCELLED']) {
    assert.equal(drs.currentStatus.in.includes(currentStatus), whyNotReady({ ...b, currentStatus }, 1) === '', currentStatus);
  }
});
