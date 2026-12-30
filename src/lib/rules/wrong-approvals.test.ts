import { expect, test } from "vitest";
import { decide } from "./decide.ts";
import { itemsKey, type InvoiceFacts, type InvoiceLine } from "./facts.ts";
import { roundedShareOf } from "./money.ts";
import { base, invoice, po, rule, withInvoice } from "./test-invoice.ts";
import type { EarlierInvoice, PurchaseOrder, RuleInput } from "./types.ts";

// Invoices that version 3 of the rules approved and should not have.

/** An invoice with the right totals and tax for these lines, so that only the lines are under test. */
const bill = (lines: InvoiceLine[], changes: Partial<InvoiceFacts> = {}): Partial<InvoiceFacts> => {
  const taxable = lines.reduce((sum, l) => sum + l.amount!, 0);
  const half = roundedShareOf(taxable, 900);
  return { lines, taxable, cgst: half, sgst: half, total: taxable + 2 * half, ...changes };
};
const line = (description: string, quantity: number, price: number, amount = Math.round(quantity * price * 100)): InvoiceLine => ({
  description, quantity: String(quantity), unitPrice: String(price), amount,
});
const order = (description: string, quantity: string, unitPriceMinor: number, changes: Partial<PurchaseOrder> = {}): PurchaseOrder => ({
  ...po, valueMinor: Number(quantity) * unitPriceMinor, lines: [{ ...po.lines[0]!, description, quantity, unitPriceMinor }], ...changes,
});
const run = (changes: Partial<InvoiceFacts>, rest: Partial<RuleInput> = {}) => decide(withInvoice(changes, rest));

test("a rupee of rounding on each of many cheap lines", () => {
  const washers = order("Steel washer", "1000", 10_00);
  const padded = bill(Array.from({ length: 50 }, () => line("Steel washer", 1, 10, 11_00)));
  expect(run(padded, { po: washers })).toMatchObject({ decision: "HOLD", question: { ruleId: "items-match", owner: "manager" } });
  // The same lines at the ordered price are fine, and so is exactly 2% more plus one paisa.
  const at = (amount: number) => run(bill([line("Steel washer", 1, 10, amount)]), { po: washers }).decision;
  expect([at(10_00), at(10_21), at(10_22)]).toEqual(["APPROVE", "APPROVE", "HOLD"]);
});

test("a new bank code without an account number", () => {
  const { question } = run({ bankAccount: null, bankCode: "EVIL0009999" });
  expect(question).toMatchObject({ ruleId: "bank-details", owner: "manager", numbers: { accountOnInvoice: null, codeOnInvoice: "EVIL0009999", codeOnFile: "DEMO0000451" } });
  expect(run({ bankAccount: null }).decision).toBe("APPROVE");
  expect(run({ bankAccount: null, bankCode: null }).decision).toBe("APPROVE");
});

const monthly = order("Monthly cleaning service", "12", 60000_00, { recurring: true });
const cleaning = (extra: number, changes: Partial<InvoiceFacts>) => bill([line("Monthly cleaning service", 1, 60000, 60000_00 + extra)], changes);
const december = { periodStart: "2026-12-01", periodEnd: "2026-12-31" };
const facts = (changes: Partial<InvoiceFacts>): InvoiceFacts => ({ ...invoice, ...changes });
const earlierOf = (i: InvoiceFacts): EarlierInvoice => ({
  runId: "r1", decision: "APPROVE", number: i.number, date: i.date, periodStart: i.periodStart, periodEnd: i.periodEnd,
  currency: i.currency, total: i.total, itemsKey: itemsKey(i.lines), poId: po.id,
});

test("a regular bill sent again with ₹0.50 more and no service period", () => {
  const earlier = [earlierOf(facts(cleaning(0, december)))];
  const again = cleaning(50, { number: "Z-9", date: "2026-12-20" });
  expect(run(again, { po: monthly, earlier })).toMatchObject({ decision: "HOLD", question: { ruleId: "duplicate" } });
  // Even the first bill needs its period, or nobody can tell later which months were paid.
  expect(run(again, { po: monthly })).toMatchObject({ decision: "HOLD", question: { ruleId: "dates", owner: "clerk" } });
  expect(run({ ...again, periodStart: "2026-12-01" }, { po: monthly }).question?.ruleId).toBe("dates");
  expect(run({ ...again, ...december }, { po: monthly }).decision).toBe("APPROVE");
});

