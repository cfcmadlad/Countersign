import { describe, expect, test } from "vitest";
import { itemsKey, type InvoiceFacts } from "./facts.ts";
import { base, invoice, po, rule, withInvoice } from "./test-invoice.ts";
import { decide } from "./decide.ts";
import type { EarlierInvoice, RuleInput } from "./types.ts";

const twin: EarlierInvoice = {
  runId: "r1", decision: "APPROVE", number: invoice.number, date: invoice.date, periodStart: null, periodEnd: null,
  currency: "INR", total: invoice.total, itemsKey: itemsKey(invoice.lines), poId: po.id,
};
const other = { number: "Z-9", date: "2026-01-01", total: 1, itemsKey: "x" };
const check = (earlier: Partial<EarlierInvoice>, changes: Partial<InvoiceFacts> = {}, recurring = false) =>
  rule(withInvoice(changes, { earlier: [{ ...twin, ...earlier }], po: { ...po, recurring } }), "duplicate");

test("what it says", () => {
  expect(check({}).sentence).toMatchInlineSnapshot(`"This is a copy of INV-1023 of 2026-12-10, which was approved. The date, items and amount are the same, and the invoice numbers match or look alike."`);
  expect(check({}).numbers).toMatchInlineSnapshot(`
    {
      "earlierDecision": "APPROVE",
      "earlierInvoice": "INV-1023",
      "earlierRun": "r1",
      "thisInvoice": "INV-1023",
      "verdict": "copy-of-approved",
    }
  `);
  expect(check({ decision: "HOLD" }).sentence).toMatchInlineSnapshot(`"This is the same as INV-1023 of 2026-12-10, which is on hold. Compare the two: either one could be the genuine invoice."`);
  expect(check({ number: null, itemsKey: "x" }).sentence).toMatchInlineSnapshot(`"This may be a copy of an earlier invoice of 2026-12-10. These match: date, amount."`);
  expect(check({ date: null }).sentence).toMatchInlineSnapshot(`"This may be a copy of INV-1023 of an unknown date. These match: invoice number, items, amount."`);
  expect(check(other).sentence).toMatchInlineSnapshot(`"No earlier invoice from this vendor looks like this one."`);
});

describe("only a full match is a copy", () => {
  test.each([[{ date: "2026-12-11" }], [{ total: 1 }], [{ currency: "USD" }], [{ itemsKey: "x" }]])("same number but %j holds", (change) =>
    expect(check(change).result).toBe("hold"));
  test("a different service period holds, the same or a missing one is a copy", () => {
    const november = { periodStart: "2026-11-01", periodEnd: "2026-11-30" };
    expect(check(november, { periodStart: "2026-12-01", periodEnd: "2026-12-31" }).result).toBe("hold");
    expect(check(november, november).result).toBe("reject");
    expect(check(november).result).toBe("reject");
    expect(check(november, { periodStart: "2026-12-01" }).result).toBe("reject"); // half a period proves nothing
  });
  test("two missing numbers, dates or totals are not the same", () => {
    expect(check({ number: null }, { number: null }).result).toBe("hold");
    expect(check({ ...other, number: null, total: invoice.total, date: null }, { number: null, date: null }).result).toBe("pass");
    expect(check({ ...other, date: twin.date, total: null }, { total: null }).result).toBe("pass");
  });
  test("two invoices without items do not have the same items", () =>
    expect(check({ ...other, total: twin.total, itemsKey: "" }, { lines: [] }).result).toBe("pass"));
});

describe("another number", () => {
  test("the same total holds with the same date or the same items, and passes with neither", () => {
    expect(check({ number: "Z-9", itemsKey: "x" }).result).toBe("hold");
    expect(check({ number: "Z-9", date: "2026-01-01" }).result).toBe("hold");
    expect(check({ number: "Z-9", date: "2026-01-01", itemsKey: "x" }).result).toBe("pass");
    expect(check({ number: "Z-9", currency: "USD" }).result).toBe("pass");
    expect(check({ number: "Z-9", total: 1 }).result).toBe("pass");
  });
  test("on a recurring order the same period holds even with another amount", () => {
    const period = { periodStart: "2026-12-01", periodEnd: "2026-12-31" };
    expect(check({ ...other, ...period }, period, true)).toMatchObject({ result: "hold", sentence: expect.stringContaining("These match: service period.") });
    expect(check({ ...other, ...period }, period, false).result).toBe("pass");
    expect(check({ ...other, ...period, poId: 99 }, period, true).result).toBe("pass");
    // Periods that share only their first or last day still overlap.
    expect(check({ ...other, periodStart: "2026-12-31", periodEnd: "2027-01-30" }, period, true).result).toBe("hold");
    expect(check({ ...other, periodStart: "2026-11-01", periodEnd: "2026-12-01" }, period, true).result).toBe("hold");
    expect(check({ ...other, periodStart: "2027-01-01", periodEnd: "2027-01-31" }, period, true).result).toBe("pass");
  });
  test("without an order, a repeat still holds", () =>
    expect(rule({ ...base, po: null, earlier: [{ ...twin, number: "Z-9" }] }, "duplicate").result).toBe("hold"));
});

describe("several earlier invoices", () => {
  const held = { ...twin, runId: "r0", decision: "HOLD" as const };
  const mixed = { ...twin, runId: "r9", number: "Z-9" };
  test("the strongest sign wins in any order", () => {
    for (const earlier of [[mixed, held, twin], [twin, held, mixed]]) expect(rule({ ...base, earlier }, "duplicate").numbers).toMatchObject({ verdict: "copy-of-approved" });
    for (const earlier of [[mixed, held], [held, mixed]]) expect(rule({ ...base, earlier }, "duplicate").numbers).toMatchObject({ verdict: "copy-of-held" });
  });
  test("clearing one shows the next, and clearing all is an accepted exception", () => {
    const input: RuleInput = { ...base, earlier: [mixed, { ...mixed, runId: "r8", number: null }] };
    const first = rule(input, "duplicate");
    expect(first.numbers.earlierRun).toBe("r8");
    expect(rule({ ...input, earlier: input.earlier.toReversed() }, "duplicate")).toEqual(first);
    const second = rule({ ...input, accepted: [first] }, "duplicate");
    expect(second).toMatchObject({ result: "hold", numbers: { earlierRun: "r9" } });
    const all = { ...input, accepted: [first, second] };
    expect(rule(all, "duplicate")).toMatchObject({
      result: "accepted", sentence: "A person confirmed that this is not a copy of an earlier invoice, Z-9.", numbers: { cleared: "an earlier invoice, Z-9" },
    });
    expect(decide(all).decision).toBe("APPROVE");
  });
  test("a yes to another rule, or with other numbers, clears nothing", () => {
    const input: RuleInput = { ...base, earlier: [mixed] };
    const { numbers } = rule(input, "duplicate");
    for (const accepted of [[{ ruleId: "dates", numbers }], [{ ruleId: "duplicate", numbers: {} }], [{ ruleId: "duplicate", numbers: { ...numbers, verdict: "x" } }]]) {
      expect(rule({ ...input, accepted }, "duplicate").result).toBe("hold");
    }
    // The database may return the same numbers in another order.
    const reversed = Object.fromEntries(Object.entries(numbers).reverse());
    expect(rule({ ...input, accepted: [{ ruleId: "duplicate", numbers: reversed }] }, "duplicate").result).toBe("accepted");
  });
});
