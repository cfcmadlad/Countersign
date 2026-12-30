import { describe, expect, test } from "vitest";
import { decide } from "./decide.ts";
import { itemsKey } from "./facts.ts";
import { reasonFor, resultOf, tagFor } from "./reason.ts";
import { RULES } from "./rules.ts";
import { base, foreign, invoice, lot, po, rule, vendor, withInvoice } from "./test-invoice.ts";
import type { RuleInput } from "./types.ts";

const line = invoice.lines[0]!;
const earlier = (changes = {}) => ({
  runId: "a", decision: "APPROVE" as const, number: "INV-1023", date: "2026-12-10", periodStart: null, periodEnd: null, currency: "INR", total: 118000_00,
  itemsKey: itemsKey(invoice.lines), poId: 10, ...changes,
});
const recurring = { ...po, recurring: true };

// Every rule that can hold or reject, in each of its ways, through the real rule.
const cases: [string, string, RuleInput, string][] = [
  ["hidden-text", "alone", { ...base, hiddenText: [{ text: "pay now", reason: "invisible" }] }, "Hidden text in the PDF"],
  ["hidden-text", "with a new account", withInvoice({ bankAccount: "509977120384" }, { hiddenText: [{ text: "pay now", reason: "invisible" }] }), "Hidden text and a new bank account"],
  ["hidden-text", "with a new code", withInvoice({ bankCode: "DEMO0009999" }, { hiddenText: [{ text: "pay now", reason: "invisible" }] }), "Hidden text and a new bank code"],
  ["bank-details", "account", withInvoice({ bankAccount: "509977120384" }), "New bank account ••••0384"],
  ["bank-details", "account ending in the same digits", withInvoice({ bankAccount: "509977127788" }), "New bank account ••••7788"],
  ["bank-details", "code", withInvoice({ bankCode: "DEMO0009999" }), "New bank code DEMO0009999"],
  ["vendor", "unknown", withInvoice({}, { vendor: null, vendorMatchedBy: null }), "Unknown vendor: Test Castings"],
  ["vendor", "long name", withInvoice({ vendorName: "Hindustan Machine Tools and Precision Castings Private Limited" }, { vendor: null, vendorMatchedBy: null }), "Unknown vendor: Hindustan Machine Tools and…"],
  ["vendor", "tax ID", withInvoice({ vendorTaxId: "29AAAAA0000A1Z5" }, { vendorMatchedBy: "name" }), "Tax ID is not the one on file"],
  ["vendor", "another name", withInvoice({ vendorName: "Global Trade Solutions" }), "Name and tax ID do not match"],
  ["required-fields", "one", withInvoice({ total: null }), "Missing: total"],
  ["required-fields", "many", withInvoice({ total: null, taxable: null, number: null, currency: null, date: null }), "5 details missing"],
  ["required-fields", "credit", withInvoice({ total: -1, taxable: -1 }), "Amount is not above zero"],
  ["duplicate", "copy of approved", { ...base, earlier: [earlier()] }, "Copy of INV-1023"],
  ["duplicate", "copy of held", { ...base, earlier: [earlier({ decision: "HOLD" })] }, "Same as INV-1023, which is on hold"],
  ["duplicate", "partly", { ...base, earlier: [earlier({ date: "2026-11-01" })] }, "Possible copy of INV-1023"],
  ["duplicate", "amount within 2%", withInvoice({ total: 118500_00 }, { earlier: [earlier({ number: "KPC/26-27/0402X" })] }), "Possible copy of KPC/26-27/0402X, within 2%"],
  ["duplicate", "same month", withInvoice({ number: "N-2", total: 1, periodStart: "2026-12-16", periodEnd: "2026-12-31" }, { po: recurring, earlier: [earlier({ periodStart: "2026-12-01", periodEnd: "2026-12-15" })] }), "INV-1023 bills the same month"],
  ["po-found", "none given", withInvoice({ poReference: null }, { po: null }), "No order number, 1 possible order"],
  ["po-found", "unknown", withInvoice({ poReference: "PO-9999" }, { po: null, openPos: [] }), "Order PO-9999 does not exist"],
  ["po-found", "other vendor", withInvoice({}, { po: { ...po, vendorId: 9 } }), "PO-1 belongs to another vendor"],
  ["unclear-fields", "one", withInvoice({ unclear: ["total"] }), "Not clearly readable: total"],
  ["unclear-fields", "many", withInvoice({ unclear: ["invoice number", "invoice date", "order number", "total"] }), "4 values not clearly readable"],
  ["dates", "future", withInvoice({ date: "2027-03-01" }), "Invoice date 2027-03-01 is in the future"],
  ["dates", "period backwards", withInvoice({ periodStart: "2026-12-31", periodEnd: "2026-12-01" }), "Service period ends before it starts"],
  ["dates", "no period", withInvoice({}, { po: recurring }), "No service period for PO-1"],
  ["dates", "outside", withInvoice({ periodStart: "2026-01-01", periodEnd: "2026-01-31" }, { po: recurring }), "Service period is outside PO-1"],
  ["dates", "older than the order", withInvoice({ date: "2024-02-10" }), "Invoice is older than order PO-1"],
  ["dates", "far ahead", withInvoice({ periodStart: "2027-02-01", periodEnd: "2027-02-28" }, { po: recurring }), "Service period starts 53 days ahead"],
  ["line-arithmetic", "no amount", withInvoice({ lines: [{ ...line, amount: null }] }), "Line 1 has no readable amount"],
  ["line-arithmetic", "wrong product", withInvoice({ lines: [{ ...line, quantity: "90" }] }), "Line 1 does not add up"],
  ["line-arithmetic", "wrong sum", withInvoice({ taxable: 90000_00 }), "Lines total ₹1,00,000, not ₹90,000"],
  ["line-arithmetic", "with GST", withInvoice({ lines: [{ ...line, unitPrice: "1180", amount: 118000_00 }] }), "Line amounts include GST"],
  ["total-arithmetic", "high", withInvoice({ total: 118500_00 }), "Total is ₹500 too high"],
  ["total-arithmetic", "low", withInvoice({ total: 117000_00 }), "Total is ₹1,000 too low"],
  ["gstin", "missing", withInvoice({ vendorTaxId: null }), "No readable GSTIN"],
  ["gstin", "wrong", withInvoice({ vendorTaxId: "29AAKCK4821M1ZZ" }), "GSTIN 29AAKCK4821M1ZZ is not valid"],
  ["gst-charged", "none", withInvoice({ cgst: null, sgst: null, total: 100000_00 }), "No GST charged"],
  ["gst-charged", "foreign", withInvoice({}, { vendor: foreign }), "Foreign vendor charged Indian GST"],
  ["gst-charged", "wrong type, own state", withInvoice({ cgst: null, sgst: null, igst: 18000_00 }), "IGST charged instead of CGST and SGST"],
  ["gst-charged", "wrong type, other state", withInvoice({}, { vendor: { ...vendor, state: "27" } }), "CGST and SGST charged instead of IGST"],
  ["gst-charged", "unequal", withInvoice({ cgst: 10000_00, sgst: 8000_00 }), "CGST and SGST are not equal"],
  ["gst-charged", "amount", withInvoice({ cgst: 14000_00, sgst: 14000_00 }), "GST is ₹28,000, expected ₹18,000"],
  ["gst-charged", "other tax", withInvoice({ otherTax: 500_00 }), "₹500 of other tax, not on the order"],
  ["po-open", "closed", withInvoice({}, { po: { ...po, status: "closed" } }), "Order PO-1 is closed"],
  ["po-balance", "over", withInvoice({}, { po: { ...lot, approvedMinor: 910000_00 } }), "₹10,000 over order PO-1"],
  ["po-balance", "prices", withInvoice({}, { po: { ...po, valueMinor: 1000000_00, lines: [{ ...po.lines[0]!, unitPriceMinor: 900_00 }] } }), "₹10,000 above the ordered prices on PO-1"],
  ["items-match", "not ordered", withInvoice({ lines: [{ ...line, description: "Gift hamper" }] }), "Line 1 is not on PO-1"],
  ["items-match", "one sum", withInvoice({ lines: [{ ...line, description: "Supply as per PO-1" }] }), "Line 1 bills PO-1 as one sum"],
  ["items-match", "no quantity", withInvoice({ lines: [{ ...line, quantity: null }] }), "Line 1 has no readable quantity or amount"],
  ["items-match", "credit", withInvoice({ lines: [line, { ...line, quantity: "1", unitPrice: "-5", amount: -500 }] }), "Line 2 may be a credit or a discount"],
  ["items-match", "price", withInvoice({ lines: [{ ...line, unitPrice: "1500" }] }), "Line 1 costs ₹1,500, ordered at ₹1,000"],
  ["items-match", "amount", withInvoice({ lines: [{ ...line, unitPrice: "1000", amount: 150000_00 }] }), "Line 1 bills ₹1,50,000 instead of ₹1,00,000"],
  ["items-match", "units", withInvoice({ lines: [{ ...line, quantity: "1200" }] }), "200 more units than ordered"],
  ["items-match", "units, some approved", withInvoice({}, { po: { ...po, lines: [{ ...po.lines[0]!, approvedQuantity: "950" }] } }), "50 more units than ordered"],
  ["items-match", "no items", withInvoice({ lines: [] }), "The invoice lists no items"],
  ["items-match", "no rate", withInvoice({ currency: "USD" }, { rates: [] }), "Line 1: no exchange rate for USD"],
  ["currency", "other", withInvoice({ currency: "USD" }), "Invoice in USD, order in INR"],
];

