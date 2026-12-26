import { Bitmap, FONT, glyph } from './render/bitmap.js';
import { decodeByte, type CodePageName } from './codepage.js';
import { measureText, prepare } from './render/text.js';
import { drawLine } from './layout.js';
import { ESC, GS, LF } from './escpos.js';

export interface RenderOptions {
  widthDots: number;
  codePage?: CodePageName;
  /** Character cell in dots for text-mode output (ESC/POS Font A). */
  cell?: { width: number; height: number };
}

interface State {
  align: 'left' | 'center' | 'right';
  bold: boolean;
  underline: boolean;
  zoomW: number;
  zoomH: number;
  y: number;
}

const CELL = { width: 12, height: 24 };

/** Draws a glyph scaled into a destination box (nearest neighbour, stays 1-bit). */
function drawGlyphScaled(bm: Bitmap, cp: number, x: number, y: number, w: number, h: number): void {
  const g = glyph(cp);
  if (!g) return;
  if (w <= 0 || h <= 0) return;
  const sx = g.w / w;
  const sy = g.h / h;
  const stride = (g.w + 7) >> 3;
  for (let dy = 0; dy < h; dy++) {
    const srcRow = Math.min(g.h - 1, Math.floor(dy * sy));
    for (let dx = 0; dx < w; dx++) {
      const srcCol = Math.min(g.w - 1, Math.floor(dx * sx));
      if ((g.bits[srcRow * stride + (srcCol >> 3)] & (0x80 >> (srcCol & 7))) === 0) continue;
      bm.set(x + dx, y + dy);
    }
  }
}

/**
 * A virtual ESC/POS printer: it reads the bytes wasl produced and paints the
 * paper they would produce. Raster blocks are copied dot for dot; text commands
 * are drawn with the bundled font on a 12x24 cell grid, like printer Font A.
 */
export function renderBytes(bytes: Uint8Array, opts: RenderOptions): Bitmap {
  const bm = new Bitmap(opts.widthDots);
  const cell = opts.cell ?? CELL;
  const state: State = { align: 'left', bold: false, underline: false, zoomW: 1, zoomH: 1, y: 0 };
  let line = '';
  const codePage = opts.codePage ?? 'cp1256';

  const lineHeight = () => cell.height * state.zoomH;

  const flushLine = (advanceWhenEmpty = true) => {
    if (!line) {
      if (advanceWhenEmpty) state.y += lineHeight();
      return;
    }
    const cellW = cell.width * state.zoomW;
    const textWidth = measureText(prepare(line, { digits: 'latin' }));
    const charCount = Array.from(line).length;
    const width = Math.max(charCount * cellW, Math.round(textWidth * (cellW / 12)));
    let x = 8;
    if (state.align === 'center') x = Math.max(8, Math.round((opts.widthDots - width) / 2));
    if (state.align === 'right') x = Math.max(8, opts.widthDots - 8 - width);
    let cursor = x;
    for (const ch of line) {
      const cp = ch.codePointAt(0) as number;
      if (cp === 0x20) {
        cursor += cellW;
        continue;
      }
      drawGlyphScaled(bm, cp, cursor, state.y + 2, cellW - 1, cell.height * state.zoomH - 4);
      if (state.underline) bm.fillRect(cursor, state.y + cell.height * state.zoomH - 2, cellW - 1, 1);
      cursor += cellW;
    }
    state.y += lineHeight();
    line = '';
  };

  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === ESC) {
      const next = bytes[i + 1];
      if (next === 0x40) {
        Object.assign(state, { align: 'left', bold: false, underline: false, zoomW: 1, zoomH: 1 });
        i += 1;
        continue;
      }
      if (next === 0x61) {
        state.align = (['left', 'center', 'right'] as const)[bytes[i + 2]] ?? 'left';
        i += 2;
        continue;
      }
      if (next === 0x45) {
        state.bold = bytes[i + 2] === 1;
        i += 2;
        continue;
      }
      if (next === 0x2d) {
        state.underline = bytes[i + 2] === 1;
        i += 2;
        continue;
      }
      if (next === 0x74) {
        i += 2;
        continue;
      }
      if (next === 0x64) {
        flushLine();
        state.y += bytes[i + 2] * lineHeight();
        i += 2;
        continue;
      }
      if (next === 0x4a) {
        state.y += bytes[i + 2];
        i += 2;
        continue;
      }
      if (next === 0x70) {
        i += 4;
        continue;
      }
      i += 1;
      continue;
    }
    if (b === GS) {
      const next = bytes[i + 1];
      if (next === 0x21) {
        const n = bytes[i + 2];
        state.zoomW = ((n >> 4) & 0x0f) + 1;
        state.zoomH = (n & 0x0f) + 1;
        i += 2;
        continue;
      }
      if (next === 0x56) {
        flushLine();
        for (let x = 4; x < opts.widthDots - 4; x += 6) bm.fillRect(x, state.y, 3, 1);
        state.y += 6;
        i += 2;
        continue;
      }
      if (next === 0x76 && bytes[i + 2] === 0x30) {
        flushLine(false);
        const bytesPerRow = bytes[i + 4] | (bytes[i + 5] << 8);
        const height = bytes[i + 6] | (bytes[i + 7] << 8);
        let at = i + 8;
        for (let row = 0; row < height; row++) {
          for (let col = 0; col < bytesPerRow * 8; col++) {
            const byte = bytes[at + row * bytesPerRow + (col >> 3)];
            if (byte === undefined) break;
            if (byte & (0x80 >> (col & 7))) bm.set(col, state.y + row);
          }
        }
        state.y += height;
        i = at + bytesPerRow * height - 1;
        continue;
      }
      if (next === 0x28 && bytes[i + 2] === 0x6b) {
        // Native QR: the payload is in the store command; draw a placeholder block.
        const len = bytes[i + 3] | (bytes[i + 4] << 8);
        i += 4 + len;
        continue;
      }
      if (next === 0x6b) {
        i += 4;
        continue;
      }
      i += 1;
      continue;
    }
    if (b === LF) {
      flushLine();
      continue;
    }
    if (b >= 0x20) {
      const cp = decodeByte(codePage, b);
      line += cp >= 0 ? String.fromCodePoint(cp) : ' ';
      continue;
    }
  }
  if (line) flushLine();
  // Pad the canvas to the paper length so blank space is part of the picture.
  bm.grow(state.y - bm.height);
  void FONT;
  return bm;
}

export { drawLine };
