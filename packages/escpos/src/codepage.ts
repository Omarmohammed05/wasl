import { CP437, CP864, CP1256 } from './codepages.js';

export type CodePageName = 'cp437' | 'cp1256' | 'cp864';

const TABLES: Record<CodePageName, readonly number[]> = { cp437: CP437, cp1256: CP1256, cp864: CP864 };

/** ESC/POS `ESC t n` code page selector numbers. */
export const CODEPAGE_NUMBER: Record<CodePageName, number> = { cp437: 0, cp1256: 22, cp864: 22 };

const reverseCache = new Map<CodePageName, Map<number, number>>();

function reverseTable(name: CodePageName): Map<number, number> {
  let m = reverseCache.get(name);
  if (!m) {
    m = new Map();
    const table = TABLES[name];
    for (let b = 0; b < 256; b++) {
      const cp = table[b];
      if (cp >= 0 && !m.has(cp)) m.set(cp, b);
    }
    reverseCache.set(name, m);
  }
  return m;
}

/** Encodes one code point to a single byte, or -1 when the page cannot represent it. */
export function encodeChar(name: CodePageName, cp: number): number {
  const b = reverseTable(name).get(cp);
  return b === undefined ? -1 : b;
}

/** Decodes a byte through a code page, or -1 when the byte is unmapped. */
export function decodeByte(name: CodePageName, byte: number): number {
  return TABLES[name][byte] ?? -1;
}

export interface EncodeResult {
  bytes: number[];
  /** Code points the page could not represent, in order. */
  unmapped: number[];
}

/** Encodes a string to code page bytes, reporting anything it had to drop. */
export function encodeString(name: CodePageName, text: string): EncodeResult {
  const bytes: number[] = [];
  const unmapped: number[] = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0) as number;
    const b = encodeChar(name, cp);
    if (b >= 0) bytes.push(b);
    else unmapped.push(cp);
  }
  return { bytes, unmapped };
}

/** True when every character of the string is representable in the code page. */
export function canEncode(name: CodePageName, text: string): boolean {
  return encodeString(name, text).unmapped.length === 0;
}
