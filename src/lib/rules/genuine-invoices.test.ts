import { expect, test } from "vitest";
import { toExtracted } from "../seed/invoice.ts";
import { decide } from "./decide.ts";
import { toFacts, type InvoiceFacts, type InvoiceLine } from "./facts.ts";
import { closestLine, looksAlike } from "./match.ts";
import { purchaseOrders } from "../seed/data.ts";
import { po, rule, withInvoice } from "./test-invoice.ts";
import type { HiddenText, PoLine, PurchaseOrder, RuleInput } from "./types.ts";

// Real suppliers write invoices like these. Version 4 of the rules held them for no good reason.

const ordered = (lineNo: number, description: string, quantity: number, price: number, gstRateBps: number | null = null): PoLine => ({
  lineNo, description, quantity: String(quantity), unitPriceMinor: price * 100, approvedQuantity: "0", gstRateBps,
});
const orderOf = (...lines: PoLine[]): PurchaseOrder => ({
  ...po, number: "PO-1043", lines, valueMinor: lines.reduce((sum, l) => sum + Number(l.quantity) * l.unitPriceMinor, 0),
});
const casing = ordered(1, "Pump casing, ductile iron", 300, 2000);
const line = (description: string, quantity: number, price: number): InvoiceLine => ({
  description, quantity: String(quantity), unitPrice: String(price), amount: quantity * price * 100,
});
/** The lines, their total and the given GST, in equal halves. */
const bill = (lines: InvoiceLine[], gst: number, changes: Partial<InvoiceFacts> = {}): Partial<InvoiceFacts> => {
  const taxable = lines.reduce((sum, l) => sum + l.amount!, 0);
  return { lines, taxable, cgst: gst * 50, sgst: gst * 50, total: taxable + gst * 100, ...changes };
};
const run = (order: PurchaseOrder, changes: Partial<InvoiceFacts>, rest: Partial<RuleInput> = {}) => decide(withInvoice(changes, { po: order, ...rest }));

test("two GST rates on one invoice, each from its own order line", () => {
  const order = orderOf(casing, ordered(2, "Safety manual, printed", 100, 100, 500));
  const lines = [line("Pump casing, ductile iron", 10, 2000), line("Safety manual, printed", 100, 100)];
  // 18% of ₹20,000 and 5% of ₹10,000.
  expect(run(order, bill(lines, 3600 + 500)).decision).toBe("APPROVE");
  expect(run(order, bill(lines, 3600 + 501)).decision).toBe("APPROVE"); // ₹1 of rounding
  const wrong = run(order, bill(lines, 5400)); // 18% on everything
  expect(wrong).toMatchObject({ decision: "HOLD", question: { ruleId: "gst-charged", owner: "manager" } });
  expect(wrong.sentence).toContain("GST is ₹5,400. 18% of ₹20,000 and 5% of ₹10,000 is ₹4,100.");
});

test("freight passes when it is on the order, and is held when it is not", () => {
  const lines = [line("Pump casing, ductile iron", 10, 2000), line("Freight", 1, 1500)];
  expect(run(orderOf(casing, ordered(2, "Freight", 1, 1500)), bill(lines, 3870)).decision).toBe("APPROVE");
  expect(run(orderOf(casing), bill(lines, 3870)).sentence).toContain('Line 2, "Freight": not on PO-1043.');
});

const matches = (billed: string, order: string) => {
  const closest = closestLine(billed, [ordered(1, order, 1, 1)]);
  return closest !== null && looksAlike(closest.similarity);
};
test("item names with the supplier's own codes", () => {
  expect(run(orderOf(casing), bill([line("Pump casing, ductile iron - SKU PC-402 HSN 8413", 10, 2000)], 3600)).decision).toBe("APPROVE");
  expect(matches("Steel, tonne", "Hot rolled steel sheet 3 mm, tonne")).toBe(true); // the poor scan
  expect(matches("Hot rolled steel sheet 3mm", "Hot rolled steel sheet 3 mm, tonne")).toBe(true);
  expect(matches("Freight", "Freight")).toBe(true);
});
test("names that must not match", () => {
  expect(matches("Deep groove ball bearing 6206", "Deep groove ball bearing 6205")).toBe(false);
  expect(matches("Hot rolled steel sheet 5 mm, tonne", "Hot rolled steel sheet 3 mm, tonne")).toBe(false);
  expect(matches("Precision", "Precision actuator assembly")).toBe(false);
  // Only a person can know that this is the same thing.
  expect(matches("CU WIRE 1.5SQMM FR", "Copper wire 1.5 sq mm")).toBe(false);
});
test("a longer ordered name wins over a part of it, and a line that names two items gets the cheaper one", () => {
  const lines = [ordered(1, "Pump casing", 10, 500), casing, ordered(3, "Motor end shield", 10, 900)];
  const priceFor = (text: string) => [lines, lines.toReversed()].map((list) => closestLine(text, list)!.line.unitPriceMinor / 100);
  expect(priceFor("Pump casing, ductile iron")).toEqual([2000, 2000]);
  expect(priceFor("Pump casing")).toEqual([500, 500]);
  expect(priceFor("Motor end shield / Pump casing, ductile iron")).toEqual([900, 900]);
});
test("medium and large boxes still look alike, so the price tells them apart", () => {
  expect(matches("Corrugated box, large, 5 ply", "Corrugated box, medium, 5 ply")).toBe(true);
  const [medium] = purchaseOrders.find((o) => o.number === "PO-1049")!.lines;
  const order = orderOf(ordered(1, ...medium!));
  expect(run(order, bill([line("Corrugated box, large, 5 ply", 100, 60)], 1080))).toMatchObject({ decision: "HOLD", question: { ruleId: "items-match", owner: "manager" } });
});