test("only an exact copy is rejected, and a total up to 2% apart on the same date is held", () => {
  const withExtra = (extra: number, changes: Partial<InvoiceFacts> = {}) =>
    rule(withInvoice({ total: invoice.total! + extra, ...changes }, { earlier: [earlierOf(invoice)] }), "duplicate").result;
  const renumbered = { number: "Z-9" };
  expect([withExtra(0), withExtra(1), withExtra(100), withExtra(101)]).toEqual(["reject", "hold", "hold", "hold"]);
  expect([withExtra(-100, renumbered), withExtra(100, renumbered), withExtra(2360_00, renumbered), withExtra(2410_00, renumbered)]).toEqual(["hold", "hold", "hold", "pass"]);
});

test("a regular bill for a period outside the order", () => {
  const forPeriod = (periodStart: string, periodEnd: string) =>
    run(cleaning(0, { periodStart, periodEnd }), { po: monthly });
  expect(forPeriod("2020-05-01", "2020-05-31")).toMatchObject({ decision: "HOLD", question: { ruleId: "dates" } });
  expect(forPeriod(po.startDate, po.endDate).decision).toBe("APPROVE"); // first and last day count
  expect(forPeriod("2026-09-30", "2026-10-30").decision).toBe("HOLD");
  expect(forPeriod("2027-03-01", "2027-04-01").decision).toBe("HOLD");
});

test("one shared word is not the same item", () => {
  const actuator = order("Precision actuator assembly", "10", 5000_00);
  expect(run(bill([line("Precision", 1, 5000)]), { po: actuator })).toMatchObject({ decision: "HOLD", question: { ruleId: "items-match" } });
});

// Like PO-1043: 300 units at ₹2,000. The most that may be paid above the ordered prices is ₹5,000.
const casings = order("Pump casing, ductile iron", "300", 2000_00);
const casing = (quantity: number, price: number) => bill([line("Pump casing, ductile iron", quantity, price)]);
const used = (units: string, approvedMinor: number, approvedOutsideLinesMinor = 0): PurchaseOrder => ({
  ...casings, approvedMinor, approvedOutsideLinesMinor, lines: [{ ...casings.lines[0]!, approvedQuantity: units }],
});

test("2% on the price, spread over fewer units, cannot pass the ₹5,000 cap", () => {
  expect(run(casing(294, 2040), { po: casings })).toMatchObject({ decision: "HOLD", question: { ruleId: "po-balance", owner: "manager" } });
  expect(run(casing(125, 2040), { po: casings }).decision).toBe("APPROVE"); // exactly ₹5,000 extra
  expect(run(casing(126, 2040), { po: casings }).decision).toBe("HOLD");
  // The extra of earlier invoices counts too.
  const after = used("125", 255000_00);
  expect(run(casing(1, 2000), { po: after }).decision).toBe("APPROVE");
  expect(run(casing(1, 2001), { po: after }).decision).toBe("HOLD");
});

test("a line outside the order that a person accepted does not use up the cap", () => {
  const withCrate = bill([line("Pump casing, ductile iron", 10, 2000), line("Wooden crate", 1, 8000)]);
  const first = run(withCrate, { po: casings });
  expect(first.question?.ruleId).toBe("items-match");
  expect(run(withCrate, { po: casings, accepted: [first.question!] }).decision).toBe("APPROVE");
  // The next invoice: ₹28,000 approved for 10 units, of which ₹8,000 was the crate.
  expect(run(casing(10, 2000), { po: used("10", 28000_00, 8000_00) }).decision).toBe("APPROVE");
  expect(run(casing(10, 2000), { po: used("10", 28000_00) }).decision).toBe("HOLD");
});

test("the base invoice is still approved", () => expect(decide(base).decision).toBe("APPROVE"));
