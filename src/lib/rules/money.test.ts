import { expect, test } from "vitest";
import { convert, formatMoney, isPositive, lineTotal, parseMoney, parseQuantity, priceIsAbove, roundedShareOf, shareOf } from "./money.ts";

test.each([
  ["118000.00", 11800000], ["1,18,000.5", 11800050], ["0.29", 29], ["1.10", 110], ["2.500", 250], [" 7 ", 700], ["1.1000", 110], ["-5", -500],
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

test("quantities have up to three decimals", () => expect(["2.5", "0.001", "0.0001", null].map(parseQuantity)).toEqual([2500, 1, null, null]));

test("positive means above zero and readable", () =>
  expect(["0.0001", "0", "-1", "x", null].map(isPositive)).toEqual([true, false, false, false, false]));

test("rounding goes to the nearest unit, also below zero", () => {
  expect([roundedShareOf(50, 100), roundedShareOf(49, 100), roundedShareOf(0, 100)]).toEqual([1, 0, 0]);
  expect(["-0.005", "-0.004", "-0.006"].map((price) => lineTotal("1", price))).toEqual([-1, 0, -1]);
  expect(lineTotal("1", null)).toBeNull();
});

test("a conversion needs the right pair and a usable rate", () => {
  const rate = (base: string, quote: string, text: string) => [{ base, quote, rate: text, date: "2026-12-01" }];
  expect(convert(100, "USD", "INR", rate("USD", "EUR", "2"))).toBeNull();
  expect(convert(100, "USD", "INR", rate("EUR", "USD", "2"))).toBeNull();
  expect(convert(100, "USD", "INR", rate("EUR", "INR", "2"))).toBeNull();
  for (const bad of ["0", "-1", "abc"]) expect(convert(100, "USD", "INR", rate("USD", "INR", bad))).toBeNull();
  expect(convert(Number.MAX_SAFE_INTEGER, "USD", "INR", rate("USD", "INR", "90"))).toBeNull();
  expect(convert(100, "INR", "INR", [])).toEqual({ amount: 100, rate: null });
  expect(convert(100_00, "INR", "USD", rate("USD", "INR", "89.10"))?.amount).toBe(1_12);
});

test("prices are compared exactly, in either direction of the rate", () => {
  const rates = [{ base: "USD", quote: "INR", rate: "89.10", date: "2026-12-01" }];
  const above = (text: string, currency: string, minor: number, orderCurrency: string, tolerance = 0) =>
    priceIsAbove({ text, currency }, { minor, currency: orderCurrency }, tolerance, rates);
  expect([above("10", "INR", 10_00, "INR"), above("10.0001", "INR", 10_00, "INR")]).toEqual([false, true]);
  expect([above("10.2", "INR", 10_00, "INR", 200), above("10.20001", "INR", 10_00, "INR", 200)]).toEqual([false, true]);
  expect([above("1", "USD", 89_10, "INR"), above("1.0001", "USD", 89_10, "INR"), above("1", "USD", 89_09, "INR")]).toEqual([false, true, true]);
  expect([above("89.10", "INR", 1_00, "USD"), above("89.11", "INR", 1_00, "USD")]).toEqual([false, true]);
  expect([above("x", "INR", 1, "INR"), above("1", "EUR", 1, "INR")]).toEqual([null, null]);
});