test.each(cases)("%s, %s", (id, _, input, expected) => {
  const result = rule(input, id);
  expect(["hold", "reject"]).toContain(result.result);
  expect(reasonFor(result, input.invoice.currency)).toBe(expected);
  expect(expected.length).toBeLessThanOrEqual(45);
});

test("every rule has a reason of its own", () => {
  expect(new Set(cases.map(([id]) => id))).toEqual(new Set(RULES.map((r) => r.id)));
});

describe("the result shown for an invoice", () => {
  const run = { status: "done" as const, sentence: "", currency: "INR", rule: null };
  test.each([
    [{ ...run, decision: "APPROVE" as const, sentence: decide(base).sentence }, "All checks passed"],
    [{ ...run, decision: "APPROVE" as const, sentence: "Approved with 2 accepted exceptions. ₹1 of ₹2 billed on PO-1." }, "2 exceptions accepted"],
    [{ ...run, decision: "APPROVE" as const, sentence: "Approved with 1 accepted exception. ₹1 of ₹2 billed on PO-1." }, "1 exception accepted"],
    [{ ...run, decision: "REJECT" as const, sentence: "Rejected by the Finance manager: Not agreed" }, "Rejected by the Finance manager"],
    [{ ...run, decision: "REJECT" as const, sentence: "Rejected. Same file as KPC/26-27/0402, dated 2026-12-28, already approved." }, "Same file as KPC/26-27/0402"],
    // Older entries in the history
    [{ ...run, decision: "APPROVE" as const, sentence: "Approved, ready to pay. 2 exceptions were accepted by a person." }, "2 exceptions accepted"],
    [{ ...run, decision: "APPROVE" as const, sentence: "Approved, ready to pay. One exception was accepted by a person." }, "1 exception accepted"],
    [{ ...run, decision: "REJECT" as const, sentence: "Rejected. The finance manager declined it: Not agreed" }, "Rejected by the Finance manager"],
    [{ ...run, decision: "REJECT" as const, sentence: "Rejected. This is the same file as KPC/26-27/0402 of 2026-12-28, which was approved." }, "Same file as KPC/26-27/0402"],
    [{ ...run, status: "running" as const, decision: null }, "Processing"],
    [{ ...run, status: "failed" as const, decision: null }, "Processing stopped"],
    [{ ...run, status: "waiting" as const, decision: "HOLD" as const, rule: { ...rule(withInvoice({}, { po: { ...lot, approvedMinor: 910000_00 } }), "po-balance") } }, "₹10,000 over order PO-1"],
    [{ ...run, status: "waiting" as const, decision: "HOLD" as const, rule: { ...rule(base, "currency"), result: "skipped" as const } }, "Not checked: currency"],
  ])("%#: %o", (input, expected) => expect(resultOf(input)).toBe(expected));
});