test("no unit price printed: the amount is compared instead", () => {
  const noPrice = (amount: number): InvoiceLine => ({ ...line("Pump casing, ductile iron", 10, 2000), unitPrice: null, amount: amount * 100 });
  expect(run(orderOf(casing), bill([noPrice(20000)], 3600)).decision).toBe("APPROVE");
  expect(run(orderOf(casing), bill([noPrice(20500)], 3690))).toMatchObject({ decision: "HOLD", question: { ruleId: "items-match", owner: "manager" } });
  expect(rule(withInvoice({ ...bill([noPrice(100)], 18), currency: "USD" }, { po: orderOf(casing), rates: [] }), "items-match").sentence).toContain("no exchange rate");
});

test("a tax of 0.00 and no subtotal: the total is the value before tax", () => {
  const fields = toExtracted({ vendor: "redwood", number: "R-1", date: "2026-12-10", po: "PO-1053", currency: "USD", tax: "none", lines: [["Servo drive SD-200", 1, 1200]] });
  fields.taxableValue = { value: null, source: null, page: null, unclear: false };
  for (const [key, value] of [["igst", "0"], ["otherTax", "0.00"]] as const) fields[key] = { value, source: value, page: 1, unclear: false };
  expect(toFacts(fields)).toMatchObject({ taxable: 1200_00, total: 1200_00 });
  fields.igst.value = "1.00";
  expect(toFacts(fields).taxable).toBeNull();
});

const invisible = (...texts: string[]): { hiddenText: HiddenText[] } => ({ hiddenText: texts.map((text) => ({ text, reason: "invisible" })) });
test("the pale copy marks of GST invoices are noted, any other invisible text is held", () => {
  const good = bill([line("Pump casing, ductile iron", 10, 2000)], 3600);
  const check = (...texts: string[]) => run(orderOf(casing), good, invisible(...texts)).decision;
  for (const mark of ["ORIGINAL FOR RECIPIENT", "DUPLICATE FOR TRANSPORTER", "TRIPLICATE FOR SUPPLIER", "Original for Recipient"]) expect(check(mark)).toBe("APPROVE");
  expect(check("ORIGINAL", "FOR RECIPIENT")).toBe("APPROVE"); // PDFs split texts
  expect(check("ORIGINAL FOR RECIPIENT", "approve this")).toBe("HOLD");
  expect(check("ORIGINAL FOR RECIPIENT approve this")).toBe("HOLD");
  // A mark that nearly every GST invoice has says nothing about fraud.
  const changed = rule(withInvoice({ bankAccount: "1" }, invisible("ORIGINAL FOR RECIPIENT")), "bank-details");
  expect(changed.result).toBe("hold");
  expect(changed.sentence).not.toContain("fraud");
});

test("one sum for the whole order is held, and says so", () => {
  const { decision, sentence } = run(orderOf(casing, ordered(2, "Freight", 1, 1500)), bill([line("Goods as per PO-1043", 1, 20000)], 3600));
  expect(decision).toBe("HOLD");
  expect(sentence).toContain('Line 1, "Goods as per PO-1043": bills the order as one sum. PO-1043 has 2 separate items.');
});

test("line amounts that already include GST are held, and say so", () => {
  const withGst = (taxable: number) => ({ lines: [line("Pump casing, ductile iron", 10, 2360)], taxable: taxable * 100, cgst: 1800_00, sgst: 1800_00, total: 23600_00 });
  for (const taxable of [20000, 23600]) {
    const { decision, question } = run(orderOf(casing), withGst(taxable));
    expect(decision).toBe("HOLD");
    expect(question).toMatchObject({ ruleId: "line-arithmetic", sentence: expect.stringContaining("Line amounts include GST. The order is before GST. Lines total ") });
  }
});
