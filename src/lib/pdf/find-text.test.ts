import { expect, test } from "vitest";
import { findText, type TextPiece } from "./find-text.ts";

const piece = (str: string, x = 0, y = 100): TextPiece => ({ str, transform: [10, 0, 0, 10, x, y], width: str.length * 5 });

test("finds a value inside a longer piece of text", () => {
  expect(findText([piece("Invoice No: KPC/402")], "KPC/402")).toEqual([[60, 97.5, 95, 109]]);
});
test("ignores spaces and capitals, and joins split pieces", () => {
  expect(findText([piece("28 De"), piece("c 2026", 30)], "28 DEC 2026")).toHaveLength(2);
});
test("finds every place, but nothing inside a longer number or word", () => {
  expect(findText([piece("2,00,000.00"), piece("2,00,000.00", 0, 50)], "2,00,000.00")).toHaveLength(2);
  expect(findText([piece("1,250.00")], "250.00")).toEqual([]);
  expect(findText([piece("11250")], "1250")).toEqual([]);
  expect(findText([piece("INRX")], "INR")).toEqual([]);
  expect(findText([piece("Total (INR)")], "INR")).toHaveLength(1);
});
test("finds nothing for an empty or absent text", () => {
  expect(findText([piece("abc")], " ")).toEqual([]);
  expect(findText([], "abc")).toEqual([]);
});
