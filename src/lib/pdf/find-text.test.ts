import { expect, test } from "vitest";
import { findPlace, findText, withLabel, type TextPiece } from "./find-text.ts";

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

test("ignores the commas in an amount", () => {
  expect(findText([piece("2,50,000.00")], "250000.00")).toHaveLength(1);
  expect(findText([piece("1,250.00")], "50.00")).toEqual([]);
});
test("takes the place in the same row as the label, or else the first", () => {
  const pages = [[piece("CGST", 0, 300), piece("900.00", 100, 300), piece("SGST", 0, 200), piece("900.00", 100, 200)]];
  expect(findPlace(pages, "900.00", "SGST")!.rectangle[1]).toBe(197.5);
  expect(findPlace(pages, "900.00")!.rectangle[1]).toBe(297.5);
  expect(findPlace([[], ...pages], "900.00", "not printed")).toMatchObject({ page: 1 });
  expect(findPlace(pages, "901.00")).toBeNull();
});
test("adds the label beside a value, or the heading above it", () => {
  const pieces = [piece("Qty", 100, 400), piece("Total", 0, 200), piece("900.00", 100, 200)];
  expect(withLabel(pieces, [100, 197.5, 130, 209])[0]).toBe(0);
  expect(withLabel(pieces, [100, 370, 130, 381])[3]).toBe(409);
  expect(withLabel([], [1, 2, 3, 4])).toEqual([1, 2, 3, 4]);
});
