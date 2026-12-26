import { Bitmap, FONT } from './render/bitmap.js';
import { drawText, measureText, wrapText, type TextStyle } from './render/text.js';

export type Align = 'left' | 'center' | 'right';

export interface LayoutOptions extends TextStyle {
  align?: Align;
  /** Left and right margin in dots. */
  margin?: number;
  /** Wrap long lines instead of letting them overflow. Default true. */
  wrap?: boolean;
}

const alignOffset = (align: Align, lineWidth: number, contentWidth: number, margin: number): number => {
  const usable = lineWidth - margin * 2;
  if (align === 'center') return margin + Math.max(0, Math.round((usable - contentWidth) / 2));
  if (align === 'right') return margin + Math.max(0, usable - contentWidth);
  return margin;
};

/** Draws one logical line (wrapping if needed) and returns the next baseline. */
export function drawLine(
  bm: Bitmap,
  text: string,
  y: number,
  opts: LayoutOptions = {},
): number {
  const zoom = Math.max(1, opts.zoom ?? 1);
  const margin = opts.margin ?? 8;
  const usable = bm.width - margin * 2;
  const lines = opts.wrap === false ? text.split('\n') : wrapText(text, usable, opts);
  let baseline = y + FONT.ascent * zoom;
  for (const line of lines) {
    const width = measureText(line, opts);
    const x = alignOffset(opts.align ?? 'left', bm.width, width, margin);
    drawText(bm, line, x, baseline, opts);
    baseline += FONT.lineHeight * zoom;
  }
  return baseline;
}

export interface Column {
  text: string;
  /** Share of the line this column may use; shares are normalised. Default 1. */
  width?: number;
  align?: Align;
  bold?: boolean;
  zoom?: number;
}

/** Lays out a row of columns, each aligned inside its own share of the line. */
export function drawColumns(
  bm: Bitmap,
  cells: Column[],
  y: number,
  opts: LayoutOptions = {},
): number {
  const margin = opts.margin ?? 8;
  const usable = bm.width - margin * 2;
  const zoom = Math.max(1, opts.zoom ?? 1);
  const shares = cells.reduce((n, c) => n + (c.width ?? 1), 0) || 1;
  const widths = cells.map((c) => Math.floor((usable * (c.width ?? 1)) / shares));
  const baseline = y + FONT.ascent * zoom;
  let x = margin;
  cells.forEach((cell, i) => {
    const style: TextStyle = {
      ...opts,
      bold: cell.bold ?? opts.bold,
      zoom: cell.zoom ?? zoom,
    };
    const w = widths[i];
    const contentWidth = measureText(cell.text, style);
    const offset = alignOffset(cell.align ?? 'left', w + margin * 2, contentWidth, margin) - margin;
    drawText(bm, cell.text, x + offset, baseline, style);
    x += w;
  });
  return baseline + FONT.lineHeight * zoom;
}

/** Draws a divider made of a repeated character. */
export function drawDivider(bm: Bitmap, y: number, char = '-', opts: LayoutOptions = {}): number {
  const margin = opts.margin ?? 8;
  const usable = bm.width - margin * 2;
  const unit = measureText(char, opts) || 1;
  const count = Math.max(1, Math.floor(usable / unit));
  return drawLine(bm, char.repeat(count), y, { ...opts, align: 'left' });
}
