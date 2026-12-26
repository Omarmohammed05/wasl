import { Bitmap, FONT } from './render/bitmap.js';
import { bitmapToPng, type PngOptions } from './render/png.js';
import { measureText } from './render/text.js';
import { hasArabic } from './arabic/shape.js';
import { convertDigits, type DigitStyle } from './arabic/digits.js';
import { encodeString, CODEPAGE_NUMBER, type CodePageName } from './codepage.js';
import { encodeQr, type EcLevel } from './qr.js';
import { encodeBarcode, type BarcodeKind } from './barcode.js';
import { drawLine, drawColumns, drawDivider, type Align, type Column } from './layout.js';
import type { TextStyle } from './render/text.js';
import * as cmd from './escpos.js';
import { printBytes, type PrintTarget } from './transport.js';
import { renderBytes } from './preview.js';

export type ArabicMode = 'raster' | 'text' | 'auto';

export interface ReceiptOptions {
  /** Paper width in millimetres: 58 or 80 are the common Egyptian thermal rolls. */
  width?: number;
  /** Dots per line; overrides `width` when given (58mm = 384, 80mm = 576). */
  dots?: number;
  /** How Arabic is printed. `raster` always looks right; `text` is faster but trusts the printer. */
  arabic?: ArabicMode;
  /** Code page used in text mode. */
  codePage?: CodePageName;
  /** Arabic-Indic or Latin digits. */
  digits?: DigitStyle;
  /** Side margin in dots. */
  margin?: number;
  /** Lines fed before the cut. */
  feedLines?: number;
  /** Cut the paper at the end of the receipt. Default false. */
  autoCut?: boolean;
  /**
   * Reading direction of column rows. `rtl` draws the first column on the right,
   * which is where an Arabic bill puts the item name. Default `ltr`.
   */
  direction?: 'ltr' | 'rtl';
}

export interface TextOptions extends TextStyle {
  align?: Align;
}

interface Ops {
  text: { text: string; opts: TextOptions };
  columns: { cells: Column[]; opts: TextOptions };
  divider: { char: string; opts: TextOptions };
  qr: { data: string; moduleSize: number; ecLevel: EcLevel; align: Align };
  barcode: { kind: BarcodeKind; data: string; height: number; moduleWidth: number; showText: boolean; align: Align };
  image: { bitmap: Bitmap; align: Align };
  feed: { lines: number };
  cut: { partial: boolean };
  drawer: { pin: 0 | 1 };
  raw: { bytes: number[] };
}

type Op = { [K in keyof Ops]: { t: K } & Ops[K] }[keyof Ops];

const DOTS_BY_WIDTH: Record<number, number> = { 58: 384, 80: 576, 76: 512, 72: 512, 110: 832, 112: 832 };

/** A receipt being built: chain calls, then `encode()`, `preview()` or `print()`. */
export class Receipt {
  private readonly ops: Op[] = [];
  readonly options: Required<Omit<ReceiptOptions, 'dots'>> & { dots: number };
  private readonly widthDots: number;

  constructor(options: ReceiptOptions = {}) {
    const width = options.width ?? 80;
    const dots = options.dots ?? DOTS_BY_WIDTH[width] ?? 576;
    this.widthDots = dots;
    this.options = {
      width,
      dots,
      arabic: options.arabic ?? 'auto',
      codePage: options.codePage ?? 'cp1256',
      digits: options.digits ?? 'latin',
      margin: options.margin ?? 8,
      feedLines: options.feedLines ?? 3,
      autoCut: options.autoCut ?? false,
      direction: options.direction ?? 'ltr',
    };
  }

  /** Dots per line for this receipt. */
  get width(): number {
    return this.widthDots;
  }

  text(text: string, opts: TextOptions = {}): this {
    this.ops.push({ t: 'text', text, opts });
    return this;
  }

  /** Centred, bold, double-size text — a shop or invoice name. */
  header(text: string, opts: TextOptions = {}): this {
    this.ops.push({ t: 'text', text, opts: { align: 'center', bold: true, zoom: 2, ...opts } });
    return this;
  }

