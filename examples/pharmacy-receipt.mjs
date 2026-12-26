// A pharmacy receipt at 58mm with Arabic-Indic digits and a batch number.
//
//   node examples/pharmacy-receipt.mjs                    -> pharmacy-58mm.png
//   node examples/pharmacy-receipt.mjs --host 192.168.1.50 -> prints
import { writeFileSync } from 'node:fs';
import { Receipt } from 'wasl-escpos';

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : fallback;
};

const receipt = new Receipt({ width: 58, digits: 'arabic', direction: 'rtl' });

receipt.header('صيدلية النور');
receipt.text('١٢ شارع الجمهورية — المهندسين', { align: 'center' });
receipt.text('ت: 01156512216', { align: 'center' });
receipt.divider('=');
receipt.text('إيصال رقم ٨٨١٢', { align: 'right' });
receipt.text('د/ أحمد سمير', { align: 'right' });
receipt.divider('-');
receipt.item('بنادول إكسترا ٢٤', 1, 42);
receipt.item('أوجمنتين ١ جم', 2, 96.5);
receipt.item('فيتامين د ٥٠٠٠٠', 1, 78);
receipt.divider('-');
receipt.text('تشغيلة: BN-4471 — انتهاء ٢٠٢٧/٠٩');
receipt.total('الإجمالي', 216.5);
receipt.text('يُصرف بوصفة طبية', { align: 'center' });
receipt.qr('https://invoicing.eta.gov.eg/receipt/8f14e45fceea167a5a36dedd4bea2543', { moduleSize: 4 });
receipt.cut();

const host = flag('host');
if (host) {
  await receipt.print({ host });
  console.log(`Sent to ${host}`);
} else {
  const out = flag('out', 'pharmacy-58mm.png');
  writeFileSync(out, receipt.preview({ scale: 2 }));
  console.log(`Wrote ${out}`);
}
