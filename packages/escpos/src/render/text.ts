import { shapeArabic } from '../arabic/shape.js';
import { reorderVisual, guessBaseDirection, type BaseDirection } from '../arabic/bidi.js';
import { convertDigits, type DigitStyle } from '../arabic/digits.js';
import { Bitmap, FONT, glyph } from './bitmap.js';

export interface TextStyle {
  bold?: boolean;
  underline?: boolean;
  /** 1 = normal, 2 = double width and height (like ESC/POS `GS !`). */
  zoom?: number;
  /** Direction of the whole line. `auto` reads it from the first strong character. */
  direction?: BaseDirection | 'auto';
  digits?: DigitStyle;
}

const resolvedDirection = (text: string, style: TextStyle): BaseDirection =>
  !style.direction || style.direction === 'auto' ? guessBaseDirection(text) : style.direction;

/**
 * Turns logical text into the glyph sequence a printer must receive: digits in
 * the chosen style, Arabic letters joined into presentation forms, then
 * reordered into visual (left to right) order.
 */
export function prepare(text: string, style: TextStyle = {}): string {
  const withDigits = convertDigits(text, style.digits ?? 'latin');
  const shaped = shapeArabic(withDigits);
  return reorderVisual(shaped, resolvedDirection(withDigits, style));
}

/** Width of prepared text in dots at zoom 1. */
export function measurePrepared(prepared: string, zoom = 1): number {
  let w = 0;
  for (const ch of prepared) {
    const cp = ch.codePointAt(0) as number;
    if (cp === 0x20) {
      w += Math.round(FONT.em * 0.6);
      continue;
    }
    const g = glyph(cp);
    w += g ? g.a : Math.round(FONT.em * 0.5);
  }
  return w * zoom;
}

/** Width of logical text in dots. */
export function measureText(text: string, style: TextStyle = {}): number {
  return measurePrepared(prepare(text, style), style.zoom ?? 1);
}

/** Draws prepared text with its left edge at x and its baseline at baseline. */
export function drawPrepared(
  bm: Bitmap,
  prepared: string,
  x: number,
  baseline: number,
  style: TextStyle = {},
): number {
  const zoom = Math.max(1, style.zoom ?? 1);
  let cursor = x;
  for (const ch of prepared) {
    const cp = ch.codePointAt(0) as number;
    if (cp === 0x20) {
      cursor += Math.round(FONT.em * 0.6) * zoom;
      continue;
    }
    const g = glyph(cp);
    if (!g) {
      cursor += Math.round(FONT.em * 0.5) * zoom;
      continue;
    }
    if (zoom === 1) {
      bm.drawGlyph(g, cursor + g.x, baseline + g.y, style.bold);
    } else {
      const stride = (g.w + 7) >> 3;
      for (let row = 0; row < g.h; row++) {
        for (let col = 0; col < g.w; col++) {
          if ((g.bits[row * stride + (col >> 3)] & (0x80 >> (col & 7))) === 0) continue;
          bm.fillRect(cursor + (g.x + col) * zoom, baseline + (g.y + row) * zoom, zoom, zoom);
          if (style.bold) {
            bm.fillRect(cursor + (g.x + col) * zoom + zoom, baseline + (g.y + row) * zoom, zoom, zoom);
          }
        }
      }
    }
    cursor += g.a * zoom;
  }
  if (style.underline) bm.fillRect(x, baseline + 2, cursor - x, 1);
  return cursor - x;
}

/** Draws logical text; returns the advance width. */
export function drawText(
  bm: Bitmap,
  text: string,
  x: number,
  baseline: number,
  style: TextStyle = {},
): number {
  return drawPrepared(bm, prepare(text, style), x, baseline, style);
}

/**
 * Breaks logical text into lines that fit maxWidth dots. Words longer than the
 * line are cut by characters so nothing is silently dropped.
 */
export function wrapText(text: string, maxWidth: number, style: TextStyle = {}): string[] {
  const zoom = style.zoom ?? 1;
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(' ').filter((w) => w.length > 0);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measureText(candidate, style) <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current) lines.push(current);
      current = word;
      if (measureText(word, style) <= maxWidth) continue;
      // A single word wider than the line: split it by characters.
      let piece = '';
      for (const ch of word) {
        if (measureText(piece + ch, style) > maxWidth && piece) {
          lines.push(piece);
          piece = ch;
        } else {
          piece += ch;
        }
      }
      current = piece;
    }
    if (current) lines.push(current);
  }
  void zoom;
  return lines;
}
