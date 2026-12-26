#!/usr/bin/env node
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Receipt, type ReceiptOptions } from './receipt.js';
import { demoReceipt } from './demo.js';
import type { BarcodeKind } from './barcode.js';
import type { EcLevel } from './qr.js';

interface Spec extends ReceiptOptions {
  blocks: Block[];
}

type Block =
  | { type: 'header'; text: string; align?: 'left' | 'center' | 'right' }
  | { type: 'text'; text: string; align?: 'left' | 'center' | 'right'; bold?: boolean; zoom?: number }
  | { type: 'columns'; cells: { text: string; width?: number; align?: 'left' | 'center' | 'right'; bold?: boolean }[] }
  | { type: 'divider'; char?: string }
  | { type: 'qr'; data: string; moduleSize?: number; ecLevel?: EcLevel }
  | { type: 'barcode'; kind: BarcodeKind; data: string; height?: number }
  | { type: 'blank'; lines?: number }
  | { type: 'cut'; partial?: boolean }
  | { type: 'drawer'; pin?: 0 | 1 };

function build(spec: Spec): Receipt {
  const r = new Receipt(spec);
  for (const block of spec.blocks ?? []) {
    switch (block.type) {
      case 'header': r.header(block.text, { align: block.align }); break;
      case 'text': r.text(block.text, { align: block.align, bold: block.bold, zoom: block.zoom }); break;
      case 'columns': r.columns(block.cells); break;
      case 'divider': r.divider(block.char); break;
      case 'qr': r.qr(block.data, { moduleSize: block.moduleSize, ecLevel: block.ecLevel }); break;
      case 'barcode': r.barcode(block.kind, block.data, { height: block.height }); break;
      case 'blank': r.blank(block.lines ?? 1); break;
      case 'cut': r.cut(block.partial); break;
      case 'drawer': r.drawer(block.pin ?? 0); break;
      default: throw new Error(`Unknown block type: ${(block as { type: string }).type}`);
    }
  }
  return r;
}

function usage(): never {
  console.log(`wasl — Arabic-first ESC/POS receipts

  wasl demo [--out receipt.png] [--scale 2] [--width 58|80]
  wasl render <spec.json> [--out receipt.png] [--scale 2]
  wasl print <spec.json> --host 192.168.1.50 [--port 9100]
  wasl print <spec.json> --path /dev/usb/lp0
  wasl hex <spec.json>            # print the raw ESC/POS bytes as hex`);
  process.exit(0);
}

// `npx wasl` and the `node_modules/.bin` shim reach this file through a symlink,
// so compare the resolved real path, not the path the process was started with.
const entry = ((): string | undefined => {
  const arg = process.argv[1];
  if (arg === undefined) return undefined;
  try {
    return realpathSync(arg);
  } catch {
    return arg;
  }
})();
const isMain = entry !== undefined && import.meta.url === pathToFileURL(entry).href;
const args = process.argv.slice(2);
const command = args[0];
const flag = (name: string, fallback?: string): string | undefined => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : fallback;
};

const loadSpec = (): Spec => {
  const file = args[1];
  if (!file || file.startsWith('--')) {
    console.error('Missing spec file');
    process.exit(2);
  }
  return JSON.parse(readFileSync(file, 'utf8')) as Spec;
};

if (isMain) void run();

async function run(): Promise<void> {
if (!command || command === 'help' || command === '--help') usage();

if (command === 'demo') {
  const width = Number(flag('width', '80'));
  const r = demoReceipt(width);
  const out = flag('out', 'receipt.png') as string;
  writeFileSync(out, r.preview({ scale: Number(flag('scale', '2')) }));
  console.log(`Wrote ${out} (${r.width} dots wide)`);
} else if (command === 'render') {
  const r = build(loadSpec());
  const out = flag('out', 'receipt.png') as string;
  writeFileSync(out, r.preview({ scale: Number(flag('scale', '2')) }));
  console.log(`Wrote ${out}`);
} else if (command === 'print') {
  const r = build(loadSpec());
  const host = flag('host');
  const path = flag('path');
  if (host) await r.print({ host, port: Number(flag('port', '9100')) });
  else if (path) await r.print({ path });
  else {
    console.error('Pass --host <ip> or --path <device>');
    process.exit(2);
  }
  console.log('Sent to printer');
} else if (command === 'hex') {
  const r = build(loadSpec());
  const bytes = r.encode();
  console.log(Buffer.from(bytes).toString('hex').replace(/(.{64})/g, '$1\n'));
} else {
  usage();
}
}
