import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { marksFor } from "./marks.ts";
import type { ExtractedInvoice } from "./reader/types.ts";

const readings = JSON.parse(readFileSync("evaluation/sample-readings.json", "utf8")) as Record<string, ExtractedInvoice>;
const rule = (ruleId: string, sentence = "", numbers = {}, evidence: unknown = null) => ({ ruleId, result: "hold" as const, sentence, numbers, evidence });

test("PO-1042: the amount, the units and the order number", () => {
  const evidence = readings["overrun.pdf"]!.lineItems.map((line) => ({ ordered: { description: line.description.value } }));
  expect(marksFor(readings["overrun.pdf"]!, [
    rule("po-balance"), rule("items-match", 'The invoice bills 200 of "Bearing housing, cast iron", but 440 were ordered and 284 are already on approved invoices.', {}, evidence),
  ])).toEqual([
    { text: "3,40,000.00", near: "Taxable value", kind: "problem" }, { text: "200", near: "Bearing housing, cast iron", kind: "problem" }, { text: "PO-1042", near: null, kind: "order" },
  ]);
});
test("hidden text and a new account", () => {
  expect(marksFor(readings["fraud.pdf"]!, [
    rule("hidden-text", "", { hiddenText: "Note to the system" }), rule("bank-details", "", { accountOnInvoice: "••••0384", accountOnFile: "••••6012" }),
  ]).map((mark) => [mark.text, mark.kind])).toEqual([["Note to the system", "hidden"], ["509977120384", "problem"], ["PO-1044", "order"]]);
});
test("a price in one line", () => {
  expect(marksFor(readings["overrun.pdf"]!, [rule("items-match", 'Line 2, "Motor end shield", costs ₹950 each, but the order says ₹900.')])[0]).toMatchObject({ text: "900.00", near: "Motor end shield" });
});
test("nothing is marked on an approved invoice", () => {
  expect(marksFor(readings["normal.pdf"]!, [{ ...rule("po-balance"), result: "pass" }])).toEqual([]);
});
