import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateSettings } from '../src/modules/settings/settings.service.js';
import { INDIA_STATES } from '../src/lib/india-states.js';
import { STATES } from '../../frontend/lib/india-locations.js';

test('valid settings pass', () => {
  const { errors, values } = validateSettings({
    volumetricDivisor: '5000',
    volumetricMultiplier: 1,
    gstRate: '0',
    weightRoundStep: 0,
  });
  assert.deepEqual(errors, {});
  assert.deepEqual(values, { volumetricDivisor: 5000, volumetricMultiplier: 1, gstRate: 0, weightRoundStep: 0 });
});

test('branch state is not a setting any more (it comes from the booking branch)', () => {
  const { errors, values } = validateSettings({ branchState: 'Maharashtra' });
  assert.deepEqual(errors, {});
  assert.deepEqual(values, {});
});

test('bad settings are rejected', () => {
  const { errors, values } = validateSettings({
    volumetricDivisor: 27000.5,
    volumetricMultiplier: 0,
    gstRate: 150,
    weightRoundStep: 'abc',
  });
  assert.deepEqual(Object.keys(errors).sort(), ['gstRate', 'volumetricDivisor', 'volumetricMultiplier', 'weightRoundStep']);
  assert.deepEqual(values, {});
});

test('only the fields sent are changed', () => {
  const { errors, values } = validateSettings({ gstRate: 12 });
  assert.deepEqual(errors, {});
  assert.deepEqual(values, { gstRate: 12 });
});

test('backend state list matches the frontend state list', () => {
  assert.deepEqual([...INDIA_STATES].sort(), [...STATES].sort());
});

test('fuel % and freight rate', () => {
  const ok = validateSettings({ fuelPercent: '10', freightRate: '20' });
  assert.deepEqual(ok.errors, {});
  assert.deepEqual(ok.values, { fuelPercent: 10, freightRate: 20 });

  const bad = validateSettings({ fuelPercent: -1, freightRate: 'abc' });
  assert.deepEqual(Object.keys(bad.errors).sort(), ['freightRate', 'fuelPercent']);
});
