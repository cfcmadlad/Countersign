import { expect, test } from "vitest";
import { alphanumericOrNull, lookAlikeKey, nameKey, referenceKey, words } from "./keys.ts";
import { closestLine, looksAlike, scorePos } from "./match.ts";
import { invoice, po } from "./test-invoice.ts";
import type { PoLine } from "./types.ts";

const line = (description: string, unitPriceMinor = 1): PoLine => ({ lineNo: 1, description, quantity: "1", unitPriceMinor, approvedQuantity: "0" });

test("keys", () => {
  expect(referenceKey("po 10/42")).toBe("PO1042");
  expect([alphanumericOrNull("a-1"), alphanumericOrNull(" - "), alphanumericOrNull(null)]).toEqual(["A1", null, null]);
  expect(lookAlikeKey("O0-Il1-S5-B8")).toBe("001115588");
  expect(nameKey("  Sahyadri   Bearings & Seals (P) Pvt. Ltd. ")).toBe("SAHYADRI BEARINGS AND SEALS P");
  expect(nameKey("Limitless Corporal Works")).toBe("LIMITLESS CORPORAL WORKS");
});

test("words ignore case, punctuation and a plural s", () => {
  expect([...words("Bearing HOUSINGS, 45-mm gas, bus")]).toEqual(["bearing", "housing", "45", "mm", "gas", "bus"]);
  expect([...words("-")]).toEqual([]);
});

test("the closest order line wins, whatever the order of the lines", () => {
  const lines = [line("Pump casing"), line("Bearing housing, cast iron"), line("Bearing seal")];
  for (const list of [lines, lines.toReversed()]) {
    expect(closestLine("Cast iron bearing housings", list)).toMatchObject({ similarity: 1, line: { description: "Bearing housing, cast iron" } });
  }
  expect(closestLine("Bearing bolt", lines)?.similarity).toBe(0.5);
  expect(closestLine("", lines)).toBeNull();
  expect(closestLine("x", [])).toBeNull();
});

test("a vague text is compared with the cheapest line that fits", () => {
  const lines = [line("Box large", 60), line("Box medium", 50), line("Box small", 55)];
  for (const list of [lines, lines.toReversed()]) expect(closestLine("Box", list)?.line.unitPriceMinor).toBe(50);
});

test("exactly half of the words is not a match", () => {
  expect(closestLine("Monthly security guard service", [line("Monthly housekeeping service")])?.similarity).toBe(0.5);
  expect([looksAlike(0.5), looksAlike(0.51)]).toEqual([false, true]);
});

test("scores say what speaks for and against each order", () => {
  const poor = { ...po, id: 2, number: "PO-2", currency: "USD", lines: [line("Pump casing"), line("Oil seal")], startDate: "2026-12-11" };
  const [best, worst] = scorePos(invoice, [poor, { ...po, approvedMinor: 100 }]);
  expect(best).toEqual({
    poId: 10, poNumber: "PO-1", score: 100, against: [],
    for: [
      "Both are in INR.", "The items look alike (100% of the words match). Ordered: Bearing housing.",
      "The amount fits the ₹9,99,999 left on the order.", "The invoice date is within the order period.",
    ],
  });
  expect(worst).toEqual({
    poId: 2, poNumber: "PO-2", score: 0, for: [],
    against: [
      "The order is in USD, the invoice in INR.", "The items look different (0% of the words match). Ordered: Pump casing, Oil seal.",
      "The amount does not fit the $1,000,000 left on the order.", "The invoice date is not within the order period, 2026-12-11 to 2027-03-31.",
    ],
  });
});

test("score details", () => {
  const score = (changes: Partial<typeof invoice>, order: Partial<typeof po> = {}) => scorePos({ ...invoice, ...changes }, [{ ...po, ...order }])[0]!;
  expect(score({}, { valueMinor: invoice.taxable! }).score).toBe(100); // exactly fits
  expect(score({}, { valueMinor: invoice.taxable! - 1 }).score).toBe(75);
  expect(score({}, { startDate: invoice.date!, endDate: invoice.date! }).score).toBe(100); // first and last day count
  expect(score({}, { endDate: "2026-12-09" }).score).toBe(85);
  expect(score({ date: null }).score).toBe(85);
  expect(score({ taxable: null }).score).toBe(75);
  expect(score({ currency: null })).toMatchObject({ score: 55, against: [expect.stringContaining("an unknown currency"), expect.anything()] });
  expect(score({ lines: [] }).score).toBe(60);
  expect(score({ lines: [invoice.lines[0]!, { ...invoice.lines[0]!, description: "" }] })).toMatchObject({ score: 80, against: [expect.stringContaining("50%")] });
});

test("equal scores are sorted by order number", () => {
  const orders = [{ ...po, number: "PO-3" }, { ...po, number: "PO-2" }];
  for (const list of [orders, orders.toReversed()]) expect(scorePos(invoice, list).map((s) => s.poNumber)).toEqual(["PO-2", "PO-3"]);
});