  /** A row of columns; each column takes a share of the line and its own alignment. */
  columns(cells: (string | Column)[], opts: TextOptions = {}): this {
    const normalised: Column[] = cells.map((c) => (typeof c === 'string' ? { text: c } : c));
    this.ops.push({ t: 'columns', cells: this.ordered(normalised), opts });
    return this;
  }

  /**
   * In an RTL receipt the first cell belongs on the right, and each cell is
   * aligned towards the reading edge it started on.
   */
  private ordered(cells: Column[]): Column[] {
    if (this.options.direction !== 'rtl') return cells;
    const flip = (a: Align | undefined): Align => (a === 'left' ? 'right' : a === 'right' ? 'left' : a ?? 'right');
    return cells.map((c) => ({ ...c, align: flip(c.align) })).reverse();
  }

  /** Name, quantity and line total — the usual receipt item row. */
  item(name: string, qty: number | string, total: number | string, opts: TextOptions = {}): this {
    return this.columns(
      [
        { text: name, width: 6 },
        { text: String(qty), width: 1, align: 'center' },
        { text: formatMoney(total), width: 2, align: 'right' },
      ],
      opts,
    );
  }

  /** Label and amount, right aligned. */
  total(label: string, value: number | string, opts: TextOptions = {}): this {
    return this.columns(
      [
        { text: label, width: 3, bold: true },
        { text: formatMoney(value), width: 2, align: 'right', bold: true },
      ],
      opts,
    );
  }

  divider(char = '-'): this {
    this.ops.push({ t: 'divider', char, opts: {} });
    return this;
  }

  blank(lines = 1): this {
    this.ops.push({ t: 'feed', lines });
    return this;
  }

  feed(lines: number): this {
    this.ops.push({ t: 'feed', lines });
    return this;
  }

  qr(data: string, opts: { moduleSize?: number; ecLevel?: EcLevel; align?: Align } = {}): this {
    this.ops.push({
      t: 'qr',
      data,
      moduleSize: opts.moduleSize ?? 4,
      ecLevel: opts.ecLevel ?? 'M',
      align: opts.align ?? 'center',
    });
    return this;
  }

  barcode(
    kind: BarcodeKind,
    data: string,
    opts: { height?: number; moduleWidth?: number; showText?: boolean; align?: Align } = {},
  ): this {
    this.ops.push({
      t: 'barcode',
      kind,
      data,
      height: opts.height ?? 60,
      moduleWidth: opts.moduleWidth ?? 2,
      showText: opts.showText ?? true,
      align: opts.align ?? 'center',
    });
    return this;
  }

  image(bitmap: Bitmap, opts: { align?: Align } = {}): this {
    this.ops.push({ t: 'image', bitmap, align: opts.align ?? 'center' });
    return this;
  }

  cut(partial = false): this {
    this.ops.push({ t: 'cut', partial });
    return this;
  }

  drawer(pin: 0 | 1 = 0): this {
    this.ops.push({ t: 'drawer', pin });
    return this;
  }

  /** Escape hatch: raw ESC/POS bytes, flushed in order with everything else. */
  raw(bytes: number[] | Uint8Array): this {
    this.ops.push({ t: 'raw', bytes: Array.from(bytes) });
    return this;
  }

  /** True when any text in the receipt needs the raster path. */
  get needsRaster(): boolean {
    if (this.options.arabic === 'raster') return true;
    if (this.options.arabic === 'text') return false;
    return this.ops.some((op) => {
      if (op.t === 'text') return hasArabic(op.text);
      if (op.t === 'columns') return op.cells.some((c) => hasArabic(c.text));
      if (op.t === 'divider') return hasArabic(op.char);
      return false;
    });
  }

  /** Renders the receipt to ESC/POS bytes. */
  encode(): Uint8Array {
    return this.needsRaster ? this.encodeRaster() : this.encodeText();
  }

  /** Renders the same bytes through a virtual printer and returns a PNG. */
  preview(opts: PngOptions = {}): Uint8Array {
    const bm = renderBytes(this.encode(), { widthDots: this.widthDots, codePage: this.options.codePage });
    return bitmapToPng(bm, opts);
  }