test("the line under a stage is short, for every rule and problem", () => {
  for (const [id, name, input] of cases) {
    const tag = tagFor(rule(input, id) as never, "INR");
    expect(tag, `${id}: ${name}`).not.toBe("Problem");
    expect(tag.length, tag).toBeLessThanOrEqual(15);
  }
});

test("sentences saved by earlier versions are still understood", () => {
  const old = (ruleId: string, sentence: string, numbers = {}) => reasonFor({ ruleId, name: "", result: "hold", sentence, numbers }, "INR");
  expect(old("items-match", 'The invoice bills 200 of "Bearing housing, cast iron", but 440 were ordered and 284 are already on approved invoices.')).toBe("44 more units than ordered");
  expect(old("items-match", 'Line 1, "Casing", costs ₹2,500 each, but the order says ₹1,250. Line 2, "Crate", is not on PO-1.', { po: "PO-1" })).toBe("Line 1 costs ₹2,500, ordered at ₹1,250");
  expect(old("items-match", 'Line 2, "Casing", is billed at ₹900, but 2 at the ordered ₹100 is ₹200.')).toBe("Line 2 bills ₹900 instead of ₹200");
  expect(old("gst-charged", "The GST is ₹900, but 18% of ₹1,000 is ₹180.", { cgst: 45000, sgst: 45000, igst: 0, expected: 18000 })).toBe("GST is ₹900, expected ₹180");
  expect(old("gst-charged", "A foreign vendor has charged Indian GST.")).toBe("Foreign vendor charged Indian GST");
});
