import { BIDI_RANGES, MIRROR } from './unicode-data.js';

export type BaseDirection = 'rtl' | 'ltr';

type Dir = 'R' | 'L' | 'N';

/** Ranges whose characters attach to the character before them (marks, harakat). */
const COMBINING: ReadonlyArray<readonly [number, number]> = [
  [0x0300, 0x036f], [0x0483, 0x0489], [0x0591, 0x05bd], [0x0610, 0x061a],
  [0x064b, 0x065f], [0x0670, 0x0670], [0x06d6, 0x06dc], [0x06df, 0x06e4],
  [0x06e7, 0x06e8], [0x06ea, 0x06ed], [0x0711, 0x0711], [0x0730, 0x074a],
  [0x07a6, 0x07b0], [0x08d3, 0x08e1], [0x08e3, 0x0903], [0xfe00, 0xfe0f],
  [0xfe20, 0xfe2f],
];

const isCombining = (cp: number): boolean => COMBINING.some(([a, b]) => cp >= a && cp <= b);

/** Bidi class of a code point, narrowed to the three classes a receipt needs. */
export function bidiClass(cp: number): Dir {
  for (const [start, end, cls] of BIDI_RANGES) {
    if (cp < start) break;
    if (cp <= end) {
      if (cls === 'R' || cls === 'AL') return 'R';
      if (cls === 'L') return 'L';
      if (cls === 'EN' || cls === 'AN') return 'L';
      return 'N';
    }
  }
  if (cp >= 0x30 && cp <= 0x39) return 'L';
  if ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a)) return 'L';
  return 'N';
}

interface Cluster {
  text: string;
  dir: Dir;
}

/** Splits text into base characters plus their combining marks. */
export function clusters(text: string): Cluster[] {
  const out: Cluster[] = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0) as number;
    if (out.length > 0 && isCombining(cp)) out[out.length - 1].text += ch;
    else out.push({ text: ch, dir: bidiClass(cp) });
  }
  return out;
}

const mirrorChar = (ch: string): string => {
  const cp = ch.codePointAt(0) as number;
  const m = MIRROR[cp];
  return m ? String.fromCodePoint(m) : ch;
};

/**
 * Reorders logically ordered text into the visual order a printer needs, for a
 * given base direction. Arabic runs are reversed cluster by cluster (marks stay
 * with their letter), Latin and number runs keep their own direction, and
 * mirrored punctuation is swapped so brackets read correctly.
 */
export function reorderVisual(text: string, base: BaseDirection): string {
  const cl = clusters(text);
  if (cl.length === 0) return '';

  const dirs: Dir[] = cl.map((c) => c.dir);
  for (let i = 0; i < dirs.length; i++) {
    if (dirs[i] !== 'N') continue;
    let j = i;
    while (j < dirs.length && dirs[j] === 'N') j++;
    const before = i > 0 ? dirs[i - 1] : null;
    const after = j < dirs.length ? dirs[j] : null;
    const resolved: Dir = before && after && before === after ? before : base === 'rtl' ? 'R' : 'L';
    for (let k = i; k < j; k++) dirs[k] = resolved;
    i = j;
  }

  const runs: { dir: Dir; items: Cluster[] }[] = [];
  for (let i = 0; i < cl.length; i++) {
    const last = runs[runs.length - 1];
    if (last && last.dir === dirs[i]) last.items.push(cl[i]);
    else runs.push({ dir: dirs[i], items: [cl[i]] });
  }

  const renderRun = (run: { dir: Dir; items: Cluster[] }): string => {
    if (run.dir !== 'R') return run.items.map((c) => c.text).join('');
    return run.items
      .slice()
      .reverse()
      .map((c) => {
        const first = c.text[0];
        return mirrorChar(first) + c.text.slice(first.length);
      })
      .join('');
  };

  const ordered = base === 'rtl' ? runs.slice().reverse() : runs;
  return ordered.map(renderRun).join('');
}

/** Direction a string should be laid out in when the caller does not say. */
export function guessBaseDirection(text: string): BaseDirection {
  for (const ch of text) {
    const d = bidiClass(ch.codePointAt(0) as number);
    if (d === 'R') return 'rtl';
    if (d === 'L') return 'ltr';
  }
  return 'rtl';
}
