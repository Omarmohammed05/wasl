import {
  CODE128_PATTERNS, CODE128_STOP, CODE128_START,
  CODE39_PATTERNS, CODE39_EDGE,
  EAN13_L, EAN13_G, EAN13_R, EAN13_PARITY,
} from './barcode-tables.js';

export type BarcodeKind = 'code128' | 'code39' | 'ean13';

export interface BarcodeOptions {
  /** For code128: force a code set instead of picking one. */
  charset?: 'auto' | 'B' | 'C';
}

/** Encodes a barcode as a run of modules ('1' = bar, '0' = space). */
export function encodeBarcode(kind: BarcodeKind, data: string, options: BarcodeOptions = {}): string {
  switch (kind) {
    case 'code128': return encodeCode128(data, options.charset ?? 'auto');
    case 'code39': return encodeCode39(data);
    case 'ean13': return encodeEan13(data);
    default: throw new Error(`Unsupported barcode kind: ${String(kind)}`);
  }
}

/** Code 128 (ISO/IEC 15417). Uses code set C for even-length digit runs, else B. */
export function encodeCode128(data: string, charset: 'auto' | 'B' | 'C' = 'auto'): string {
  if (data.length === 0) throw new Error('Code 128 needs at least one character');
  const digitsOnly = /^[0-9]+$/.test(data);
  const useC = charset === 'C' || (charset === 'auto' && digitsOnly && data.length % 2 === 0 && data.length >= 2);
  if (useC && (!digitsOnly || data.length % 2 !== 0)) {
    throw new Error('Code 128 code set C needs an even number of digits');
  }

  const values: number[] = [];
  let start: number;
  if (useC) {
    start = CODE128_START.C;
    for (let i = 0; i < data.length; i += 2) values.push(Number(data.slice(i, i + 2)));
  } else {
    start = CODE128_START.B;
    for (const ch of data) {
      const cp = ch.codePointAt(0) as number;
      if (cp < 32 || cp > 126) throw new Error(`Code 128 code set B cannot encode U+${cp.toString(16).toUpperCase()}`);
      values.push(cp - 32);
    }
  }

  let checksum = start;
  values.forEach((v, i) => {
    checksum += v * (i + 1);
  });
  checksum %= 103;

  const parts = [CODE128_PATTERNS[start]];
  for (const v of values) parts.push(CODE128_PATTERNS[v]);
  parts.push(CODE128_PATTERNS[checksum]);
  parts.push(CODE128_STOP);
  return parts.join('') + '11';
}

/** Code 39 (ISO/IEC 16388). */
export function encodeCode39(data: string): string {
  if (data.length === 0) throw new Error('Code 39 needs at least one character');
  const parts: string[] = [CODE39_EDGE];
  for (const ch of data.toUpperCase()) {
    const pattern = CODE39_PATTERNS[ch];
    if (!pattern) throw new Error(`Code 39 cannot encode ${JSON.stringify(ch)}`);
    parts.push(pattern, '0');
  }
  parts.push(CODE39_EDGE);
  return parts.join('');
}

const eanCheckDigit = (twelve: string): number => {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(twelve[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
};

/** EAN-13. Accepts 12 digits (check digit is computed) or 13 (check digit verified). */
export function encodeEan13(data: string): string {
  const digits = data.replace(/\s/g, '');
  if (!/^[0-9]{12,13}$/.test(digits)) throw new Error('EAN-13 needs 12 or 13 digits');
  const twelve = digits.slice(0, 12);
  const check = eanCheckDigit(twelve);
  if (digits.length === 13 && Number(digits[12]) !== check) {
    throw new Error(`EAN-13 check digit is ${digits[12]} but should be ${check}`);
  }
  const parity = EAN13_PARITY[Number(twelve[0])];
  let out = '101';
  for (let i = 0; i < 6; i++) {
    const d = Number(twelve[i + 1]);
    out += parity[i] === 'L' ? EAN13_L[d] : EAN13_G[d];
  }
  out += '01010';
  const right = twelve.slice(7) + String(check);
  for (let i = 0; i < 6; i++) out += EAN13_R[Number(right[i])];
  out += '101';
  return out;
}
