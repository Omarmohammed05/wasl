# wasl-escpos

Arabic-first receipt renderer for ESC/POS thermal printers (58mm and 80mm).

```ts
import { Receipt } from 'wasl-escpos';

const receipt = new Receipt({ width: 80 });
receipt.header('مطعم النيل');
receipt.item('كشري كبير', 2, 45);
receipt.total('الإجمالي', 90);
receipt.qr('https://invoicing.eta.gov.eg/receipt/8f14e45fceea167a');
receipt.cut();

await receipt.print({ host: '192.168.1.50' });   // or receipt.preview() for a PNG
```

Arabic is shaped (joining forms, lam-alef, harakat), reordered right-to-left with Latin and number runs kept intact, and can be printed as a bitmap so the result is identical on printers with no Arabic firmware. Also included: QR, Code 128, Code 39, EAN-13, cut, drawer kick, and a preview that renders the exact bytes it will send.

Full documentation, the tested/not-tested list, and the ETA package: see the [repository README](../../README.md) ([العربية](../../README.ar.md)).

MIT.
