import type { ExtractedInvoice } from "../reader/types.ts";
import { alphanumericOrNull, lookAlikeKey } from "./keys.ts";
import { parseMoney } from "./money.ts";

export type InvoiceLine = {
  description: string;
  quantity: string | null;
  unitPrice: string | null;
  amount: number | null;
};

/** What the rules work with: checked types, money in the smallest unit, null when missing. */
export type InvoiceFacts = {
  vendorName: string | null;
  vendorTaxId: string | null;
  number: string | null;
  date: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  poReference: string | null;
  currency: string | null;
  lines: InvoiceLine[];
  taxable: number | null;
  cgst: number | null;
  sgst: number | null;
  igst: number | null;
  otherTax: number | null;
  total: number | null;
  bankAccount: string | null;
  bankCode: string | null;
  unclear: string[];
};

export function realDate(text: string | null): string | null {
  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text) ? text : null;
}

export const KEY_FIELDS = {
  vendorTaxId: "tax ID",
  invoiceNumber: "invoice number",
  invoiceDate: "invoice date",
  poReference: "PO number",
  currency: "currency",
  taxableValue: "value before tax",
  total: "total",
  bankAccountNumber: "bank account",
} as const;

/** Also compared with the text they were copied from, but a person cannot type them in. */
export const OTHER_CHECKED_FIELDS = { bankCode: "bank code", cgst: "CGST", sgst: "SGST", igst: "IGST", otherTax: "other tax" } as const;
export const LINE_NUMBERS = { quantity: "quantity", unitPrice: "unit price", amount: "amount" } as const;

/** The labels of every field that nobody could read or confirm. */
function unclearFields(invoice: ExtractedInvoice): string[] {
  const fields = Object.entries({ ...KEY_FIELDS, ...OTHER_CHECKED_FIELDS }) as [keyof typeof KEY_FIELDS | keyof typeof OTHER_CHECKED_FIELDS, string][];
  const lineFields = Object.entries(LINE_NUMBERS) as [keyof typeof LINE_NUMBERS, string][];
  return [
    ...fields.filter(([key]) => invoice[key].unclear).map(([, label]) => label),
    ...invoice.lineItems.flatMap((line, i) => lineFields.filter(([key]) => line[key].unclear).map(([, label]) => `line ${i + 1} ${label}`)),
  ];
}

export function toFacts(invoice: ExtractedInvoice): InvoiceFacts {
  const text = (field: { value: string | null }) => field.value?.trim() || null;
  const currency = text(invoice.currency)?.toUpperCase() ?? null;
  const tax = {
    cgst: parseMoney(invoice.cgst.value),
    sgst: parseMoney(invoice.sgst.value),
    igst: parseMoney(invoice.igst.value),
    otherTax: parseMoney(invoice.otherTax.value),
  };
  const total = parseMoney(invoice.total.value);
  // An invoice without tax, or with "Tax: 0.00", often prints only a total. Then the total is the value before tax.
  const showsNoTax =
    !text(invoice.taxableValue) && [invoice.cgst, invoice.sgst, invoice.igst, invoice.otherTax].every((f) => !text(f) || parseMoney(f.value) === 0);

  return {
    vendorName: text(invoice.vendorName),
    vendorTaxId: alphanumericOrNull(text(invoice.vendorTaxId)),
    number: text(invoice.invoiceNumber),
    date: realDate(text(invoice.invoiceDate)),
    periodStart: realDate(text(invoice.servicePeriodStart)),
    periodEnd: realDate(text(invoice.servicePeriodEnd)),
    poReference: text(invoice.poReference),
    currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : null,
    lines: invoice.lineItems.map((line) => ({
      description: text(line.description) ?? "",
      quantity: text(line.quantity),
      unitPrice: text(line.unitPrice),
      amount: parseMoney(line.amount.value),
    })),
    taxable: showsNoTax ? total : parseMoney(invoice.taxableValue.value),
    ...tax,
    total,
    bankAccount: alphanumericOrNull(text(invoice.bankAccountNumber)),
    bankCode: alphanumericOrNull(text(invoice.bankCode)),
    unclear: unclearFields(invoice),
  };
}

/** One text for all billed items, so two invoices can be compared. */
export const itemsKey = (lines: InvoiceLine[]) =>
  lines
    .map((line) => `${lookAlikeKey(line.description)}=${line.amount ?? "?"}`)
    .sort()
    .join("|");
