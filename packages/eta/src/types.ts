import { Dec } from './amount.js';

export interface Address {
  branchId?: string;
  country: string;
  governate: string;
  regionCity: string;
  street: string;
  buildingNumber: string;
  postalCode?: string;
  floor?: string;
  room?: string;
  landmark?: string;
  additionalInformation?: string;
}

export interface Party {
  type: 'B' | 'P' | 'F';
  id: string;
  name: string;
  address?: Address;
}

export interface TaxableItem {
  taxType: string;
  subType?: string;
  rate: Dec;
  amount: Dec;
}

export interface Discount {
  rate?: Dec;
  amount?: Dec;
}

export interface InvoiceLine {
  description: string;
  itemType: 'GS1' | 'EGS';
  itemCode: string;
  unitType: string;
  quantity: Dec;
  unitValue: { currencySold: string; amountEGP: Dec; amountSold?: Dec; currencyExchangeRate?: Dec };
  salesTotal: Dec;
  discount?: Discount;
  netTotal: Dec;
  total: Dec;
  itemsDiscount?: Dec;
  totalTaxableFees?: Dec;
  valueDifference?: Dec;
  taxableItems?: TaxableItem[];
  internalCode?: string;
}

export interface TaxTotal {
  taxType: string;
  amount: Dec;
}

export interface Signature {
  type: 'I' | 'S';
  value: string;
}

export interface Document {
  issuer: Party;
  receiver: Party;
  documentType: 'i' | 'c' | 'd';
  documentTypeVersion: '1.0';
  dateTimeIssued: string;
  taxpayerActivityCode: string;
  internalId: string;
  purchaseOrderReference?: string;
  purchaseOrderDescription?: string;
  salesOrderReference?: string;
  salesOrderDescription?: string;
  proformaInvoiceNumber?: string;
  payment?: Record<string, string>;
  delivery?: Record<string, string | Dec>;
  invoiceLines: InvoiceLine[];
  totalSalesAmount: Dec;
  totalDiscountAmount: Dec;
  netAmount: Dec;
  taxTotals: TaxTotal[];
  extraDiscountAmount: Dec;
  totalItemsDiscountAmount: Dec;
  totalAmount: Dec;
  signatures?: Signature[];
  serviceDeliveryDate?: string;
}
