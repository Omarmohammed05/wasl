import { ATLAS, type Glyph } from '../font/atlas.js';

const decode = (b64: string): Uint8Array => {
  const g = globalThis as { Buffer?: { from(s: string, enc: string): Uint8Array } };
  if (g.Buffer) return new Uint8Array(g.Buffer.from(b64, 'base64'));
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

const glyphCache = new Map<number, Glyph & { bits: Uint8Array }>();

/** Glyph metrics and bits for a code point, or undefined when the atlas has none. */
export function glyph(cp: number): (Glyph & { bits: Uint8Array }) | undefined {
  const hit = glyphCache.get(cp);
  if (hit) return hit;
  const g = (ATLAS.glyphs as Record<string, Glyph>)[String(cp)];
  if (!g) return undefined;
  const entry = { ...g, bits: decode(g.b) };
  glyphCache.set(cp, entry);
  return entry;
}

export const FONT = {
  em: ATLAS.em,
  arabicEm: ATLAS.arabicEm,
  ascent: ATLAS.ascent,
  descent: ATLAS.descent,
  lineHeight: ATLAS.ascent + ATLAS.descent,
};

/** A 1-bit monochrome canvas, one bit per dot, rows grow downwards. */
export class Bitmap {
  readonly width: number;
  private rows: Uint8Array[] = [];

  constructor(width: number) {
    this.width = width;
  }

  get height(): number {
    return this.rows.length;
  }

  private ensure(y: number): void {
    const stride = (this.width + 7) >> 3;
    while (this.rows.length <= y) this.rows.push(new Uint8Array(stride));
  }

  set(x: number, y: number, on = true): void {
    if (x < 0 || y < 0 || x >= this.width) return;
    this.ensure(y);
    const byte = x >> 3;
    const bit = 0x80 >> (x & 7);
    if (on) this.rows[y][byte] |= bit;
    else this.rows[y][byte] &= ~bit;
  }

  get(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.width || y >= this.rows.length) return false;
    return (this.rows[y][x >> 3] & (0x80 >> (x & 7))) !== 0;
  }

  fillRect(x: number, y: number, w: number, h: number, on = true): void {
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) this.set(x + dx, y + dy, on);
  }

  /** Draws one glyph with its top-left at (x, y); returns the advance width. */
  drawGlyph(g: Glyph & { bits: Uint8Array }, x: number, y: number, bold = false): number {
    const stride = (g.w + 7) >> 3;
    for (let row = 0; row < g.h; row++) {
      for (let col = 0; col < g.w; col++) {
        const bit = (g.bits[row * stride + (col >> 3)] & (0x80 >> (col & 7))) !== 0;
        if (!bit) continue;
        this.set(x + col, y + row);
        if (bold) this.set(x + col + 1, y + row);
      }
    }
    return g.a;
  }

  /** Grows the canvas by `rows` blank rows. */
  grow(rows: number): void {
    this.ensure(this.rows.length + rows - 1);
  }

  /** Empties the canvas so it can be reused for the next raster block. */
  clear(): void {
    this.rows = [];
  }

  /** Raw rows, each padded to whole bytes — the ESC/POS raster layout. */
  rawRows(): Uint8Array[] {
    return this.rows;
  }
}
