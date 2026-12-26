import { RS_BLOCKS, ALIGN } from './qr-tables.js';

export type EcLevel = 'L' | 'M' | 'Q' | 'H';

const LEVEL_INDEX: Record<EcLevel, number> = { L: 0, M: 1, Q: 2, H: 3 };
const LEVEL_BITS: Record<EcLevel, number> = { L: 1, M: 0, Q: 3, H: 2 };

// --- GF(256) arithmetic ----------------------------------------------------
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

const gfMul = (a: number, b: number): number => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

function rsGenerator(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: number[], ecLength: number): number[] {
  const gen = rsGenerator(ecLength);
  const out = new Array(ecLength).fill(0);
  for (const byte of data) {
    const factor = byte ^ out[0];
    out.shift();
    out.push(0);
    if (factor !== 0) for (let i = 0; i < ecLength; i++) out[i] ^= gfMul(gen[i + 1], factor);
  }
  return out;
}

// --- format and version information --------------------------------------
function bch(data: number, poly: number, bits: number): number {
  let value = data << bits;
  const polyBits = 32 - Math.clz32(poly);
  for (let i = 31; i >= bits; i--) {
    if ((value >>> i) & 1) value ^= poly << (i - (polyBits - 1));
  }
  return value;
}

const formatBits = (level: EcLevel, mask: number): number => {
  const data = (LEVEL_BITS[level] << 3) | mask;
  return (((data << 10) | bch(data, 0x537, 10)) ^ 0x5412) >>> 0;
};

const versionBits = (version: number): number => (version << 12) | bch(version, 0x1f25, 12);

// --- matrix helpers -------------------------------------------------------
const maskFn = (mask: number, row: number, col: number): boolean => {
  switch (mask) {
    case 0: return (row + col) % 2 === 0;
    case 1: return row % 2 === 0;
    case 2: return col % 3 === 0;
    case 3: return (row + col) % 3 === 0;
    case 4: return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5: return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6: return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    default: return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
  }
};

export interface QrOptions {
  ecLevel?: EcLevel;
  /** Force a version instead of picking the smallest that fits. */
  version?: number;
  /** Force a mask 0-7 instead of scoring all eight. */
  mask?: number;
}

export interface QrCode {
  version: number;
  size: number;
  /** modules[row][col] — true means a dark module. */
  modules: boolean[][];
}

const dataCapacityBytes = (version: number, level: EcLevel): number => {
  const [ec, b1, d1, b2, d2] = RS_BLOCKS[(version - 1) * 4 + LEVEL_INDEX[level]];
  return b1 * d1 + b2 * d2 - (version >= 10 ? 3 : 2);
};

function buildCodewords(data: Uint8Array, version: number, level: EcLevel): number[] {
  const [ecPerBlock, b1, d1, b2, d2] = RS_BLOCKS[(version - 1) * 4 + LEVEL_INDEX[level]];
  const totalData = b1 * d1 + b2 * d2;
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4);
  push(data.length, version >= 10 ? 16 : 8);
  for (const b of data) push(b, 8);
  const capacityBits = totalData * 8;
  for (let i = 0; i < 4 && bits.length < capacityBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const bytes: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
    bytes.push(v);
  }
  for (let pad = 0; bytes.length < totalData; pad++) bytes.push(pad % 2 === 0 ? 0xec : 0x11);

  const blocks: number[][] = [];
  let offset = 0;
  for (let i = 0; i < b1; i++) {
    blocks.push(bytes.slice(offset, offset + d1));
    offset += d1;
  }
  for (let i = 0; i < b2; i++) {
    blocks.push(bytes.slice(offset, offset + d2));
    offset += d2;
  }
  const ecBlocks = blocks.map((block) => rsEncode(block, ecPerBlock));

  const out: number[] = [];
  const maxData = Math.max(d1, d2);
  for (let i = 0; i < maxData; i++) {
    for (const block of blocks) if (i < block.length) out.push(block[i]);
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const block of ecBlocks) out.push(block[i]);
  }
  return out;
}

