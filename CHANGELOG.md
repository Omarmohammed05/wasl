# Changelog

All notable changes to this project. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and both packages follow [semantic versioning](https://semver.org/).

## [0.1.1] - 2026-12-26

### `wasl-escpos`

- Fixed `npx wasl demo` doing nothing when the package is installed from npm: the CLI compared the path the process started with instead of the resolved real path, so the `node_modules/.bin` shim never ran a command.
- Added the `direction: 'rtl' | 'ltr'` receipt option. `rtl` draws the first column on the right and flips each column's alignment, so an Arabic bill prints its item names on the right and its amounts on the left. Default stays `ltr`.
- The demo receipt now uses `direction: 'rtl'`.

### Repository

- `npm ci` works again: the lock file was missing the `wasl-eta` workspace.
- New `examples/pharmacy-receipt.mjs`.

## [0.1.0] - 2026-12-26

First release.

### `wasl-escpos`

- Arabic shaping from the Unicode Character Database: joining forms, lam-alef ligatures in all four alef variants, harakat that do not break a join.
- Bidi reordering for RTL base direction with Latin and number runs, mirrored brackets, and marks kept on their base letter.
- Arabic-Indic and Latin digits, per receipt or per line.
- Receipt builder: headers, text, columns, item and total rows, dividers, wrapping, alignment, 58mm and 80mm paper.
- Two print paths: raster (`GS v 0`, identical on every printer) and text (CP1256/CP864/CP437), with `auto` selection.
- QR (model 2, versions 1-15, L/M/Q/H), Code 128 B/C, Code 39 and EAN-13 encoded in the library.
- Cut, drawer kick, feeds and raw byte escape hatches.
- `preview()` renders the produced ESC/POS bytes through a virtual printer to a PNG.
- CLI: `wasl demo`, `render`, `print`, `hex`.

### `wasl-eta`

- Invoice v1.0 document builder with ETA's arithmetic (line totals, discounts, VAT, tax totals, extra discount).
- Canonical form per ETA's Document Serialization Approach, with amount text preserved through to the signature.
- SHA-256 digest and pluggable CAdES-BES `Signer`.
- `EtaClient`: OAuth2 client credentials, cached tokens, document submission, submission status, document details, stored document and PDF, typed `EtaError`.
- `validateDocument` for required fields, future dates and arithmetic consistency.

### Not included yet

- QR numeric and alphanumeric modes (byte mode only).
- Code 128 code-set switching inside mixed strings.
- ETA credit-note reference blocks.
- Verified output on physical printers: none of this has been printed on real hardware.
