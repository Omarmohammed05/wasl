import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shapeArabic, hasArabic } from '../src/arabic/shape.js';
import { reorderVisual, guessBaseDirection, bidiClass } from '../src/arabic/bidi.js';
import { convertDigits } from '../src/arabic/digits.js';
import { fixture } from './helpers.js';

interface Case { text: string; shaped: number[]; visual: string }
const cases = fixture<Case[]>('arabic.json');

const cps = (s: string): number[] => Array.from(s, (c) => c.codePointAt(0) as number);

test('shaping matches arabic_reshaper for every fixture string', () => {
  for (const c of cases) {
    assert.deepEqual(cps(shapeArabic(c.text)), c.shaped, `shaping ${c.text}`);
  }
});

// python-bidi reverses character by character, so a combining mark ends up before
// its letter. wasl keeps marks attached to their base, which is what a printer
// needs; the comparison therefore ignores marks and the mark rule is tested below.
const MARKS = /[\u0300-\u036f\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]/g;
const stripMarks = (s: string): string => s.replace(MARKS, '');

test('visual order matches python-bidi for every fixture string', () => {
  for (const c of cases) {
    const shaped = String.fromCodePoint(...c.shaped);
    const base = guessBaseDirection(c.text);
    assert.equal(stripMarks(reorderVisual(shaped, base)), stripMarks(c.visual), `bidi ${c.text}`);
  }
});

test('a combining mark stays with the letter it belongs to', () => {
  const visual = reorderVisual(shapeArabic('بلاً'), 'rtl');
  const at = visual.indexOf('\u064b');
  assert.ok(at > 0, 'mark present');
  assert.equal(visual[at - 1], '\ufefc', 'tanween follows the lam-alef ligature');
});

test('lam-alef ligature picks the right form', () => {
  // "لا" alone is the isolated ligature, "بلا" joins so it takes the final form.
  assert.equal(cps(shapeArabic('لا'))[0], 0xfefb);
  assert.equal(cps(shapeArabic('بلا')).at(-1), 0xfefc);
  assert.equal(cps(shapeArabic('لأ'))[0], 0xfef7);
  assert.equal(cps(shapeArabic('لإ'))[0], 0xfef9);
  assert.equal(cps(shapeArabic('لآ'))[0], 0xfef5);
});

test('harakat do not break joining', () => {
  // س + fatha + ل + ا: the fatha must survive and the lam-alef still forms.
  const shaped = cps(shapeArabic('سَلا'));
  assert.equal(shaped[0], 0xfeb3);
  assert.ok(shaped.includes(0x64e), 'fatha kept');
  assert.ok(shaped.includes(0xfefc), 'lam-alef final formed');
});

test('latin text is untouched and hasArabic is honest', () => {
  assert.equal(shapeArabic('ABC 123'), 'ABC 123');
  assert.equal(hasArabic('ABC 123'), false);
  assert.equal(hasArabic('بصل'), true);
});

test('digit styles convert both ways', () => {
  assert.equal(convertDigits('12.50 EGP', 'arabic'), '١٢.٥٠ EGP');
  assert.equal(convertDigits('١٢.٥٠ EGP', 'latin'), '12.50 EGP');
  assert.equal(convertDigits('ABC-1', 'arabic'), 'ABC-١');
});

test('bidi class separates Arabic, Latin and neutrals', () => {
  assert.equal(bidiClass(0x628), 'R');
  assert.equal(bidiClass(0x41), 'L');
  assert.equal(bidiClass(0x20), 'N');
});

test('base direction follows the first strong character', () => {
  assert.equal(guessBaseDirection('مطعم'), 'rtl');
  assert.equal(guessBaseDirection('Cafe 123'), 'ltr');
  assert.equal(guessBaseDirection('123'), 'ltr');
});
