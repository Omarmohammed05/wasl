import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeCode128, encodeCode39, encodeEan13 } from '../src/barcode.js';
import { CODE39_PATTERNS, CODE39_EDGE } from '../src/barcode-tables.js';
import { fixture } from './helpers.js';

interface Fixtures {
  code128: { data: string; bits: string }[];
  code128c: { data: string; bits: string }[];
  code39: { edge: string; patterns: Record<string, string> };
  ean13: { data: string; bits: string }[];
}
const f = fixture<Fixtures>('barcode.json');

test('Code 128 set B matches python-barcode', () => {
  for (const c of f.code128) assert.equal(encodeCode128(c.data), c.bits, c.data);
});

test('Code 128 set C matches python-barcode', () => {
  for (const c of f.code128c) assert.equal(encodeCode128(c.data, 'C'), c.bits, c.data);
});

test('Code 39 pattern table matches the reference implementation', () => {
  assert.equal(CODE39_EDGE, f.code39.edge);
  for (const [ch, pattern] of Object.entries(f.code39.patterns)) {
    assert.equal(CODE39_PATTERNS[ch], pattern, ch);
  }
});

test('Code 39 output is start, data, stop with narrow gaps', () => {
  const bits = encodeCode39('AB');
  assert.ok(bits.startsWith(CODE39_EDGE + CODE39_PATTERNS.A + '0'));
  assert.ok(bits.endsWith(CODE39_EDGE));
});

test('EAN-13 matches python-barcode, including the check digit', () => {
  for (const c of f.ean13) assert.equal(encodeEan13(c.data), c.bits, c.data);
  assert.throws(() => encodeEan13('5901234123458'), /check digit/);
});

test('unsupported characters are rejected rather than silently dropped', () => {
  assert.throws(() => encodeCode128('سعر'), /cannot encode/);
  assert.throws(() => encodeCode39('سعر'), /cannot encode/);
});
