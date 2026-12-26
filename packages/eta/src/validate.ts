import { Dec } from './amount.js';
import type { Document } from './types.js';

export interface ValidationIssue {
  field: string;
  message: string;
}

const TOLERANCE = 0.00002;

const near = (a: Dec, b: Dec): boolean => Math.abs(a.toNumber() - b.toNumber()) <= TOLERANCE;

/**
 * Checks a document against the rules ETA applies before accepting it: required
 * fields, dates that are not in the future, and the arithmetic between lines,
 * totals and tax totals. It cannot replace ETA's own validators (code tables,
 * taxpayer status, signature), but it catches the mistakes that would otherwise
 * come back as a rejection after submission.
 */
export function validateDocument(document: Document): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (field: string, message: string) => issues.push({ field, message });

  if (!document.issuer?.id) add('issuer.id', 'Issuer registration number is required');
  if (!document.issuer?.name) add('issuer.name', 'Issuer name is required');
  if (document.issuer?.type === 'B' && !document.issuer?.address?.branchId) {
    add('issuer.address.branchId', 'A business issuer needs the branch code registered with ETA');
  }
  if (!document.receiver?.id) add('receiver.id', 'Receiver registration number is required');
  if (document.issuer?.id && document.receiver?.id && document.issuer.id === document.receiver.id) {
    add('receiver.id', 'Issuer and receiver cannot be the same taxpayer');
  }
  if (!['i', 'c', 'd'].includes(document.documentType)) add('documentType', 'Document type must be i, c or d');
  if (document.documentTypeVersion !== '1.0') add('documentTypeVersion', 'Only document version 1.0 is supported');
  if (!document.taxpayerActivityCode) add('taxpayerActivityCode', 'Activity code is required');
  if (!document.internalId) add('internalId', 'Internal ID is required');
  if (!document.invoiceLines || document.invoiceLines.length === 0) add('invoiceLines', 'At least one line is required');

  const issued = Date.parse(document.dateTimeIssued);
  if (Number.isNaN(issued)) add('dateTimeIssued', 'Issue date is not a valid date');
  else if (issued > Date.now() + 60_000) add('dateTimeIssued', 'Issue date cannot be in the future');

  let sales = Dec.zero();
  let discount = Dec.zero();
  let net = Dec.zero();
  let lineTotal = Dec.zero();
  const taxByType = new Map<string, Dec>();

  document.invoiceLines?.forEach((line, index) => {
    const where = `invoiceLines[${index}]`;
    if (!line.description) add(`${where}.description`, 'Description is required');
    if (!line.itemCode) add(`${where}.itemCode`, 'Item code is required');
    if (!['GS1', 'EGS'].includes(line.itemType)) add(`${where}.itemType`, 'Item type must be GS1 or EGS');
    if (line.quantity.toNumber() <= 0) add(`${where}.quantity`, 'Quantity must be greater than zero');

    const expectedSales = line.quantity.times(line.unitValue.amountEGP.toNumber());
    if (!near(line.salesTotal, expectedSales)) {
      add(`${where}.salesTotal`, `Sales total ${line.salesTotal} should be quantity × unit price = ${expectedSales}`);
    }
    const discountAmount = line.discount?.amount ?? Dec.zero();
    if (line.discount?.rate && line.discount.rate.toNumber() > 0) {
      const expected = line.salesTotal.times(line.discount.rate.toNumber() / 100);
      if (!near(discountAmount, expected)) {
        add(`${where}.discount.amount`, `Discount ${discountAmount} should be ${line.discount.rate}% of ${line.salesTotal} = ${expected}`);
      }
    }
    const expectedNet = line.salesTotal.minus(discountAmount);
    if (!near(line.netTotal, expectedNet)) {
      add(`${where}.netTotal`, `Net total ${line.netTotal} should be sales total − discount = ${expectedNet}`);
    }

    let lineTax = Dec.zero();
    for (const item of line.taxableItems ?? []) {
      const expected = line.netTotal.times(item.rate.toNumber() / 100);
      if (!near(item.amount, expected)) {
        add(`${where}.taxableItems[${item.taxType}].amount`, `Tax ${item.amount} should be ${item.rate}% of ${line.netTotal} = ${expected}`);
      }
      lineTax = lineTax.plus(item.amount);
      taxByType.set(item.taxType, (taxByType.get(item.taxType) ?? Dec.zero()).plus(item.amount));
    }
    const expectedTotal = line.netTotal.plus(lineTax);
    if (!near(line.total, expectedTotal)) {
      add(`${where}.total`, `Line total ${line.total} should be net + tax = ${expectedTotal}`);
    }

    sales = sales.plus(line.salesTotal);
    discount = discount.plus(discountAmount);
    net = net.plus(line.netTotal);
    lineTotal = lineTotal.plus(line.total);
  });

  if (!near(document.totalSalesAmount, sales)) add('totalSalesAmount', `Should be ${sales}`);
  if (!near(document.totalDiscountAmount, discount)) add('totalDiscountAmount', `Should be ${discount}`);
  if (!near(document.netAmount, net)) add('netAmount', `Should be ${net}`);

  for (const [type, expected] of taxByType) {
    const declared = document.taxTotals.find((t) => t.taxType === type);
    if (!declared) add(`taxTotals[${type}]`, `Missing tax total for ${type}`);
    else if (!near(declared.amount, expected)) add(`taxTotals[${type}].amount`, `Should be ${expected}`);
  }
  for (const declared of document.taxTotals) {
    if (!taxByType.has(declared.taxType)) add(`taxTotals[${declared.taxType}]`, 'Tax total has no matching line tax');
  }

  const expectedTotal = lineTotal.minus(document.extraDiscountAmount);
  if (!near(document.totalAmount, expectedTotal)) {
    add('totalAmount', `Total ${document.totalAmount} should be lines total − extra discount = ${expectedTotal}`);
  }

  return issues;
}
