import { writeFileSync } from 'node:fs';
import { Bitmap, FONT } from '../packages/escpos/dist/src/render/bitmap.js';
import { drawText } from '../packages/escpos/dist/src/render/text.js';
import { bitmapToPng } from '../packages/escpos/dist/src/render/png.js';

const bm = new Bitmap(384);
let y = FONT.ascent + 4;
const lines = [
  ['مطعم النيل', { bold: true, zoom: 2 }],
  ['فرع المهندسين - ت: 01097860960', {}],
  ['كشري كبير x2          45.00', {}],
  ['الإجمالي              90.00', { bold: true }],
  ['الضريبة 14% = 12.60 ج.م', {}],
  ['Open 10:00 - Close 02:00', {}],
];
for (const [text, style] of lines) {
  drawText(bm, text, 4, y, style);
  y += FONT.lineHeight * (style.zoom ?? 1);
}
writeFileSync('/downloads/smoke.png', bitmapToPng(bm, { scale: 3 }));
console.log('height', bm.height);
