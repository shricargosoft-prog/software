import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stampError } from '../src/modules/settings/stamp.service.js';

const url = (type, bytes) => `data:image/${type};base64,${Buffer.from(bytes).toString('base64')}`;
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3];

test('stamp: real PNG and JPG pictures are accepted', () => {
  assert.equal(stampError(url('png', PNG)), null);
  assert.equal(stampError(url('jpeg', [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])), null);
});

test('stamp: anything else is refused', () => {
  for (const bad of [undefined, null, '', 5, {}, 'https://example.com/a.png', url('svg+xml', '<svg/>'), url('png', 'not a picture'), url('jpeg', PNG), `${url('png', PNG)}" onerror="x`]) assert.ok(stampError(bad));
  assert.match(stampError(url('png', [...PNG, ...new Uint8Array(600_000)])), /too large/);
});
