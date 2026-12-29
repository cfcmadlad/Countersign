import { expect, test } from "vitest";
import type { InvoiceLine } from "./facts.ts";
import { quantitiesOnPo } from "./rules.ts";
import { base, po, rule, withInvoice } from "./test-invoice.ts";
import type { RuleInput } from "./types.ts";

// What an approval uses up per order line, in thousandths of a unit.
const line = (changes: Partial<InvoiceLine> = {}): InvoiceLine => ({ description: "Bearing housing", quantity: "10", unitPrice: "1000", amount: 10000_00, ...changes });
const units = (lines: InvoiceLine[], rest: Partial<RuleInput> = {}) => [...quantitiesOnPo(withInvoice({ lines }, rest)).values()];

test("lines for the same item are added up", () => expect(units([line(), line({ quantity: "2.5" })])).toEqual([12500]));
test("nothing is used without an order, or by an item that is not on it", () => {
  expect(units([line()], { po: null })).toEqual([]);
  expect(units([line({ description: "Gift hampers" })])).toEqual([]);
});
test("credits and zero amounts use nothing", () => {
  for (const change of [{ unitPrice: "-1000" }, { unitPrice: "0" }, { amount: -1 }, { amount: 0 }, { quantity: "0" }, { quantity: "-1" }, { quantity: null }]) {
    expect(units([line(change)])).toEqual([]);
  }
});
test("units still count when a person accepted a line without a readable price or amount", () => {
  expect(units([line({ unitPrice: null })])).toEqual([10000]);
  expect(units([line({ amount: null })])).toEqual([10000]);
});

test("the last unit passes and one more is held, with the approved units named", () => {
  const withApproved = (approvedQuantity: string) => rule({ ...base, po: { ...po, lines: [{ ...po.lines[0]!, approvedQuantity }] } }, "items-match");
  expect(withApproved("900").result).toBe("pass"); // this invoice bills 100 of 1000
  expect(withApproved("900.001")).toMatchObject({
    result: "hold", owner: "manager",
    sentence: 'The invoice bills 100 of "Bearing housing", but 1000 were ordered and 900.001 are already on approved invoices.',
  });
});
