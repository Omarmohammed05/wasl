// Prints an Arabic receipt on a network thermal printer, or writes a preview
// when no printer is given.
//
//   node examples/basic-receipt.mjs                        -> receipt-80mm.png
//   node examples/basic-receipt.mjs --width 58             -> receipt-58mm.png
//   node examples/basic-receipt.mjs --host 192.168.1.50    -> prints
import { writeFileSync } from 'node:fs';
import { Receipt } from 'wasl-escpos';

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : fallback;
};

const width = Number(flag('width', '80'));
const host = flag('host');

const receipt = new Receipt({ width, digits: 'latin', direction: 'rtl' });

receipt.header('مطعم النيل');
receipt.text('فرع المهندسين — ١٥ شارع شهاب', { align: 'center' });
receipt.text('ت: 01097860960', { align: 'center' });
receipt.divider('=');
receipt.text('فاتورة رقم 1042', { align: 'right' });
receipt.text('2026-12-26 13:04', { align: 'right' });
receipt.divider('-');
receipt.item('كشري كبير', 2, 45);
receipt.item('بصل مقرمش', 1, 10);
receipt.item('عصير مانجو', 2, 35);
receipt.divider('-');
receipt.total('الإجمالي', 165);
receipt.total('الضريبة 14%', 23.1);
receipt.divider('=');
receipt.text('شكرًا لزيارتكم — نتشرف بخدمتكم', { align: 'center' });
receipt.qr('https://invoicing.eta.gov.eg/receipt/8f14e45fceea167a');
receipt.barcode('code128', '1042-20261226');
receipt.cut();

if (host) {
  await receipt.print({ host });
  console.log(`Sent ${receipt.encode().length} bytes to ${host}`);
} else {
  const out = `receipt-${width}mm.png`;
  writeFileSync(out, receipt.preview({ scale: 2 }));
  console.log(`Wrote ${out}`);
}
