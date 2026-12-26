# The Wasl documentation site

Static site, no framework. Published at https://wasl-docs.pages.dev (Cloudflare Pages, direct upload).

```bash
# from the repository root, build the packages first
npm install && npm run build

cd site
npm install          # esbuild, for the playground bundle only
npm run build        # regenerates the receipt images and assets/playground.js
npm run serve        # http://localhost:8080
```

- `assets/img/*.png` are produced by `build/gen-assets.mjs`, which runs the library and writes the PNGs it renders. Real output, not mockups.
- `assets/playground.js` is `build/playground-entry.ts` bundled for the browser: the playground runs the real `Receipt` builder and the real ESC/POS preview renderer. `build/node-stub.js` stands in for the three Node-only modules the page never reaches.
- `assets/demo.gif` comes from `npx wasl demo`; rebuild with `python3 build/make-gif.py assets/demo.gif` (needs Pillow and the package built).

Deploy (needs a Cloudflare API token with Cloudflare Pages: Edit):

```bash
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... npx wrangler pages deploy . --project-name wasl-docs
```
