import type { ExtractedInvoice } from "../reader/types.ts";
import { vendors, type SeedInvoice } from "./data.ts";

/** Writes a made-up invoice in the same form the AI returns. GST is 18%, unless a line says otherwise. */
export function toExtracted(invoice: SeedInvoice): ExtractedInvoice {
  const field = (value: string | null) => ({ value, source: value, page: value === null ? null : 1, unclear: false });
  const money = (minor: number | null) => field(minor === null ? null : (minor / 100).toFixed(2));
  const vendor = vendors[invoice.vendor];
  const taxable = invoice.lines.reduce((sum, [, quantity, price]) => sum + quantity * price * 100, 0);
  const tax = invoice.tax === "none" ? 0 : Math.round(invoice.lines.reduce((sum, [, quantity, price, gstRate = 18]) => sum + quantity * price * gstRate, 0));
  const split = invoice.tax === "cgst-sgst";
  return {
    vendorName: field(vendor.name),
    vendorTaxId: field(vendor.taxId),
    invoiceNumber: field(invoice.number),
    invoiceDate: field(invoice.date),
    servicePeriodStart: field(invoice.period?.[0] ?? null),
    servicePeriodEnd: field(invoice.period?.[1] ?? null),
    poReference: field(invoice.po),
    currency: field(invoice.currency),
    lineItems: invoice.lines.map(([description, quantity, price]) => ({
      description: field(description),
      quantity: field(String(quantity)),
      unitPrice: money(price * 100),
      amount: money(quantity * price * 100),
    })),
    taxableValue: money(taxable),
    cgst: money(split ? tax / 2 : null),
    sgst: money(split ? tax / 2 : null),
    igst: money(invoice.tax === "igst" ? tax : null),
    otherTax: field(null),
    total: money(taxable + tax),
    bankAccountNumber: field(vendor.bankAccount),
    bankCode: field(vendor.bankCode),
  };
}
