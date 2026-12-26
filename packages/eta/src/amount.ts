/**
 * A decimal that keeps the exact text that will be sent to ETA.
 *
 * ETA signs the document text itself: a value written `45.00` must be signed as
 * `45.00`, not as `45`. JavaScript numbers lose that formatting, so amounts are
 * carried as fixed-point text from the builder all the way to the signature.
 */
export class Dec {
  readonly text: string;

  private constructor(text: string) {
    this.text = text;
  }

  /** Builds a decimal with a fixed number of fraction digits, rounding half up. */
  static of(value: number | string, places = 5): Dec {
    if (typeof value === 'string') {
      const parsed = Number(value);
      if (!Number.isFinite(parsed)) throw new Error(`Not a number: ${value}`);
      return Dec.of(parsed, places);
    }
    if (!Number.isFinite(value)) throw new Error(`Not a number: ${value}`);
    return new Dec(roundHalfUp(value, places).toFixed(places));
  }

  /**
   * Keeps the caller's exact text, so a value typed as `0.0` is signed as
   * `0.0`. Use this when the amount comes from a system that already formats it.
   */
  static fromText(text: string): Dec {
    if (!/^-?\d+(\.\d+)?$/.test(text)) throw new Error(`Not a decimal: ${text}`);
    return new Dec(text);
  }

  static zero(places = 5): Dec {
    return Dec.of(0, places);
  }

  toNumber(): number {
    return Number(this.text);
  }

  plus(other: Dec, places = 5): Dec {
    return Dec.of(this.toNumber() + other.toNumber(), places);
  }

  minus(other: Dec, places = 5): Dec {
    return Dec.of(this.toNumber() - other.toNumber(), places);
  }

  times(factor: number, places = 5): Dec {
    return Dec.of(this.toNumber() * factor, places);
  }

  /** The text as JSON will carry it: a bare number, not a string. */
  toJSON(): number {
    return this.toNumber();
  }

  /** The text as the canonical form carries it, inside quotes. */
  toCanonical(): string {
    return this.text;
  }

  toString(): string {
    return this.text;
  }
}

function roundHalfUp(value: number, places: number): number {
  const factor = 10 ** places;
  const scaled = value * factor;
  // Nudge for binary floating point before rounding (0.145 * 100 = 14.499999999999998).
  const nudged = Math.round(scaled + Number.EPSILON * Math.abs(scaled) * 10);
  return nudged / factor;
}

/** Formats an amount the way ETA examples do: five fraction digits. */
export const amount = (value: number | string): Dec => Dec.of(value, 5);
