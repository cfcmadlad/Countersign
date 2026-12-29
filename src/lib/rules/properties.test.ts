import * as fc from "fast-check";
import { expect, test } from "vitest";
import { settings as seedSettings, vendors } from "../seed/data.ts";
import { decide } from "./decide.ts";
import { itemsKey, type InvoiceFacts, type InvoiceLine } from "./facts.ts";
import { roundedShareOf, shareOf } from "./money.ts";
import type { EarlierInvoice, PurchaseOrder, RuleInput } from "./types.ts";

// Random invoices and orders. These tests state what must be true for all of them, not for chosen examples.
const RUNS = { numRuns: 5000 };
const settings = { version: 1, ...seedSettings };
const ITEMS = ["Bearing housing, cast iron", "Motor end shield", "Pump casing"];

/** The most an order may cost above its ordered prices: 2% of it, but no more than ₹5,000. */
const allowance = (valueMinor: number) => Math.min(shareOf(valueMinor, 200), 5000_00);

const order = fc
  .record({
    lines: fc.uniqueArray(fc.record({ item: fc.integer({ min: 0, max: 2 }), quantity: fc.integer({ min: 1, max: 500 }), price: fc.integer({ min: 1, max: 300000 }) }), { minLength: 1, maxLength: 3, selector: (l) => l.item }),
    rate: fc.constantFrom(0, 500, 1800, 4000),
    usedShare: fc.integer({ min: 0, max: 6000 }), // units on earlier approved invoices
    extraShare: fc.integer({ min: 0, max: 10000 }), // how much of the allowance their prices used up
    recurring: fc.boolean(),
  })
  .map(({ lines, rate, usedShare, extraShare, recurring }): PurchaseOrder => {
    const valueMinor = lines.reduce((sum, l) => sum + l.quantity * l.price, 0);
    const usedUnits = lines.map((l) => shareOf(l.quantity, usedShare));
    return {
      id: 1, number: "PO-1", vendorId: 1, currency: "INR", valueMinor, status: "open", recurring, gstRateBps: rate,
      startDate: "2026-10-01", endDate: "2027-03-31", approvedMinor: usedUnits.reduce((sum, units, i) => sum + units * lines[i]!.price, 0) + shareOf(allowance(valueMinor), extraShare),
      lines: lines.map((l, i) => ({ lineNo: i + 1, description: ITEMS[l.item]!, quantity: String(l.quantity), unitPriceMinor: l.price, approvedQuantity: String(usedUnits[i]) })),
    };
  });

type Billed = { description: string; quantity: number; price: number };

/** An invoice whose arithmetic and tax are right for the order. */
function invoiceFor(po: PurchaseOrder, billed: Billed[], changes: Partial<InvoiceFacts> = {}): InvoiceFacts {
  const lines: InvoiceLine[] = billed.map((b) => ({ description: b.description, quantity: String(b.quantity), unitPrice: (b.price / 100).toFixed(2), amount: b.quantity * b.price }));
  const taxable = lines.reduce((sum, l) => sum + l.amount!, 0);
  const tax = roundedShareOf(taxable, po.gstRateBps);
  const cgst = Math.floor(tax / 2);
  return {
    vendorName: vendors.kaveri.name, vendorTaxId: vendors.kaveri.taxId, number: "A-1", date: "2026-12-10", periodStart: null, periodEnd: null,
    poReference: po.number, currency: "INR", lines, taxable, cgst, sgst: tax - cgst, igst: null, otherTax: null, total: taxable + tax,
    bankAccount: vendors.kaveri.bankAccount, bankCode: vendors.kaveri.bankCode, unclear: [], ...changes,
  };
}
const inputFor = (po: PurchaseOrder, invoice: InvoiceFacts, earlier: EarlierInvoice[] = []): RuleInput => ({
  invoice, earlier, hiddenText: [], today: "2026-12-29", settings, rates: [], vendor: { id: 1, ...vendors.kaveri }, vendorMatchedBy: "tax-id",
  po, poMatchedBy: "reference", openPos: [po], accepted: [],
});

