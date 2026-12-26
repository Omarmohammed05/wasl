#!/usr/bin/env node
// Cross-checks wasl's shaping and bidi against independent implementations:
// arabic_reshaper + python-bidi (pip install arabic_reshaper python-bidi).
// Prints one line per sample: <input> | <shaped hex> | <visual order>.
import { shapeArabic } from '../packages/escpos/dist/src/arabic/shape.js';
import { reorderVisual, guessBaseDirection } from '../packages/escpos/dist/src/arabic/bidi.js';

const samples = process.argv.slice(2);
const input = samples.length ? samples : [
  'سلام', 'مطعم النيل', 'الإجمالي', 'لا', 'الضريبة 14%', 'قهوة تركي',
  'شاي بالنعناع', 'فاتورة ضريبية', '١٢٣', 'ABC', 'بصل', 'أرز', 'لحم',
  'بسلة', 'كشري كبير', 'إجمالي الفاتورة 245.50 ج.م', 'عدد 3 أصناف',
];
for (const s of input) {
  const shaped = shapeArabic(s);
  const hex = Array.from(shaped).map((c) => c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')).join(' ');
  const visual = reorderVisual(shaped, guessBaseDirection(s));
  console.log(`${s} | ${hex} | ${visual}`);
}
