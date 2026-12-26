// Generates the receipt images used on the docs site.
// Every PNG here comes from the published library: Receipt -> ESC/POS bytes ->
// preview renderer -> PNG. No image editor, no mockups.
import { mkdirSync, writeFileSync } from 'node:fs';
import { Receipt } from '../../packages/escpos/dist/src/index.js';
import { demoReceipt } from '../../packages/escpos/dist/src/demo.js';

const OUT = new URL('../site/assets/img/', import.meta.url);
mkdirSync(OUT, { recursive: true });

const write = (name, receipt, opts = {}) => {
  const png = receipt.preview({ scale: 2, ...opts });
  writeFileSync(new URL(name, OUT), png);
  console.log(`${name}  ${receipt.width} dots  ${png.length} bytes`);
};

// The library's own demo receipt, at both common roll widths.
write('demo-80.png', demoReceipt(80));
write('demo-58.png', demoReceipt(58));

// A small restaurant bill, 58mm, Latin digits.
const restaurant = new Receipt({ width: 58, digits: 'latin', direction: 'rtl' });
restaurant.header('كشري التحرير');
restaurant.text('٧ شارع طلعت حرب — وسط البلد', { align: 'center' });
restaurant.text('ت: 01097860960', { align: 'center' });
restaurant.divider('=');
restaurant.text('فاتورة ٢٠٤٧', { align: 'right' });
restaurant.text('٢٠٢٦-١٢-٢٦ ١٣:٤٧', { align: 'right' });
restaurant.divider('-');
restaurant.item('كشري وسط', 2, 35);
restaurant.item('بصل مقرمش', 1, 5);
restaurant.item('حمص باللحمة', 1, 60);
restaurant.item('عصير قصب', 2, 12);
restaurant.divider('-');
restaurant.total('الإجمالي', 159);
restaurant.total('ضريبة 14%', 22.26);
restaurant.divider('=');
restaurant.text('الفاتورة الإلكترونية', { align: 'center', bold: true });
restaurant.qr('https://invoicing.eta.gov.eg/receipt/3f9a1c2d4e5f60718293a4b5c6d7e8f9', { moduleSize: 4 });
restaurant.blank(1);
restaurant.cut();
write('restaurant-58.png', restaurant);

// A pharmacy receipt: Arabic-Indic digits, batch numbers, 58mm.
const pharmacy = new Receipt({ width: 58, digits: 'arabic', direction: 'rtl' });
pharmacy.header('صيدلية النور');
pharmacy.text('١٢ شارع الجمهورية — المهندسين', { align: 'center' });
pharmacy.text('ت: 01156512216', { align: 'center' });
pharmacy.divider('=');
pharmacy.text('إيصال رقم ٨٨١٢', { align: 'right' });
pharmacy.text('د/ أحمد سمير', { align: 'right' });
pharmacy.divider('-');
pharmacy.item('بنادول إكسترا ٢٤', 1, 42);
pharmacy.item('أوجمنتين ١ جم', 2, 96.5);
pharmacy.item('فيتامين د ٥٠٠٠٠', 1, 78);
pharmacy.divider('-');
pharmacy.text('تشغيلة: BN-4471 — انتهاء ٢٠٢٧/٠٩', { align: 'left' });
pharmacy.total('الإجمالي', 216.5);
pharmacy.text('يُصرف بوصفة طبية', { align: 'center' });
pharmacy.qr('https://invoicing.eta.gov.eg/receipt/8f14e45fceea167a5a36dedd4bea2543', { moduleSize: 4 });
pharmacy.blank(1);
pharmacy.cut();
write('pharmacy-58.png', pharmacy);
