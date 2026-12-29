import { gstinCheckDigit } from "./gstin.ts";
import { decide } from "./decide.ts";
import type { InvoiceFacts } from "./facts.ts";
import type { PurchaseOrder, RuleInput, Vendor } from "./types.ts";

// Shared by the tests: one clean invoice that passes every rule.
export const vendor: Vendor = {
  id: 1, name: "Test Castings", taxId: "29AAKCK4821M1Z" + gstinCheckDigit("29AAKCK4821M1Z"), country: "IN", state: "29",
  phone: "+91 00000 10001", bankAccount: "004512007788", bankCode: "DEMO0000451",
};
export const foreign: Vendor = { ...vendor, id: 2, country: "US", state: null, taxId: "001234567" };
export const po: PurchaseOrder = {
  id: 10, number: "PO-1", vendorId: 1, currency: "INR", valueMinor: 1000000_00, status: "open", recurring: false,
  startDate: "2026-10-01", endDate: "2027-03-31", gstRateBps: 1800,
  lines: [{ lineNo: 1, description: "Bearing housing", quantity: "1000", unitPriceMinor: 1000_00, approvedQuantity: "0" }], approvedMinor: 0,
};
// One expensive item, for tests about the order total rather than its lines.
export const lot: PurchaseOrder = { ...po, lines: [{ lineNo: 1, description: "Bearing housing", quantity: "1", unitPriceMinor: 2000000_00, approvedQuantity: "0" }] };
export const invoice: InvoiceFacts = {
  vendorName: "Test Castings", vendorTaxId: vendor.taxId, number: "INV-1023", date: "2026-12-10", periodStart: null, periodEnd: null,
  poReference: "PO-1", currency: "INR", lines: [{ description: "Bearing housing", quantity: "100", unitPrice: "1000", amount: 100000_00 }],
  taxable: 100000_00, cgst: 9000_00, sgst: 9000_00, igst: null, otherTax: null, total: 118000_00,
  bankAccount: "004512007788", bankCode: "DEMO0000451", unclear: [],
};
export const base: RuleInput = {
  invoice, hiddenText: [], today: "2026-12-29", rates: [{ base: "USD", quote: "INR", rate: "90.00", date: "2026-12-01" }],
  settings: { version: 1, companyName: "Us", companyState: "29", toleranceBps: 200, toleranceCapMinor: 5000_00, roundingMinor: 1_00 },
  vendor, vendorMatchedBy: "tax-id", po, poMatchedBy: "reference", openPos: [po], earlier: [], accepted: [],
};
export const withInvoice = (changes: Partial<InvoiceFacts>, rest: Partial<RuleInput> = {}): RuleInput =>
  ({ ...base, ...rest, invoice: { ...invoice, ...changes } });
export const rule = (input: RuleInput, id: string) => decide(input).results.find((r) => r.ruleId === id)!;
