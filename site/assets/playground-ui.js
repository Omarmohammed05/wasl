// The playground UI. Everything below runs the real library in the browser:
// Receipt -> encode() -> the same ESC/POS bytes a printer receives -> renderBytes()
// (the virtual printer behind preview()) -> pixels on a canvas.
import { Receipt, renderBytes } from './playground.js';

const $ = (id) => document.getElementById(id);

const PRESETS = {
  restaurant: {
    shop: 'كشري التحرير',
    sub: '٧ شارع طلعت حرب — وسط البلد — ت: 01097860960',
    body: `فاتورة رقم 2047
2026-12-26 13:47
-
كشري وسط | 2 | 35
بصل مقرمش | 1 | 5
حمص باللحمة | 1 | 60
عصير قصب | 2 | 12
-
الإجمالي | 159
ضريبة 14% | 22.26
=
شكرًا لزيارتكم`,
    qr: 'https://invoicing.eta.gov.eg/receipt/3f9a1c2d4e5f60718293a4b5c6d7e8f9',
    width: '58',
    digits: 'latin',
    direction: 'rtl',
  },
  pharmacy: {
    shop: 'صيدلية النور',
    sub: '١٢ شارع الجمهورية — المهندسين — ت: 01156512216',
    body: `إيصال رقم ٨٨١٢
د/ أحمد سمير
-
بنادول إكسترا ٢٤ | 1 | 42
أوجمنتين ١ جم | 2 | 96.5
فيتامين د ٥٠٠٠٠ | 1 | 78
-
تشغيلة: BN-4471 — انتهاء ٢٠٢٧/٠٩
الإجمالي | 216.5
=
يُصرف بوصفة طبية`,
    qr: 'https://invoicing.eta.gov.eg/receipt/8f14e45fceea167a5a36dedd4bea2543',
    width: '58',
    digits: 'arabic',
    direction: 'rtl',
  },
  minimal: {
    shop: 'كافيه النيل',
    sub: 'قهوة سادة',
    body: `-
لاتيه | 1 | 45
كرواسون | 1 | 30
-
الإجمالي | 75`,
    qr: '',
    width: '80',
    digits: 'latin',
    direction: 'rtl',
  },
};

const isNumber = (s) => s !== '' && Number.isFinite(Number(s));

function build() {
  const width = Number($('width').value);
  const digits = $('digits').value;
  const direction = $('direction').value;
  const r = new Receipt({ width, digits, direction });

  const shop = $('shop').value.trim();
  const sub = $('sub').value.trim();
  if (shop) r.header(shop);
  if (sub) r.text(sub, { align: 'center' });
  r.divider('=');

  for (const raw of $('body').value.split('\n')) {
    const line = raw.trim();
    if (!line) { r.blank(1); continue; }
    if (/^=+$/.test(line)) { r.divider('='); continue; }
    if (/^-+$/.test(line)) { r.divider('-'); continue; }
    const cells = line.split('|').map((s) => s.trim());
    if (cells.length === 3 && isNumber(cells[1]) && isNumber(cells[2])) {
      r.item(cells[0], cells[1], Number(cells[2]));
      continue;
    }
    if (cells.length === 2 && isNumber(cells[1])) {
      r.total(cells[0], Number(cells[1]));
      continue;
    }
    r.text(line);
  }

  const qr = $('qr').value.trim();
  if (qr) r.qr(qr, { moduleSize: 4 });
  r.cut();
  return r;
}

function paint(bitmap, scale) {
  const canvas = $('canvas');
  const w = bitmap.width * scale;
  const h = bitmap.height * scale;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(w, h);
  const data = image.data;
  for (let y = 0; y < bitmap.height; y++) {
    for (let x = 0; x < bitmap.width; x++) {
      const on = bitmap.get(x, y);
      for (let dy = 0; dy < scale; dy++) {
        let o = ((y * scale + dy) * w + x * scale) * 4;
        for (let dx = 0; dx < scale; dx++) {
          if (on) {
            data[o] = 17; data[o + 1] = 17; data[o + 2] = 17; data[o + 3] = 255;
          } else {
            data[o] = 255; data[o + 1] = 255; data[o + 2] = 255; data[o + 3] = 255;
          }
          o += 4;
        }
      }
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

let last = null;

function render() {
  try {
    const r = build();
    const bytes = r.encode();
    const bitmap = renderBytes(bytes, { widthDots: r.width, codePage: r.options.codePage });
    const canvas = paint(bitmap, 2);
    last = canvas;
    const head = Array.from(bytes.slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join(' ');
    $('stats').textContent =
      `${r.width} dots · ${bitmap.height} rows · ${bytes.length} bytes of ESC/POS` +
      (r.needsRaster ? ' · raster path' : ' · text path') +
      ` · first bytes ${head}…`;
    $('error').textContent = '';
  } catch (err) {
    $('error').textContent = String(err && err.message ? err.message : err);
  }
}

function applyPreset(name) {
  const preset = PRESETS[name];
  if (!preset) return;
  $('shop').value = preset.shop;
  $('sub').value = preset.sub;
  $('body').value = preset.body;
  $('qr').value = preset.qr;
  $('width').value = preset.width;
  $('digits').value = preset.digits;
  $('direction').value = preset.direction;
  render();
}

let timer;
const schedule = () => {
  clearTimeout(timer);
  timer = setTimeout(render, 90);
};

for (const id of ['shop', 'sub', 'body', 'qr', 'width', 'digits', 'direction']) {
  $(id).addEventListener('input', schedule);
  $(id).addEventListener('change', schedule);
}

for (const button of document.querySelectorAll('[data-preset]')) {
  button.addEventListener('click', () => applyPreset(button.dataset.preset));
}

$('download').addEventListener('click', () => {
  if (!last) return;
  last.toBlob((blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'receipt.png';
    a.click();
    URL.revokeObjectURL(url);
  }, 'image/png');
});

applyPreset('restaurant');
