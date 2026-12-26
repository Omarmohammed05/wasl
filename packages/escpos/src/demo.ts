import { Receipt } from './receipt.js';

/** A small realistic receipt used by `wasl demo` and the README screenshots. */
export function demoReceipt(width = 80): Receipt {
  const r = new Receipt({ width, digits: 'latin', direction: 'rtl' });
  r.header('مطعم النيل');
  r.text('فرع المهندسين — ١٥ شارع شهاب', { align: 'center' });
  r.text('ت: 01097860960', { align: 'center' });
  r.divider('=');
  r.text('فاتورة رقم 1042', { align: 'right' });
  r.text('2026-12-26 13:04', { align: 'right' });
  r.divider('-');
  r.item('كشري كبير', 2, 45);
  r.item('بصل مقرمش', 1, 10);
  r.item('عصير مانجو', 2, 35);
  r.divider('-');
  r.total('الإجمالي', 165);
  r.total('الضريبة 14%', 23.1);
  r.divider('=');
  r.text('شكرًا لزيارتكم — نتشرف بخدمتكم', { align: 'center' });
  r.qr('https://invoicing.eta.gov.eg/receipt/8f14e45fceea167a', { moduleSize: 4 });
  r.barcode('code128', '1042-20261226', { height: 50 });
  r.blank(1);
  r.cut();
  return r;
}
