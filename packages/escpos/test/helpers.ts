import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

/** Reads a fixture from test/fixtures (works from src/ and from dist/test/). */
export function fixture<T>(name: string): T {
  for (const base of [join(here, 'fixtures'), join(here, '../../test/fixtures')]) {
    try {
      return JSON.parse(readFileSync(join(base, name), 'utf8')) as T;
    } catch {
      continue;
    }
  }
  throw new Error(`fixture ${name} not found`);
}

export const hex = (bytes: Uint8Array | number[]): string =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(' ');
