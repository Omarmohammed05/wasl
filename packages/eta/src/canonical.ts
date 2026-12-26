import { Dec } from './amount.js';

/**
 * ETA's canonical form, as described in "Document Serialization Approach".
 *
 * The rules, verbatim from the SDK documentation:
 *  - every property name is written in upper case, in double quotes;
 *  - every simple value is written as-is inside double quotes (so `0.0` stays
 *    `0.0` and never becomes `0`);
 *  - an array is prefixed with its property name, and each element is preceded
 *    by the property name again (JSON, where elements have no names);
 *  - nothing separates the pieces: no spaces, no commas, no newlines.
 *
 * The result is UTF-8 encoded and hashed with SHA-256 to produce the digest
 * that gets signed.
 */
export function canonicalize(value: unknown): string {
  if (value instanceof Dec) return quote(value.toCanonical());
  if (Array.isArray(value)) {
    // An array only reaches here at the root, where it has no property name.
    return value.map((item) => canonicalize(item)).join('');
  }
  if (value !== null && typeof value === 'object') {
    let out = '';
    for (const [name, child] of Object.entries(value as Record<string, unknown>)) {
      if (child === undefined || child === null) continue;
      const key = quote(name.toUpperCase());
      if (Array.isArray(child)) {
        out += key;
        for (const element of child) out += key + canonicalize(element);
      } else {
        out += key + canonicalize(child);
      }
    }
    return out;
  }
  return quote(simpleText(value));
}

/** Canonical form of a document, leaving out the signature block that is being created. */
export function canonicalizeDocument(document: object, options: { excludeSignatures?: boolean } = {}): string {
  const exclude = options.excludeSignatures ?? true;
  if (!exclude) return canonicalize(document);
  const copy: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(document as Record<string, unknown>)) {
    if (key === 'signatures') continue;
    copy[key] = value;
  }
  return canonicalize(copy);
}

function simpleText(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return String(value);
  return String(value);
}

const quote = (text: string): string => `"${text}"`;

/**
 * JSON text for a document, written by hand so the exact amount text survives
 * (JSON.stringify would turn `Dec` into a number and lose trailing zeros).
 */
export function toJsonText(value: unknown, indent = 0): string {
  const pad = '  '.repeat(indent);
  const padInner = '  '.repeat(indent + 1);
  if (value instanceof Dec) return value.toCanonical();
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    const items = value.map((item) => padInner + toJsonText(item, indent + 1));
    return `[\n${items.join(',\n')}\n${pad}]`;
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(
      ([, child]) => child !== undefined && child !== null,
    );
    if (entries.length === 0) return '{}';
    const body = entries.map(
      ([key, child]) => `${padInner}${JSON.stringify(key)}: ${toJsonText(child, indent + 1)}`,
    );
    return `{\n${body.join(',\n')}\n${pad}}`;
  }
  return JSON.stringify(value);
}
