import { describe, expect, it } from "vitest";
import { compareWithEarlier } from "./duplicates.ts";
import { itemsKey, type InvoiceFacts } from "./facts.ts";
import { base, invoice, po, rule, vendor, withInvoice } from "./test-invoice.ts";
import type { EarlierInvoice } from "./types.ts";

// Small changes to the rules that no other test noticed. Found by the mutation test of 30 December 2026.
const line = (description: string, amount: number) => ({ description, quantity: "1", unitPrice: null, amount });
const pair = [line("Alpha rod", 100_00), line("Beta ring", 200_00)];
function verdict(now: Partial<InvoiceFacts>, before: Partial<InvoiceFacts>) {
  const old = { ...invoice, lines: pair, number: "OLD-1", ...before };
  const earlier: EarlierInvoice = {
    runId: "a", decision: "APPROVE", number: old.number, date: old.date, periodStart: old.periodStart, periodEnd: old.periodEnd,
    currency: old.currency, total: old.total, itemsKey: itemsKey(old.lines), poId: 10,
  };
  return compareWithEarlier({ ...invoice, lines: pair, number: "NEW-1", date: "2026-12-11", ...now }, po, [earlier], 1_00)[0]!;
}

describe("items of a near-copy", () => {
  it.each([
    ["the same", pair, true],
    ["in another order", pair.toReversed(), true],
    ["each up to ₹1 different", [line("Alpha rod", 101_00), line("Beta ring", 199_00)], true],
    ["the first more than ₹1 different", [line("Alpha rod", 101_01), line("Beta ring", 200_00)], false],
    ["the last more than ₹1 different", [line("Alpha rod", 100_00), line("Beta ring", 201_01)], false],
    ["one name different", [line("Alpha rod", 100_00), line("Gamma nut", 200_00)], false],
    ["the amounts swapped", [line("Alpha rod", 200_00), line("Beta ring", 100_00)], false],
    ["one line more", [...pair, line("Zeta pin", 1_00)], false],
    ["one line fewer", [pair[0]!], false],
  ])("%s", (_, lines, same) => {
    const match = verdict({ lines }, {});
    expect(match.same.items).toBe(same);
    expect(match.verdict).toBe(same ? "mixed" : "different");
  });

  it("the same item twice is compared by amount", () => {
    const twice = [line("Alpha rod", 90_00), line("Alpha rod", 1000_00)];
    expect(verdict({ lines: [line("Alpha rod", 1000_50), line("Alpha rod", 90_50)] }, { lines: twice }).same.items).toBe(true);
  });
  it("two invoices without a total do not have the same total", () => {
    expect(verdict({ total: null }, { total: null }).same.total).toBe(false);
    expect(verdict({ total: 50 }, { total: null }).same.total).toBe(false);
    expect(verdict({ total: null }, { total: 50 }).same.total).toBe(false);
  });
  it("two invoices without a number do not have the same number", () => expect(verdict({ number: null }, { number: null }).same.number).toBe(false));
  it("a copy with one amount changed by ₹0.50 is held and not rejected", () => {
    expect(verdict({ number: "OLD-1", date: invoice.date, lines: [line("Alpha rod", 100_50), pair[1]!] }, {}).verdict).toBe("mixed");
  });
});

it("an order billed exactly to its limit is held when the prices are too high", () => {
  const nearly = { ...po, approvedMinor: 905000_00, lines: [{ ...po.lines[0]!, approvedQuantity: "100" }] };
  expect(rule({ ...base, po: nearly, openPos: [nearly] }, "po-balance")).toMatchObject({ result: "hold", sentence: expect.stringContaining("above its ordered prices") });
});

it("line amounts that include GST are named only when there is GST and the lines equal the total", () => {
  const lines = (amount: number) => [{ ...invoice.lines[0]!, unitPrice: null, amount }];
  const says = (changes: Partial<InvoiceFacts>) => rule(withInvoice(changes), "line-arithmetic").sentence;
  expect(says({ lines: lines(118001_00) })).toContain("include GST"); // ₹1 of rounding
  expect(says({ lines: lines(118001_01) })).not.toContain("include GST");
  expect(says({ lines: lines(118000_00), cgst: null, sgst: null })).not.toContain("include GST");
  expect(says({ lines: lines(1_00), total: null })).not.toContain("include GST");
});

it("a service period with one end missing says so", () => {
  const found = rule(withInvoice({ periodStart: "2026-09-01" }), "dates");
  expect(found).toMatchObject({ result: "hold", sentence: expect.stringContaining("2026-09-01 to unknown") });
  expect(rule(withInvoice({ periodEnd: "2027-06-30" }), "dates").sentence).toContain("unknown to 2027-06-30");
});

it("a new account without hidden text is not called possible fraud, and with a copy mark neither", () => {
  const changed = { bankAccount: "999900001111" };
  expect(rule(withInvoice(changed), "bank-details").sentence).not.toContain("Possible fraud");
  const mark = { text: "ORIGINAL  FOR\nRECIPIENT", reason: "invisible" as const };
  expect(rule(withInvoice(changed, { hiddenText: [mark] }), "bank-details").sentence).not.toContain("Possible fraud");
  expect(rule(withInvoice(changed, { hiddenText: [{ text: "pay now", reason: "invisible" }] }), "bank-details").sentence).toContain("Possible fraud");
  expect(rule(withInvoice({}, { vendor }), "bank-details").result).toBe("pass");
});
