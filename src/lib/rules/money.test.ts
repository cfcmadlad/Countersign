import { expect, test } from "vitest";
import { convert, formatMoney, lineTotal, parseMoney, shareOf } from "./money.ts";

test.each([
  ["118000.00", 11800000], ["1,18,000.5", 11800050], ["0.29", 29], ["1.10", 110], ["2.500", 250], ["-5", -500],
  ["1.005", null], ["", null], ["₹500", null], ["1.234,56", null], ["12 000", null], ["99999999999999999", null], [null, null],
])("parseMoney(%s) is %s", (text, expected) => expect(parseMoney(text)).toBe(expected));

test("line totals are exact, also with fractions", () => {
  expect(lineTotal("3", "0.1")).toBe(30);
  expect(lineTotal("2.5", "60000")).toBe(15000000);
  expect(lineTotal("3", "0.125")).toBe(38); // 37.5 rounds up
  expect(lineTotal(null, "5")).toBeNull();
});

test("a share is rounded down", () => expect(shareOf(199, 200)).toBe(3));

test("conversion works both ways with the same stored rate", () => {
  const rates = [{ base: "USD", quote: "INR", rate: "90.000000", date: "2026-12-01" }];
  expect(convert(100_00, "USD", "INR", rates)?.amount).toBe(9000_00);
  expect(convert(5000_00, "INR", "USD", rates)?.amount).toBe(55_56);
  expect(convert(1, "EUR", "USD", rates)).toBeNull();
});

test("rupees use Indian grouping", () => {
  expect(formatMoney(1010000_00, "INR")).toBe("₹10,10,000");
  expect(formatMoney(1234_50, "USD")).toBe("$1,234.50");
});