function placeModules(version: number, level: EcLevel, codewords: number[], mask: number): boolean[][] {
  const size = version * 4 + 17;
  const modules: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (row: number, col: number, dark: boolean) => {
    if (row < 0 || col < 0 || row >= size || col >= size) return;
    modules[row][col] = dark;
    reserved[row][col] = true;
  };

  const finder = (row: number, col: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = row + r;
        const cc = col + c;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        const inRing = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const dark = inRing && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        set(rr, cc, dark);
      }
    }
  };
  finder(0, 0);
  finder(0, size - 7);
  finder(size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }

  const align = ALIGN[version - 1];
  for (const row of align) {
    for (const col of align) {
      const nearFinder =
        (row <= 8 && col <= 8) || (row <= 8 && col >= size - 9) || (row >= size - 9 && col <= 8);
      if (nearFinder) continue;
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          set(row + r, col + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
        }
      }
    }
  }

  set(size - 8, 8, true); // dark module

  // Reserve format areas, then write them.
  for (let i = 0; i < 9; i++) {
    if (!reserved[8][i]) set(8, i, false);
    if (!reserved[i][8]) set(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    set(8, size - 1 - i, false);
    set(size - 1 - i, 8, false);
  }

  if (version >= 7) {
    const bits = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = ((bits >>> i) & 1) === 1;
      set(Math.floor(i / 3), size - 11 + (i % 3), bit);
      set(size - 11 + (i % 3), Math.floor(i / 3), bit);
    }
  }

  // Data placement: two-column zigzag, right to left, skipping the timing column.
  let bitIndex = 0;
  const totalBits = codewords.length * 8;
  const nextBit = (): boolean => {
    if (bitIndex >= totalBits) return false;
    const byte = codewords[bitIndex >> 3];
    const bit = ((byte >>> (7 - (bitIndex & 7))) & 1) === 1;
    bitIndex++;
    return bit;
  };
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const col = right - j;
        const upward = ((right + 1) & 2) === 0;
        const row = upward ? size - 1 - vert : vert;
        if (reserved[row][col]) continue;
        const bit = nextBit();
        modules[row][col] = bit !== maskFn(mask, row, col);
      }
    }
  }

  // Format information, written last so it overwrites the reserved cells.
  // Copy 1 runs down column 8 then leftwards along row 8; copy 2 runs along row 8
  // from the right edge then down column 8.
  const format = formatBits(level, mask);
  const formatBit = (i: number): boolean => ((format >>> i) & 1) === 1;
  for (let i = 0; i < 6; i++) modules[i][8] = formatBit(i);
  modules[7][8] = formatBit(6);
  modules[8][8] = formatBit(7);
  modules[8][7] = formatBit(8);
  for (let i = 9; i < 15; i++) modules[8][14 - i] = formatBit(i);
  for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = formatBit(i);
  for (let i = 8; i < 15; i++) modules[size - 15 + i][8] = formatBit(i);
  modules[size - 8][8] = true;

  return modules;
}

function penalty(modules: boolean[][]): number {
  const size = modules.length;
  let score = 0;
  const lineScore = (get: (i: number, j: number) => boolean) => {
    for (let i = 0; i < size; i++) {
      let run = 1;
      for (let j = 1; j < size; j++) {
        if (get(i, j) === get(i, j - 1)) run++;
        else {
          if (run >= 5) score += 3 + (run - 5);
          run = 1;
        }
      }
      if (run >= 5) score += 3 + (run - 5);
    }
  };
  lineScore((i, j) => modules[i][j]);
  lineScore((i, j) => modules[j][i]);

  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = modules[r][c];
      if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) score += 3;
    }
  }

  const pattern = [true, false, true, true, true, false, true, false, false, false, false];
  const reversed = pattern.slice().reverse();
  const matches = (get: (i: number) => boolean, start: number, want: boolean[]): boolean => {
    for (let k = 0; k < want.length; k++) if (get(start + k) !== want[k]) return false;
    return true;
  };
  for (let i = 0; i < size; i++) {
    for (let j = 0; j <= size - 11; j++) {
      const row = (k: number) => modules[i][j + k];
      const col = (k: number) => modules[j + k][i];
      if (matches(row, 0, pattern) || matches(row, 0, reversed)) score += 40;
      if (matches(col, 0, pattern) || matches(col, 0, reversed)) score += 40;
    }
  }

  let dark = 0;
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (modules[r][c]) dark++;
  const percent = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(percent - 50) / 5) * 10;
  return score;
}

/** Encodes text (UTF-8, byte mode) as a QR Code model 2 symbol. */
export function encodeQr(text: string, options: QrOptions = {}): QrCode {
  const level = options.ecLevel ?? 'M';
  const data = new TextEncoder().encode(text);

  let version = options.version ?? 0;
  if (!version) {
    for (let v = 1; v <= RS_BLOCKS.length / 4; v++) {
      if (dataCapacityBytes(v, level) >= data.length) {
        version = v;
        break;
      }
    }
  }
  if (!version) {
    throw new Error(`QR data is too long for the supported versions (${data.length} bytes)`);
  }
  if (dataCapacityBytes(version, level) < data.length) {
    throw new Error(`QR data does not fit version ${version} at level ${level}`);
  }

  const codewords = buildCodewords(data, version, level);
  if (options.mask !== undefined) {
    return { version, size: version * 4 + 17, modules: placeModules(version, level, codewords, options.mask) };
  }
  let best: boolean[][] | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const modules = placeModules(version, level, codewords, mask);
    const score = penalty(modules);
    if (score < bestScore) {
      bestScore = score;
      best = modules;
    }
  }
  return { version, size: version * 4 + 17, modules: best as boolean[][] };
}
