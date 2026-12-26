// Runs the compiled tests with a file list instead of a glob, so it works on
// every Node version the CI matrix covers (Node's own --test glob support only
// arrived in 21).
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const dir = process.argv[2] ?? 'dist/test';
const files = readdirSync(dir)
  .filter((name) => name.endsWith('.test.js'))
  .sort()
  .map((name) => `${dir}/${name}`);

if (files.length === 0) {
  console.error(`No tests found in ${dir}`);
  process.exit(1);
}

const result = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
process.exit(result.status ?? 1);
