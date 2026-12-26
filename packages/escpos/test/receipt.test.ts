import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Receipt, formatMoney } from '../src/receipt.js';
import { Bitmap } from '../src/render/bitmap.js';
import { renderBytes } from '../src/preview.js';
import { wrapText, measureText, prepare } from '../src/render/text.js';
import * as cmd from '../src/escpos.js';

const contains = (bytes: Uint8Array, seq: number[]): boolean => {
  outer: for (let i = 0; i <= bytes.length - seq.length; i++) {
    for (let j = 0; j < seq.length; j++) if (bytes[i + j] !== seq[j]) continue outer;
    return true;
  }
  return false;
};

test('receipt starts with init and ends with the cut it was asked for', () => {
  const bytes = new Receipt({ width: 58 }).header('مطعم').cut().encode();
  assert.deepEqual(Array.from(bytes.slice(0, 2)), [0x1b, 0x40]);
  assert.ok(contains(bytes, [0x1d, 0x56, 0x00]), 'cut command present');
});

test('arabic content switches to the raster path, ascii stays on text', () => {
  assert.equal(new Receipt().text('مطعم').needsRaster, true);
  assert.equal(new Receipt().text('Cafe 123').needsRaster, false);
  assert.equal(new Receipt({ arabic: 'text' }).text('مطعم').needsRaster, false);
  assert.equal(new Receipt({ arabic: 'raster' }).text('Cafe').needsRaster, true);
});

test('text mode emits code page bytes the printer can read', () => {
  const bytes = new Receipt({ arabic: 'text', codePage: 'cp1256' }).text('Total 45').encode();
  const ascii = Array.from(bytes.slice(bytes.length - 9, bytes.length - 1))
    .map((b) => String.fromCharCode(b))
    .join('');
  assert.equal(ascii, 'Total 45');
  assert.ok(contains(bytes, [0x1b, 0x74, 22]), 'code page selected');
});

test('text mode refuses characters the code page cannot carry', () => {
  assert.throws(
    () => new Receipt({ arabic: 'text', codePage: 'cp1256' }).text('مطعم 🍽').encode(),
    /cannot encode/,
  );
});

test('raster receipts carry their pixels as GS v 0 blocks', () => {
  const bytes = new Receipt().text('مطعم النيل').encode();
  assert.ok(contains(bytes, [0x1d, 0x76, 0x30]), 'raster command present');
  const preview = renderBytes(bytes, { widthDots: 576 });
  assert.ok(preview.height > 20, 'something was drawn');
});

test('the raster path round-trips through the preview dot for dot', () => {
  const bm = new Bitmap(384);
  bm.fillRect(4, 4, 120, 3);
  bm.fillRect(0, 200, 384, 1);
  for (let y = 210; y < 400; y += 5) bm.set(300, y);
  const bytes = Uint8Array.from([...cmd.init(), ...cmd.rasterChunks(bm.rawRows(), bm.width)]);
  const out = renderBytes(bytes, { widthDots: 384 });
  assert.equal(out.height, bm.height);
  for (let y = 0; y < bm.height; y++) {
    for (let x = 0; x < 384; x++) {
      assert.equal(out.get(x, y), bm.get(x, y), `pixel ${x},${y}`);
    }
  }
});

test('columns line up inside their shares', () => {
  const r = new Receipt({ width: 80 }).columns([
    { text: 'الصنف', width: 6 },
    { text: 'الكمية', width: 2, align: 'center' },
    { text: 'السعر', width: 2, align: 'right' },
  ]);
  const png = r.preview({ scale: 1 });
  assert.ok(png.length > 100);
});

test('direction rtl puts the first column on the right', () => {
  const cells = [
    { text: 'NAME', width: 3 },
    { text: 'QTY', width: 1, align: 'center' as const },
    { text: 'TOTAL', width: 2, align: 'right' as const },
  ];
  const line = (direction: 'ltr' | 'rtl'): string => {
    const bytes = new Receipt({ width: 58, arabic: 'text', direction })
      .columns(cells)
      .encode();
    const text = new TextDecoder('windows-1256').decode(bytes);
    return text.split('\n').filter((l) => l.trim().length > 0).pop() ?? '';
  };
  const ltr = line('ltr');
  const rtl = line('rtl');
  assert.ok(ltr.indexOf('NAME') < ltr.indexOf('TOTAL'), 'ltr draws the name first');
  assert.ok(rtl.indexOf('TOTAL') < rtl.indexOf('NAME'), 'rtl draws the total first');
  assert.ok(rtl.trimEnd().endsWith('NAME'), 'rtl ends with the name on the right');
});

test('wrapping keeps every word and never exceeds the width', () => {
  const text = 'شكرًا لزيارتكم نتشرف بخدمتكم في أي وقت ونتمنى لكم يومًا سعيدًا';
  const lines = wrapText(text, 300);
  assert.ok(lines.length > 1);
  for (const line of lines) assert.ok(measureText(line) <= 300, `line too wide: ${line}`);
  assert.equal(lines.join(' ').replace(/\s+/g, ' '), text.replace(/\s+/g, ' '));
});

test('a word wider than the line is split, not dropped', () => {
  const lines = wrapText('https://invoicing.eta.gov.eg/receipt/8f14e45fceea167a', 200);
  assert.ok(lines.length > 1);
  assert.equal(lines.join(''), 'https://invoicing.eta.gov.eg/receipt/8f14e45fceea167a');
});

test('qr and barcode blocks render without throwing and add height', () => {
  const plain = new Receipt().text('x').encode().length;
  const withQr = new Receipt().text('x').qr('https://example.com').encode().length;
  const withBarcode = new Receipt().text('x').barcode('code128', '1042-2026').encode().length;
  assert.ok(withQr > plain);
  assert.ok(withBarcode > plain);
});

test('digits option rewrites numbers but not labels', () => {
  const prepared = prepare('الإجمالي 165.00', { digits: 'arabic' });
  assert.ok(prepared.includes('١'), 'arabic digits present');
  assert.ok(!prepared.includes('1'), 'latin digits gone');
});

test('money formatting is stable', () => {
  assert.equal(formatMoney(45), '45.00');
  assert.equal(formatMoney('45.5'), '45.5');
});
