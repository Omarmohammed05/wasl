export type DigitStyle = 'latin' | 'arabic';

const LATIN = 0x30;
const ARABIC_INDIC = 0x660;

/**
 * Rewrites the digits in a string in the requested style, leaving every other
 * character alone. `arabic` gives ٠١٢٣٤٥٦٧٨٩, `latin` gives 0123456789.
 */
export function convertDigits(text: string, style: DigitStyle): string {
  let out = '';
  for (const ch of text) {
    const cp = ch.codePointAt(0) as number;
    if (style === 'arabic' && cp >= LATIN && cp <= LATIN + 9) {
      out += String.fromCodePoint(cp - LATIN + ARABIC_INDIC);
    } else if (style === 'latin' && cp >= ARABIC_INDIC && cp <= ARABIC_INDIC + 9) {
      out += String.fromCodePoint(cp - ARABIC_INDIC + LATIN);
    } else if (style === 'latin' && cp >= 0x6f0 && cp <= 0x6f9) {
      out += String.fromCodePoint(cp - 0x6f0 + LATIN);
    } else {
      out += ch;
    }
  }
  return out;
}