  /** Sends the receipt to a printer. */
  async print(target: PrintTarget): Promise<void> {
    await printBytes(this.encode(), target);
  }

  private encodeText(): Uint8Array {
    const out: number[] = [...cmd.init(), ...cmd.selectCodePage(CODEPAGE_NUMBER[this.options.codePage])];
    const charWidth = 12;
    const columns = Math.floor((this.widthDots - this.options.margin * 2) / charWidth);
    const emit = (text: string, opts: TextOptions) => {
      const prepared = convertDigits(text, opts.digits ?? this.options.digits);
      out.push(...cmd.align(opts.align ?? 'left'));
      out.push(...cmd.bold(opts.bold ?? false));
      out.push(...cmd.underline(opts.underline ?? false));
      const zoom = Math.max(1, opts.zoom ?? 1);
      out.push(...cmd.textSize(zoom, zoom));
      const { bytes, unmapped } = encodeString(this.options.codePage, prepared);
      if (unmapped.length > 0) {
        throw new Error(
          `Code page ${this.options.codePage} cannot encode ${unmapped
            .map((cp) => `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`)
            .join(', ')} — use arabic: 'raster' for these characters`,
        );
      }
      out.push(...bytes, cmd.LF);
    };

    for (const op of this.ops) {
      switch (op.t) {
        case 'text':
          emit(op.text, op.opts);
          break;
        case 'columns': {
          const shares = op.cells.reduce((n, c) => n + (c.width ?? 1), 0) || 1;
          const widths = op.cells.map((c) => Math.max(1, Math.round((columns * (c.width ?? 1)) / shares)));
          const parts = op.cells.map((c, i) => {
            const text = convertDigits(c.text, op.opts.digits ?? this.options.digits);
            const w = widths[i];
            if (text.length >= w) return text.slice(0, w);
            const pad = w - text.length;
            if (c.align === 'right') return ' '.repeat(pad) + text;
            if (c.align === 'center') return ' '.repeat(Math.floor(pad / 2)) + text + ' '.repeat(Math.ceil(pad / 2));
            return text + ' '.repeat(pad);
          });
          emit(parts.join(''), op.opts);
          break;
        }
        case 'divider':
          emit(op.char.repeat(columns), op.opts);
          break;
        case 'qr':
          out.push(...cmd.align(op.align), ...cmd.nativeQr(new TextEncoder().encode(op.data), op.moduleSize, ecByte(op.ecLevel)), cmd.LF);
          break;
        case 'barcode':
          if (op.kind !== 'code128') throw new Error(`Text mode only supports code128 barcodes; use arabic: 'raster' for ${op.kind}`);
          out.push(...cmd.align(op.align), ...cmd.nativeCode128(op.data, op.height, op.moduleWidth, op.showText), cmd.LF);
          break;
        case 'image':
          out.push(...cmd.rasterChunks(op.bitmap.rawRows(), op.bitmap.width), cmd.LF);
          break;
        case 'feed':
          out.push(...cmd.feedLines(op.lines));
          break;
        case 'cut':
          out.push(...cmd.feedLines(this.options.feedLines), ...cmd.cut(op.partial));
          break;
        case 'drawer':
          out.push(...cmd.drawerKick(op.pin));
          break;
        case 'raw':
          out.push(...op.bytes);
          break;
      }
    }
    if (this.options.autoCut && !this.ops.some((o) => o.t === 'cut')) {
      out.push(...cmd.feedLines(this.options.feedLines), ...cmd.cut(false));
    }
    return Uint8Array.from(out);
  }