/** Lines that are mostly right, so that many of the random invoices are approved. */
const billedFor = (po: PurchaseOrder) =>
  fc.array(
    fc.record({
      line: fc.integer({ min: 0, max: po.lines.length - 1 }),
      quantityShare: fc.oneof({ weight: 4, arbitrary: fc.integer({ min: 1, max: 60 }) }, fc.integer({ min: 60, max: 150 })),
      priceShare: fc.oneof({ weight: 4, arbitrary: fc.integer({ min: 9000, max: 10200 }) }, fc.integer({ min: 10200, max: 30000 })),
      foreignItem: fc.oneof({ weight: 19, arbitrary: fc.constant(false) }, fc.constant(true)),
    }),
    { minLength: 1, maxLength: 4 },
  ).map((rows) => rows.map((r): Billed => {
    const ordered = po.lines[r.line]!;
    return {
      description: r.foreignItem ? "Diwali gift hampers" : ordered.description,
      quantity: Math.max(1, Math.floor((Number(ordered.quantity) * r.quantityShare) / 100)),
      price: Math.max(1, shareOf(ordered.unitPriceMinor, r.priceShare)),
    };
  }));

const noise = (size: number) => fc.oneof({ weight: 14, arbitrary: fc.constant(0) }, { weight: 3, arbitrary: fc.integer({ min: -100, max: 100 }) }, fc.integer({ min: -size, max: size }));

/** Any amount may also be wrong. */
const anyCase = order.chain((po) =>
  fc.record({ billed: billedFor(po), taxable: noise(5e6), bothHalves: noise(5e6), cgst: noise(5e6), sgst: noise(5e6), igst: noise(5e6), other: noise(5e6), total: noise(5e6), line: noise(5e6) }).map((n) => {
    const right = invoiceFor(po, n.billed);
    const lines = right.lines.map((l, i) => (i === 0 ? { ...l, amount: l.amount! + n.line } : l));
    const wrong = {
      lines, taxable: right.taxable! + n.taxable, cgst: right.cgst! + n.bothHalves + n.cgst, sgst: right.sgst! + n.bothHalves + n.sgst,
      igst: n.igst || null, otherTax: n.other || null,
    };
    // Usually the total adds up, as it would on a careful fake.
    const total = wrong.taxable + wrong.cgst + wrong.sgst + n.igst + n.other + n.total;
    return { po, billed: n.billed, input: inputFor(po, { ...right, ...wrong, total }) };
  }),
);

test("an approved total is never more than the order explains", () => {
  let approved = 0;
  fc.assert(
    fc.property(anyCase, ({ po, input }) => {
      if (decide(input).decision !== "APPROVE") return;
      approved++;
      // Written from the order alone, without using the rules' own calculations.
      let explained = 0;
      const billedPerItem = new Map<string, number>();
      for (const line of input.invoice.lines) {
        const ordered = po.lines.find((l) => l.description === line.description);
        expect(ordered).toBeDefined();
        const quantity = Number(line.quantity);
        billedPerItem.set(line.description, (billedPerItem.get(line.description) ?? 0) + quantity);
        explained += (quantity * ordered!.unitPriceMinor * 102) / 100 + 100; // 2% on the price, ₹1 per line
      }
      for (const [item, quantity] of billedPerItem) {
        const ordered = po.lines.find((l) => l.description === item)!;
        expect(quantity + Number(ordered.approvedQuantity)).toBeLessThanOrEqual(Number(ordered.quantity));
      }
      // Prices may go 2% over, but all of that together, on every invoice for the order, stays inside one allowance.
      const atOrderedPrice = po.lines.reduce((sum, l) => sum + ((billedPerItem.get(l.description) ?? 0) + Number(l.approvedQuantity)) * l.unitPriceMinor, 0);
      expect(po.approvedMinor + input.invoice.taxable! - atOrderedPrice).toBeLessThanOrEqual(allowance(po.valueMinor));
      explained += 100; // ₹1 for the sum of the lines
      explained = explained * (1 + po.gstRateBps / 10000) + 100 + 100; // tax, then ₹1 each for the tax and the total
      expect(input.invoice.total!).toBeLessThanOrEqual(explained + 1); // half a paisa of rounding
    }),
    RUNS,
  );
  expect(approved).toBeGreaterThan(200); // otherwise this test would prove nothing
});

