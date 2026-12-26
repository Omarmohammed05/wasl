import { JOINING, FORMS } from './unicode-data.js';

/** Alef variants a lam (U+0644) fuses with, mapped to [isolated, final] ligature forms. */
const LAM_ALEF_FORMS: ReadonlyMap<number, readonly [number, number]> = new Map([
  [0x0622, [0xfef5, 0xfef6]], // alef with madda above
  [0x0623, [0xfef7, 0xfef8]], // alef with hamza above
  [0x0625, [0xfef9, 0xfefa]], // alef with hamza below
  [0x0627, [0xfefb, 0xfefc]], // bare alef
]);
const LAM = 0x0644;

/** Joining type of a code point, from the Unicode ArabicShaping data. */
export function joiningType(cp: number): string {
  return JOINING[cp] ?? 'U';
}

const canJoinForward = (t: string): boolean => t === 'D' || t === 'L' || t === 'C';
const canJoinBackward = (t: string): boolean => t === 'D' || t === 'R' || t === 'C';

/**
 * Replaces Arabic letters with their contextual presentation forms (Unicode
 * Arabic Presentation Forms-B) in logical order.
 *
 * Transparent characters (harakat, marks) are passed through untouched and do
 * not break a joining context. Lam followed by an alef becomes the lam-alef
 * ligature, as Arabic requires.
 */
export function shapeArabic(text: string): string {
  const cps: number[] = [];
  for (const ch of text) cps.push(ch.codePointAt(0) as number);
  const jt = cps.map(joiningType);

  const prevSignificant = (i: number): number => {
    for (let k = i - 1; k >= 0; k--) if (jt[k] !== 'T') return k;
    return -1;
  };
  const nextSignificant = (i: number): number => {
    for (let k = i + 1; k < cps.length; k++) if (jt[k] !== 'T') return k;
    return -1;
  };

  const out: number[] = [];
  for (let i = 0; i < cps.length; i++) {
    const cp = cps[i];
    if (jt[i] === 'T') {
      out.push(cp);
      continue;
    }

    if (cp === LAM) {
      const n = nextSignificant(i);
      const ligature = n !== -1 ? LAM_ALEF_FORMS.get(cps[n]) : undefined;
      if (ligature) {
        const p = prevSignificant(i);
        const joinsPrev = p !== -1 && canJoinForward(jt[p]);
        out.push(joinsPrev ? ligature[1] : ligature[0]);
        for (let k = i + 1; k < n; k++) out.push(cps[k]);
        i = n;
        continue;
      }
    }

    const forms = FORMS[cp];
    if (!forms) {
      out.push(cp);
      continue;
    }
    const p = prevSignificant(i);
    const n = nextSignificant(i);
    const joinsPrev = p !== -1 && canJoinForward(jt[p]) && canJoinBackward(jt[i]);
    const joinsNext = n !== -1 && canJoinForward(jt[i]) && canJoinBackward(jt[n]);
    const index = joinsPrev ? (joinsNext ? 3 : 1) : joinsNext ? 2 : 0;
    out.push(forms[index] || forms[0] || cp);
  }
  return String.fromCodePoint(...out);
}

/** True when the string contains Arabic letters that need shaping. */
export function hasArabic(text: string): boolean {
  for (const ch of text) {
    const cp = ch.codePointAt(0) as number;
    if (FORMS[cp]) return true;
    if (cp >= 0xfe70 && cp <= 0xfeff) return true;
  }
  return false;
}
