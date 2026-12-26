# Wasl (وصل)

Arabic-first tools for Egyptian point-of-sale systems. Two packages, no runtime dependencies.

| Package | What it does |
| --- | --- |
| [`wasl-escpos`](packages/escpos) | Renders Arabic receipts to ESC/POS for 58mm and 80mm thermal printers, with a preview that paints the exact bytes it will send. |
| [`wasl-eta`](packages/eta) | Builds, validates, signs and submits Egyptian Tax Authority e-invoices (eInvoicing document version 1.0). |

العربية: [README.ar.md](README.ar.md)

Docs, API reference and a live playground: **https://wasl-docs.pages.dev**

![npx wasl demo](docs/demo.gif)

![80mm receipt](docs/demo-80mm.png)

## Why

Arabic on a thermal printer is usually broken in the same three ways: letters that do not join, lines that read left-to-right when they should read right-to-left, and numbers that end up on the wrong side of the sentence. Most ESC/POS libraries treat Arabic as a character set problem. It is a shaping and bidi problem, and the printer cannot be trusted to solve it.

`wasl-escpos` shapes Arabic itself, orders the text visually, and can render each line as a bitmap so the result is identical on a printer whose firmware has no Arabic at all.

## Install

```bash
npm install wasl-escpos
npm install wasl-eta
```

One command shows what it prints, with no printer and no setup:

```bash
npx wasl demo --out receipt.png
```

Node 18 or newer. Both packages ship ESM with TypeScript types.

## Quickstart: an Arabic receipt

```ts
import { Receipt } from 'wasl-escpos';

const receipt = new Receipt({ width: 80, digits: 'latin' });

receipt.header('مطعم النيل');
receipt.text('فرع المهندسين — ت: 01097860960', { align: 'center' });
receipt.divider('=');
receipt.item('كشري كبير', 2, 45);
receipt.item('عصير مانجو', 1, 35);
receipt.divider('-');
receipt.total('الإجمالي', 125);
receipt.qr('https://invoicing.eta.gov.eg/receipt/8f14e45fceea167a');
receipt.cut();

await receipt.print({ host: '192.168.1.50' }); // raw printing, port 9100
```

Write the preview to a file instead of printing:

```ts
import { writeFileSync } from 'node:fs';
writeFileSync('receipt.png', receipt.preview({ scale: 2 }));
```

Or from the command line:

```bash
npx wasl demo --width 58 --out receipt.png   # a sample receipt
npx wasl render spec.json --out receipt.png  # your own, described as JSON
npx wasl print spec.json --host 192.168.1.50
npx wasl hex spec.json                       # the raw bytes, as hex
```

## What `wasl-escpos` handles

- **Shaping.** Letters are joined into their correct isolated, initial, medial and final forms, with the lam-alef ligature and harakat that do not break a join. The tables come from the Unicode Character Database (`UnicodeData.txt`, `ArabicShaping.txt`), not from a hand-typed list.
- **Direction.** RTL base direction with Latin and number runs kept in their own direction, mirrored brackets, and combining marks that stay attached to their letter.
- **Digits.** Arabic-Indic (٠١٢٣) or Latin (0123), per receipt or per line.
- **Layout.** Columns with their own alignment, word wrapping that never drops a word, dividers, headers, totals.
- **Two rendering paths.** `arabic: 'raster'` draws text into a bitmap and prints it with `GS v 0`, so the output looks the same on every printer. `arabic: 'text'` sends bytes through the printer's own code page (CP1256), which is faster but leaves shaping and direction to the printer's firmware. `auto` picks the raster path as soon as a line contains Arabic.
- **Codes.** QR (model 2, versions 1-15, levels L/M/Q/H), Code 128 (sets B and C), Code 39, EAN-13, all encoded here rather than by the printer.
- **Paper handling.** Cut, cash drawer kick, feeds, and raw byte escape hatches.
- **Preview.** `preview()` runs the produced byte stream through a virtual printer and returns a PNG: raster blocks are copied dot for dot, text commands are drawn on a 12×24 cell grid like printer Font A. What you see is what gets sent.

### Text mode versus raster mode

| | `text` | `raster` |
| --- | --- | --- |
| Speed | Fast, a few hundred bytes | Slower, a few kilobytes per line |
| Arabic correctness | Depends on the printer's firmware | Guaranteed by the library |
| Code pages | CP1256 / CP864 / CP437 | Not used |
| Works on a printer with no Arabic | No | Yes |

If a shop's printers are unknown, start with `raster`. If they are known-good Arabic printers, `text` is cheaper.

## Quickstart: an ETA e-invoice

