import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateBank } from '../src/modules/settings/bank.service.js';

const ok = { accountName: ' Test  Cargo ', accountNumber: '1234 5678 9012', ifsc: 'sbin0001234', bankName: '', branch: 'Main' };

test('bank details are cleaned: spaces out of the number, IFSC in capitals', () => {
  const { errors, values } = validateBank(ok);
  assert.deepEqual(errors, {});
  assert.deepEqual(values, { accountName: 'Test Cargo', accountNumber: '123456789012', ifsc: 'SBIN0001234', bankName: '', branch: 'Main' });
});

test('wrong or missing bank details are refused', () => {
  assert.deepEqual(Object.keys(validateBank({}).errors), ['accountName', 'accountNumber', 'ifsc']);
  assert.ok(validateBank({ ...ok, accountNumber: '12345' }).errors.accountNumber);
  assert.ok(validateBank({ ...ok, ifsc: 'SBINO001234' }).errors.ifsc); // letter O, not zero
});
