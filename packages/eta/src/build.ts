import { Dec } from './amount.js';
import type { Document, InvoiceLine, Party, TaxTotal, TaxableItem } from './types.js';

export interface LineInput {
  description: string;
  /** Item code from the GS1 or EGS code tables. */
  itemCode: string;
  itemType?: 'GS1' | 'EGS';
  /** Unit of measure code, for example `EA` for a piece. */
  unitType?: string;
  quantity: number | string;
  /** Price of one unit in EGP, before discount and tax. */
  unitPrice: number | string;
  currency?: string;
  /** Either a percentage rate or a fixed amount, in EGP. */
  discount?: number | { rate?: number | string; amount?: number | string };
  /** VAT percentage for this line. Defaults to the invoice's rate (14%). */
  taxRate?: number | string;
  /** Tax type code for the line's tax. `T1` is VAT. */
  taxType?: string;
  internalCode?: string;
}

export interface PartyInput {
  type?: 'B' | 'P' | 'F';
  id: string;
  name: string;
  address?: Party['address'];
}

export interface InvoiceInput {
  issuer: PartyInput;
  receiver: PartyInput;
  /** `i` invoice, `c` credit note, `d` debit note. */
  documentType?: 'i' | 'c' | 'd';
  /** When the document was issued. Defaults to now; ETA rejects future dates. */
  dateTimeIssued?: Date | string;
  taxpayerActivityCode: string;
  internalId: string;
  lines: LineInput[];
  /** Default VAT percentage, 14 unless the shop is on a different rate. */
  vatRate?: number;
  extraDiscountAmount?: number | string;
  payment?: Record<string, string>;
  delivery?: Record<string, string>;
  purchaseOrderReference?: string;
  salesOrderReference?: string;
  proformaInvoiceNumber?: string;
  serviceDeliveryDate?: string;
}

const ISO_UTC = (value: Date | string | undefined): string => {
  if (value === undefined) return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  if (value instanceof Date) return value.toISOString().replace(/\.\d{3}Z$/, 'Z');
  return value;
};

const party = (input: PartyInput): Party => ({
  type: input.type ?? 'B',
  id: input.id,
  name: input.name,
  address: input.address,
});

/**
 * Builds an ETA invoice document with every total calculated the way ETA's
 * validation rules require, so the document passes the arithmetic checks on
 * submission.
 */
export function buildInvoice(input: InvoiceInput): Document {
  if (!input.lines || input.lines.length === 0) {
    throw new Error('An invoice needs at least one line');
  }
  const vatRate = input.vatRate ?? 14;

  const lines: InvoiceLine[] = input.lines.map((line) => buildLine(line, vatRate));
  const totalSalesAmount = sum(lines.map((l) => l.salesTotal));
  const totalDiscountAmount = sum(lines.map((l) => l.discount?.amount ?? Dec.zero()));
  const netAmount = sum(lines.map((l) => l.netTotal));
  const totalItemsDiscountAmount = sum(lines.map((l) => l.itemsDiscount ?? Dec.zero()));
  const extraDiscountAmount = Dec.of(input.extraDiscountAmount ?? 0);

  const taxTotals = collectTaxTotals(lines);
  const lineTotalSum = sum(lines.map((l) => l.total));
  const totalAmount = lineTotalSum.minus(extraDiscountAmount);

  return {
    issuer: party(input.issuer),
    receiver: party(input.receiver),
    documentType: input.documentType ?? 'i',
    documentTypeVersion: '1.0',
    dateTimeIssued: ISO_UTC(input.dateTimeIssued),
    taxpayerActivityCode: input.taxpayerActivityCode,
    internalId: input.internalId,
    purchaseOrderReference: input.purchaseOrderReference,
    salesOrderReference: input.salesOrderReference,
    proformaInvoiceNumber: input.proformaInvoiceNumber,
    payment: input.payment,
    delivery: input.delivery,
    invoiceLines: lines,
    totalSalesAmount,
    totalDiscountAmount,
    netAmount,
    taxTotals,
    extraDiscountAmount,
    totalItemsDiscountAmount,
    totalAmount,
    serviceDeliveryDate: input.serviceDeliveryDate,
  };
}

function buildLine(line: LineInput, defaultVatRate: number): InvoiceLine {
  const quantity = Dec.of(line.quantity);
  const unitPrice = Dec.of(line.unitPrice);
  const salesTotal = quantity.times(unitPrice.toNumber());

  let discountRate: Dec | undefined;
  let discountAmount = Dec.zero();
  if (line.discount !== undefined) {
    if (typeof line.discount === 'number') {
      discountRate = Dec.of(line.discount, 5);
      discountAmount = salesTotal.times(line.discount / 100);
    } else if (line.discount.rate !== undefined) {
      discountRate = Dec.of(line.discount.rate, 5);
      discountAmount = salesTotal.times(Number(line.discount.rate) / 100);
    } else if (line.discount.amount !== undefined) {
      discountAmount = Dec.of(line.discount.amount);
    }
  }

  const netTotal = salesTotal.minus(discountAmount);
  const taxRate = line.taxRate ?? defaultVatRate;
  const taxType = line.taxType ?? 'T1';

  const taxableItems: TaxableItem[] = [];
  if (Number(taxRate) > 0) {
    taxableItems.push({
      taxType,
      rate: Dec.of(taxRate, 5),
      amount: netTotal.times(Number(taxRate) / 100),
    });
  }

  const taxSum = sum(taxableItems.map((t) => t.amount));
  const total = netTotal.plus(taxSum);

  return {
    description: line.description,
    itemType: line.itemType ?? 'EGS',
    itemCode: line.itemCode,
    unitType: line.unitType ?? 'EA',
    quantity,
    unitValue: {
      currencySold: line.currency ?? 'EGP',
      amountEGP: unitPrice,
    },
    salesTotal,
    discount: line.discount === undefined ? undefined : { rate: discountRate, amount: discountAmount },
    netTotal,
    total,
    taxableItems: taxableItems.length > 0 ? taxableItems : undefined,
    internalCode: line.internalCode,
  };
}

function collectTaxTotals(lines: InvoiceLine[]): TaxTotal[] {
  const byType = new Map<string, Dec>();
  for (const line of lines) {
    for (const item of line.taxableItems ?? []) {
      byType.set(item.taxType, (byType.get(item.taxType) ?? Dec.zero()).plus(item.amount));
    }
  }
  return Array.from(byType, ([taxType, value]) => ({ taxType, amount: value }));
}

const sum = (values: Dec[]): Dec => values.reduce((total, value) => total.plus(value), Dec.zero());