```ts
import { buildInvoice, signDocument, validateDocument, EtaClient, EtaError } from 'wasl-eta';

const invoice = buildInvoice({
  issuer: {
    id: '10201020102',
    name: 'مطعم النيل',
    address: { branchId: '0', country: 'EG', governate: 'Giza', regionCity: 'Dokki', street: '15 Shahab St', buildingNumber: '15' },
  },
  receiver: { id: '20000000001', name: 'Walk-in customer', type: 'P' },
  taxpayerActivityCode: '5610',
  internalId: 'INV-1042',
  lines: [
    { description: 'كشري كبير', itemCode: 'EG-0001', quantity: 2, unitPrice: 45 },
    { description: 'عصير مانجو', itemCode: 'EG-0002', quantity: 1, unitPrice: 35, discount: 10 },
  ],
});

const issues = validateDocument(invoice);
if (issues.length > 0) throw new Error(JSON.stringify(issues));

// Plug in the eSeal certificate: an HSM, a signing service, or your own CAdES-BES signer.
const signed = await signDocument(invoice, {
  sign: async (digest) => signWithYourToken(digest),
});

const client = new EtaClient({
  environment: 'preprod', // or 'production'
  clientId: process.env.ETA_CLIENT_ID!,
  clientSecret: process.env.ETA_CLIENT_SECRET!,
});

const result = await client.submit([signed]);
console.log(result.submissionId, result.acceptedDocuments?.[0]?.uuid);

const status = await client.getSubmission(result.submissionId);
```

`wasl-eta` covers what the ETA documentation actually specifies:

- **Documents.** Invoice v1.0 fields, with line and document totals calculated per ETA's validation equations (sales total, discount, net, per-line tax, tax totals, `totalAmount` minus extra discount).
- **Canonical form.** ETA's serialization algorithm from "Document Serialization Approach": upper-cased property names, values quoted as-is, array names repeated per element, no separators. Amounts keep their exact text (`45.00000` stays `45.00000`) because that text is what gets hashed and signed.
- **Signature.** SHA-256 over the canonical form, with the `signatures` block excluded, handed to your `Signer` and embedded as base64 CAdES-BES. The library never holds a private key.
- **Submission.** `POST /api/v1/documentsubmissions` on the invoicing host, with tokens from `POST /connect/token` on the identity host (OAuth2 client credentials, optional `onbehalfof` for intermediaries), cached until they expire.
- **Reading back.** Submission status, document details, the stored document, and the ETA-generated PDF.
- **Errors.** `EtaError` with the HTTP status, ETA's error code, details and raw body.

## Verification: what is tested, and what is not

Everything below was run in CI on Linux, macOS and Windows, Node 18/20/22.

Tested, with the reference implementation as the oracle:

- **Shaping** matches `arabic_reshaper` for 21 Arabic strings, including the lam-alef ligature in all four alef variants and harakat inside a joining context.
- **Visual order** matches `python-bidi` for the same strings (combining marks are compared separately, because wasl keeps a mark on its own letter where python-bidi reverses character by character).
- **QR matrices** match `python-qrcode` bit for bit across seven cases, including Arabic UTF-8 payloads and a version 7 symbol with version information.
- **Barcodes** match `python-barcode`: Code 128 set B and C, and EAN-13 including the check digit.
- **The raster path** round-trips through the preview dot for dot, and the ESC/POS byte stream is asserted at the byte level (init, code page, cut, `GS v 0` headers).
- **ETA documents** are checked against the arithmetic rules in the SDK's "Document validation rules" page, the canonical form against the rules in "Document Serialization Approach", and the client against a local mock of the identity and invoicing hosts (token request, bearer submission, body shape, error mapping, token caching).

**Not tested:** the output has never been printed on real thermal hardware. There was no 58mm or 80mm printer available, so nothing here is verified on paper: Arabic glyph rendering on a physical print head, alignment on a real 384/576-dot line, paper cutting, the cash drawer kick, or how a particular printer's firmware behaves in `text` mode. The library is verified against reference implementations, byte-level tests and a virtual printer, which is a different thing from a printer in a shop. Try `wasl demo` on the actual hardware before you rely on it, and treat the `text` path as printer-specific until you have.

Also not implemented: QR numeric and alphanumeric modes (wasl always uses byte mode, which is valid but slightly larger), Code 128 code-set switching inside a mixed string (a digit run inside letters stays in set B), and ETA credit-note references (the document type is supported, the reference block is not built for you).

## Development

```bash
npm install
npm run build
npm test
```

The generated data files are committed, so a build needs no network:

- `packages/escpos/src/arabic/unicode-data.ts` — from the Unicode Character Database, regenerate with `node scripts/gen-unicode-data.mjs data/ucd`.
- `packages/escpos/src/font/atlas.ts` — glyph bitmaps from DejaVu Sans Mono and Noto Naskh Arabic, regenerate with `python3 scripts/gen-font-atlas.py`.
- `packages/escpos/src/qr-tables.ts`, `barcode-tables.ts`, `codepages.ts` — standard tables.
- `packages/escpos/test/fixtures/*.json` — expected output from the reference libraries, regenerate with `python3 scripts/gen-fixtures.py`.

## License

MIT. The bundled font data is DejaVu Sans Mono (Bitstream Vera license) and Noto Naskh Arabic (SIL Open Font License 1.1).
