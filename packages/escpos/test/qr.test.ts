import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeQr, type EcLevel } from '../src/qr.js';
import { fixture } from './helpers.js';

interface Case { text: string; ec: EcLevel; mask: number; version: number; rows: string[] }
const cases = fixture<Case[]>('qr.json');

test('QR matrices match python-qrcode exactly', () => {
  for (const c of cases) {
    const qr = encodeQr(c.text, { ecLevel: c.ec, mask: c.mask });
    assert.equal(qr.version, c.version, `version for ${c.text}`);
    const rows = qr.modules.map((r) => r.map((v) => (v ? '1' : '0')).join(''));
    assert.deepEqual(rows, c.rows, `matrix for ${c.text}`);
  }
});

test('automatic mask selection produces a valid, scannable symbol', () => {
  const qr = encodeQr('https://invoicing.eta.gov.eg/i/abc123');
  assert.equal(qr.size, qr.modules.length);
  assert.equal(qr.size % 4, 1);
  // Finder patterns must be in the three corners.
  for (const [r, c] of [[0, 0], [0, qr.size - 7], [qr.size - 7, 0]]) {
    assert.ok(qr.modules[r][c], 'finder corner dark');
    for (const [dr, dc] of [[0, 0], [0, 6], [6, 0], [6, 6], [2, 2], [3, 3], [4, 4]]) {
      assert.ok(qr.modules[r + dr][c + dc], `finder pixel ${dr},${dc}`);
    }
    assert.ok(!qr.modules[r + 1][c + 1], 'finder has a white ring');
  }
});

test('data that cannot fit is rejected instead of truncated', () => {
  assert.throws(() => encodeQr('x'.repeat(3000), { ecLevel: 'H', version: 1 }), /does not fit/);
});
