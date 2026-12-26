import { deflateSync } from 'node:zlib';
import type { Bitmap } from './bitmap.js';

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

export interface PngOptions {
  /** Dots per pixel: 1 keeps the printer's resolution, 2 or 3 gives a crisper screenshot. */
  scale?: number;
  /** Ink colour of a printed dot. */
  ink?: [number, number, number];
  /** Paper colour. */
  paper?: [number, number, number];
  /** Transparent background instead of paper colour. */
  transparent?: boolean;
  /** Margin around the receipt, in printer dots. */
  margin?: number;
}

/** Encodes a bitmap as a PNG a person can look at. */
export function bitmapToPng(bm: Bitmap, opts: PngOptions = {}): Uint8Array {
  const scale = Math.max(1, Math.round(opts.scale ?? 2));
  const margin = opts.margin ?? 8;
  const [ir, ig, ib] = opts.ink ?? [17, 17, 17];
  const [pr, pg, pb] = opts.paper ?? [255, 255, 255];
  const width = (bm.width + margin * 2) * scale;
  const height = (bm.height + margin * 2) * scale;
  const stride = width * 4 + 1;
  const raw = new Uint8Array(stride * height);

  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    const srcY = Math.floor(y / scale) - margin;
    for (let x = 0; x < width; x++) {
      const srcX = Math.floor(x / scale) - margin;
      const on = srcX >= 0 && srcY >= 0 && bm.get(srcX, srcY);
      const o = rowStart + 1 + x * 4;
      if (on) {
        raw[o] = ir;
        raw[o + 1] = ig;
        raw[o + 2] = ib;
        raw[o + 3] = 255;
      } else if (opts.transparent) {
        raw[o + 3] = 0;
      } else {
        raw[o] = pr;
        raw[o + 1] = pg;
        raw[o + 2] = pb;
        raw[o + 3] = 255;
      }
    }
  }

  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const idat = deflateSync(raw, { level: 9 });
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', new Uint8Array(idat)),
    chunk('IEND', new Uint8Array(0)),
  ];
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
