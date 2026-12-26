import * as esbuild from 'esbuild';

const here = (p) => new URL(p, import.meta.url).pathname;
const stub = here('./node-stub.js');

await esbuild.build({
  entryPoints: [here('./playground-entry.ts')],
  bundle: true,
  format: 'esm',
  target: 'es2020',
  minify: true,
  outfile: here('../assets/playground.js'),
  plugins: [
    {
      name: 'node-builtins-to-stub',
      setup(build) {
        build.onResolve({ filter: /^node:/ }, () => ({ path: stub }));
      },
    },
  ],
});
console.log('built site/assets/playground.js');
