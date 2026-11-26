import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeWav } from './wav.js';

test('encodeWav writes a valid mono 16-bit header and clamps samples', () => {
  const v = new DataView(encodeWav(new Float32Array([0, 0.5, -1, 2]), 24000));
  const tag = (o) => String.fromCharCode(...[0, 1, 2, 3].map((i) => v.getUint8(o + i)));
  assert.equal(tag(0), 'RIFF');
  assert.equal(tag(8), 'WAVE');
  assert.equal(v.getUint16(22, true), 1); // channels
  assert.equal(v.getUint32(24, true), 24000); // sample rate
  assert.equal(v.getUint32(40, true), 8); // 4 samples * 2 bytes
  assert.equal(v.getInt16(46, true), Math.trunc(0.5 * 0x7fff));
  assert.equal(v.getInt16(48, true), -0x7fff);
  assert.equal(v.getInt16(50, true), 0x7fff); // 2 clamped to 1
});
