/** ESC/POS command bytes used by wasl. Every builder returns a plain array of bytes. */

export const ESC = 0x1b;
export const GS = 0x1d;
export const FS = 0x1c;
export const LF = 0x0a;

export type Align = 'left' | 'center' | 'right';

const ALIGN_BYTE: Record<Align, number> = { left: 0, center: 1, right: 2 };

/** `ESC @` — reset the printer. */
export const init = (): number[] => [ESC, 0x40];

/** `ESC t n` — select a character code table. */
export const selectCodePage = (n: number): number[] => [ESC, 0x74, n];

/** `ESC a n` — justification. */
export const align = (a: Align): number[] => [ESC, 0x61, ALIGN_BYTE[a]];

/** `ESC E n` — emphasised (bold) mode. */
export const bold = (on: boolean): number[] => [ESC, 0x45, on ? 1 : 0];

/** `ESC - n` — underline. */
export const underline = (on: boolean): number[] => [ESC, 0x2d, on ? 1 : 0];

/** `GS ! n` — character size, where n = (width-1)<<4 | (height-1). */
export const textSize = (width: number, height: number): number[] => {
  const w = Math.min(8, Math.max(1, width)) - 1;
  const h = Math.min(8, Math.max(1, height)) - 1;
  return [GS, 0x21, (w << 4) | h];
};

/** `ESC d n` — print and feed n lines. */
export const feedLines = (n: number): number[] => [ESC, 0x64, n];

/** `ESC J n` — print and feed n dots. */
export const feedDots = (n: number): number[] => [ESC, 0x4a, n & 0xff];

/** `GS V m` — cut. 0 = full cut, 1 = partial cut. */
export const cut = (partial = false): number[] => [GS, 0x56, partial ? 1 : 0];

/** `ESC p m t1 t2` — kick the cash drawer. */
export const drawerKick = (pin: 0 | 1 = 0, onTime = 25, offTime = 250): number[] => [
  ESC, 0x70, pin, onTime, offTime,
];

/**
 * `GS v 0 m xL xH yL yH d...` — print a raster bit image.
 * `rows` holds one packed byte row per line, each row already padded to whole bytes.
 */
export const rasterImage = (rows: Uint8Array[], widthDots: number): number[] => {
  const bytesPerRow = (widthDots + 7) >> 3;
  const height = rows.length;
  const out: number[] = [
    GS, 0x76, 0x30, 0x00,
    bytesPerRow & 0xff, (bytesPerRow >> 8) & 0xff,
    height & 0xff, (height >> 8) & 0xff,
  ];
  for (const row of rows) for (let i = 0; i < bytesPerRow; i++) out.push(row[i] ?? 0);
  return out;
};

/** Splits a tall raster into printer-sized chunks so no single command overflows. */
export const rasterChunks = (rows: Uint8Array[], widthDots: number, maxRows = 255): number[] => {
  const out: number[] = [];
  for (let start = 0; start < rows.length; start += maxRows) {
    out.push(...rasterImage(rows.slice(start, start + maxRows), widthDots));
  }
  return out;
};

/** `GS ( k` — native QR code. Returns the command sequence for one symbol. */
export const nativeQr = (data: Uint8Array, moduleSize = 4, ecLevel = 0x31): number[] => {
  const len = data.length + 3;
  const out: number[] = [];
  out.push(GS, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00); // model 2
  out.push(GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, moduleSize & 0xff); // module size
  out.push(GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, ecLevel); // error correction
  out.push(GS, 0x28, 0x6b, len & 0xff, (len >> 8) & 0xff, 0x31, 0x50, 0x30);
  for (const b of data) out.push(b);
  out.push(GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30); // print
  return out;
};

/** `GS k` — native 1D barcode (Code 128 with the `{B` prefix). */
export const nativeCode128 = (data: string, height = 80, width = 2, textBelow = true): number[] => {
  const payload = `{B${data}`;
  return [
    GS, 0x68, height & 0xff,
    GS, 0x77, width & 0xff,
    GS, 0x48, textBelow ? 2 : 0,
    GS, 0x6b, 73, payload.length, ...Array.from(payload, (c) => c.charCodeAt(0)),
  ];
};
