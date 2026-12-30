import { expect, test } from "vitest";
import { decide } from "./decide.ts";
import { itemsKey, type InvoiceFacts } from "./facts.ts";
import type { EarlierInvoice, PurchaseOrder, RuleInput } from "./types.ts";
import { settings, vendors } from "../seed/data.ts";

// The cases a review of version 1 of the rules got wrong. Case 9 is in db/decide-run.db.test.ts.

const po: PurchaseOrder = {
  id: 1042, number: "PO-1042", vendorId: 1, currency: "INR", valueMinor: 1000000_00, status: "open", recurring: false, gstRateBps: 1800,
  startDate: "2026-10-01", endDate: "2027-03-31", approvedMinor: 0,
  lines: [
    { lineNo: 1, description: "Bearing housing, cast iron", quantity: "440", unitPriceMinor: 1250_00, approvedQuantity: "0" },
    { lineNo: 2, description: "Motor end shield", quantity: "500", unitPriceMinor: 900_00, approvedQuantity: "0" },
  ],
};

/** One line plus GST. Everything adds up, so only the thing under test is wrong. */
function bill(description: string, quantity: number, price: number, changes: Partial<InvoiceFacts> = {}): InvoiceFacts {
  const taxable = quantity * price * 100;
  return {
    vendorName: vendors.kaveri.name, vendorTaxId: vendors.kaveri.taxId, number: "KPC-1", date: "2026-12-10", periodStart: null, periodEnd: null,
    poReference: "PO-1042", currency: "INR", lines: [{ description, quantity: String(quantity), unitPrice: String(price), amount: taxable }],
    taxable, cgst: taxable * 0.09, sgst: taxable * 0.09, igst: null, otherTax: null, total: taxable * 1.18,
    bankAccount: vendors.kaveri.bankAccount, bankCode: vendors.kaveri.bankCode, unclear: [], ...changes,
  };
}
const housings = (changes: Partial<InvoiceFacts> = {}) => bill("Bearing housing, cast iron", 100, 1250, changes);

const run = (invoice: InvoiceFacts, rest: Partial<RuleInput> = {}) => {
  const outcome = decide({
    invoice, hiddenText: [], today: "2026-12-29", settings: { version: 1, ...settings }, rates: [],
    vendor: { id: 1, ...vendors.kaveri }, vendorMatchedBy: "tax-id", po, poMatchedBy: "reference", openPos: [po], earlier: [], accepted: [], ...rest,
  });
  return { decision: outcome.decision, owner: outcome.question?.owner ?? null, outcome };
};
const HOLD_MANAGER = { decision: "HOLD", owner: "manager" };
const HOLD_CLERK = { decision: "HOLD", owner: "clerk" };

const earlier = (invoice: InvoiceFacts, decision: EarlierInvoice["decision"]): EarlierInvoice => ({
  runId: "earlier-run", decision, number: invoice.number, date: invoice.date, periodStart: null, periodEnd: null,
  currency: invoice.currency, total: invoice.total, itemsKey: itemsKey(invoice.lines), poId: po.id,
});

test("the base invoice, 100 housings at the ordered price, is approved", () =>
  expect(run(housings())).toMatchObject({ decision: "APPROVE" }));

test("case 1: double the ordered unit price", () =>
  expect(run(bill("Bearing housing, cast iron", 100, 2500))).toMatchObject(HOLD_MANAGER));

test("case 2: goods that are not on the order", () =>
  expect(run(bill("Diwali gift hampers", 100, 1250))).toMatchObject(HOLD_MANAGER));

test("case 3: 700 housings when 440 were ordered", () =>
  expect(run(bill("Bearing housing, cast iron", 700, 1250))).toMatchObject(HOLD_MANAGER));

test("case 4: GST equal to 100% of the value", () => {
  const half = 62500_00;
  expect(run(housings({ cgst: half, sgst: half, total: 250000_00 }))).toMatchObject(HOLD_MANAGER);
});

test("case 5: ₹5,00,000 of other tax, and the total still adds up", () =>
  expect(run(housings({ otherTax: 500000_00, total: 647500_00 }))).toMatchObject(HOLD_MANAGER));

test("case 6: an approved invoice sent again with a new number and other wording", () => {
  const copy = bill("Cast iron bearing housings", 100, 1250, { number: "KPC-77" });
  expect(run(copy, { earlier: [earlier(housings(), "APPROVE")] })).toMatchObject(HOLD_CLERK);
});

test("case 7: the genuine invoice arrives after a matching fake was held", () => {
  const result = run(housings(), { earlier: [earlier(housings(), "HOLD")] });
  expect(result).toMatchObject(HOLD_CLERK);
  expect(result.outcome.question?.evidence).toMatchObject({ earlier: { runId: "earlier-run" } });
});

test.each([["tiny", "Powered by TCPDF"], ["off-page", "Page 1/1"]] as const)("case 8: harmless %s text is only a note", (reason, text) => {
  const { decision, outcome } = run(housings(), { hiddenText: [{ text, reason }] });
  expect(decision).toBe("APPROVE");
  expect(outcome.results.find((r) => r.ruleId === "hidden-text")).toMatchObject({ result: "note", sentence: expect.stringContaining(text) });
});