test("approvals on one order never pass its total or its quantities", () => {
  let approved = 0;
  fc.assert(
    fc.property(order.chain((po) => fc.record({ po: fc.constant({ ...po, approvedMinor: 0, lines: po.lines.map((l) => ({ ...l, approvedQuantity: "0" })) }), invoices: fc.array(billedFor(po), { minLength: 2, maxLength: 12 }) })), ({ po, invoices }) => {
      const limit = po.valueMinor + Math.min(po.valueMinor * 0.02, 5000_00);
      let used = 0;
      const units = new Map<string, number>();
      for (const billed of invoices) {
        const invoice = invoiceFor(po, billed);
        if (decide(inputFor({ ...po, approvedMinor: used, lines: po.lines.map((l) => ({ ...l, approvedQuantity: String(units.get(l.description) ?? 0) })) }, invoice)).decision !== "APPROVE") continue;
        approved++;
        used += invoice.taxable!;
        expect(used).toBeLessThanOrEqual(limit);
        for (const b of billed) units.set(b.description, (units.get(b.description) ?? 0) + b.quantity);
        for (const l of po.lines) expect(units.get(l.description) ?? 0).toBeLessThanOrEqual(Number(l.quantity));
        const atOrderedPrice = po.lines.reduce((sum, l) => sum + (units.get(l.description) ?? 0) * l.unitPriceMinor, 0);
        expect(used - atOrderedPrice).toBeLessThanOrEqual(allowance(po.valueMinor));
      }
    }),
    { numRuns: 1500 },
  );
  expect(approved).toBeGreaterThan(200);
});

// More units of an item that is cheaper than ordered are left out: they really do bring the extra on the order down.
test("raising a price or a quantity never turns a hold into an approval", () => {
  let held = 0;
  const cases = order.chain((po) =>
    fc.record({ po: fc.constant(po), billed: billedFor(po), line: fc.nat(3), addPrice: fc.nat(100000), addQuantity: fc.nat(300) }),
  );
  fc.assert(
    fc.property(cases, ({ po, billed, line, addPrice, addQuantity }) => {
      if (decide(inputFor(po, invoiceFor(po, billed))).decision === "APPROVE") return;
      held++;
      const isCheaper = (b: Billed) => b.price + addPrice < (po.lines.find((l) => l.description === b.description)?.unitPriceMinor ?? 0);
      const raised = billed.map((b, i) => (i === line % billed.length ? { ...b, price: b.price + addPrice, quantity: b.quantity + (isCheaper(b) ? 0 : addQuantity) } : b));
      expect(decide(inputFor(po, invoiceFor(po, raised))).decision).not.toBe("APPROVE");
    }),
    RUNS,
  );
  expect(held).toBeGreaterThan(200);
});

test("the order of the earlier invoices never changes the answer", () => {
  const seen = new Set<string>();
  const cases = order.chain((po) => {
    const invoice = invoiceFor(po, [{ description: po.lines[0]!.description, quantity: 1, price: po.lines[0]!.unitPriceMinor }]);
    const dates = [invoice.date, "2026-11-10"];
    const earlier = fc.record({
      decision: fc.constantFrom("APPROVE" as const, "HOLD" as const), number: fc.constantFrom("A-1", "A-I", "B-7", null), date: fc.constantFrom(...dates),
      total: fc.constantFrom(invoice.total, 5), items: fc.constantFrom(itemsKey(invoice.lines), "other"), month: fc.constantFrom("11", "12", null),
    });
    return fc.uniqueArray(fc.record({ id: fc.uuid(), e: earlier }), { minLength: 2, maxLength: 5, selector: (r) => r.id }).chain((rows) => {
      const list = rows.map(({ id, e }): EarlierInvoice => ({
        runId: id, decision: e.decision, number: e.number, date: e.date ?? null, total: e.total, currency: "INR", itemsKey: e.items, poId: 1,
        periodStart: e.month && `2026-${e.month}-01`, periodEnd: e.month && `2026-${e.month}-30`,
      }));
      return fc.record({
        po: fc.constant({ ...po, approvedMinor: 0, lines: po.lines.map((l) => ({ ...l, approvedQuantity: "0" })) }), invoice: fc.constant({ ...invoice, periodStart: "2026-12-01", periodEnd: "2026-12-30" }),
        list: fc.constant(list), shuffled: fc.shuffledSubarray(list, { minLength: list.length }),
      });
    });
  });
  fc.assert(
    fc.property(cases, ({ po, invoice, list, shuffled }) => {
      const outcome = decide(inputFor(po, invoice, list));
      seen.add(outcome.decision);
      expect(decide(inputFor(po, invoice, shuffled))).toEqual(outcome);
    }),
    RUNS,
  );
  expect([...seen].sort()).toEqual(["APPROVE", "HOLD", "REJECT"]);
});