  private encodeRaster(): Uint8Array {
    const out: number[] = [...cmd.init()];
    const bm = new Bitmap(this.widthDots);
    let y = 0;
    const flush = () => {
      if (bm.height === 0) return;
      out.push(...cmd.rasterChunks(bm.rawRows(), bm.width));
      y = 0;
      bm.clear();
    };

    for (const op of this.ops) {
      switch (op.t) {
        case 'text': {
          const before = bm.height;
          const next = drawLine(bm, op.text, before, { ...op.opts, margin: this.options.margin, digits: op.opts.digits ?? this.options.digits });
          y = next;
          break;
        }
        case 'columns': {
          const before = bm.height;
          const next = drawColumns(bm, op.cells.map((c) => ({ ...c, text: convertDigits(c.text, op.opts.digits ?? this.options.digits) })), before, {
            ...op.opts,
            margin: this.options.margin,
            digits: op.opts.digits ?? this.options.digits,
          });
          y = next;
          break;
        }
        case 'divider': {
          const before = bm.height;
          y = drawDivider(bm, before, op.char, { margin: this.options.margin });
          break;
        }
        case 'qr': {
          const qr = encodeQr(op.data, { ecLevel: op.ecLevel });
          const moduleSize = Math.max(1, op.moduleSize);
          const quiet = 4 * moduleSize; // QR needs a 4-module quiet zone to scan reliably
          const size = qr.size * moduleSize;
          const x0 = alignX(op.align, this.widthDots, size + quiet * 2, this.options.margin) + quiet;
          const y0 = bm.height + quiet;
          for (let r = 0; r < qr.size; r++) {
            for (let c = 0; c < qr.size; c++) {
              if (qr.modules[r][c]) bm.fillRect(x0 + c * moduleSize, y0 + r * moduleSize, moduleSize, moduleSize);
            }
          }
          y = y0 + size + quiet;
          bm.grow(y - bm.height);
          break;
        }
        case 'barcode': {
          const modules = encodeBarcode(op.kind, op.data);
          const w = modules.length * op.moduleWidth;
          const x0 = alignX(op.align, this.widthDots, w, this.options.margin);
          const y0 = bm.height + 4;
          for (let i = 0; i < modules.length; i++) {
            if (modules[i] === '1') bm.fillRect(x0 + i * op.moduleWidth, y0, op.moduleWidth, op.height);
          }
          let next = y0 + op.height + 4;
          if (op.showText) next = drawLine(bm, op.data, next, { align: op.align, margin: this.options.margin });
          else bm.grow(next - bm.height);
          y = next;
          break;
        }
        case 'image': {
          const y0 = bm.height + 4;
          const x0 = alignX(op.align, this.widthDots, op.bitmap.width, this.options.margin);
          for (let r = 0; r < op.bitmap.height; r++) {
            for (let c = 0; c < op.bitmap.width; c++) {
              if (op.bitmap.get(c, r)) bm.set(x0 + c, y0 + r);
            }
          }
          y = y0 + op.bitmap.height + 4;
          bm.grow(y - bm.height);
          break;
        }
        case 'feed':
          y = bm.height + Math.round(op.lines * FONT.lineHeight);
          bm.grow(y - bm.height);
          break;
        case 'cut':
          flush();
          out.push(...cmd.feedLines(this.options.feedLines), ...cmd.cut(op.partial));
          break;
        case 'drawer':
          flush();
          out.push(...cmd.drawerKick(op.pin));
          break;
        case 'raw':
          flush();
          out.push(...op.bytes);
          break;
      }
    }
    flush();
    if (this.options.autoCut && !this.ops.some((o) => o.t === 'cut')) {
      out.push(...cmd.feedLines(this.options.feedLines), ...cmd.cut(false));
    }
    return Uint8Array.from(out);
  }
}

const alignX = (align: Align, lineWidth: number, contentWidth: number, margin: number): number => {
  const usable = lineWidth - margin * 2;
  if (align === 'center') return margin + Math.max(0, Math.round((usable - contentWidth) / 2));
  if (align === 'right') return margin + Math.max(0, usable - contentWidth);
  return margin;
};

const ecByte = (level: EcLevel): number => ({ L: 0x30, M: 0x31, Q: 0x32, H: 0x33 }[level]);

/** Formats an amount with two decimals, leaving strings untouched. */
export function formatMoney(value: number | string): string {
  if (typeof value === 'string') return value;
  return value.toFixed(2);
}

