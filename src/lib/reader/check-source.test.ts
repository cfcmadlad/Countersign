import { expect, test } from "vitest";
import { toExtracted } from "../seed/invoice.ts";
import { toFacts } from "../rules/facts.ts";
import { checkSource, dateIsAmbiguous } from "./check-source.ts";

const invoice = toExtracted({ vendor: "kaveri", number: "A-1", date: "2026-12-10", po: "PO-1042", currency: "INR", tax: "cgst-sgst", lines: [["Part", 2, 50]] });
const text = "29AAKCK4821M1Z0 A-1 2026-12-10 PO- 1042 Total (INR) 2 50.00 100.00 9.00 9.00 118.00 0045 1200 7788 DEMO0000451";

test("fields that are in the file stay clear, whatever the spacing", () => {
  const result = checkSource(invoice, text);
  expect(result).toMatchObject({ compared: 8, notFound: [], sentence: "All 8 key fields were also found in the PDF's own text." });
  expect(result.invoice).toEqual(invoice);
});

test("a value the AI made up or misread is marked unclear", () => {
  const result = checkSource(invoice, text.replace("118.00", "148.00"));
  expect(result.notFound).toEqual(["total"]);
  expect(result.invoice.total.unclear).toBe(true);
  expect(result.invoice.currency.unclear).toBe(false);
  expect(checkSource({ ...invoice, total: { ...invoice.total, source: null } }, text).notFound).toEqual(["total"]);
});

test("a scan is reported as not checked, never as passed", () => {
  const result = checkSource(invoice, "");
  expect(result.compared).toBe(0);
  expect(result.sentence).toContain("not available");
  expect(result.invoice).toEqual(invoice);
});

test("a missing field is left to the rule about required details", () => {
  const none = { value: null, source: null, page: null, unclear: false };
  expect(checkSource({ ...invoice, poReference: none }, text)).toMatchObject({ compared: 7, notFound: [] });
});

test.each([
  ["03/04/2026", "2026-04-03", true], ["3-4-26", "2026-04-03", true], ["03.04.2026", "2026-03-04", true], ["04/04/2026", "2026-04-04", false], ["13/04/2026", "2026-04-13", false],
  ["04/13/2026", "2026-04-13", false], ["2026-03-04", "2026-03-04", false], ["3 Apr 2026", "2026-04-03", false], [null, "2026-04-03", false],
])("%s read as %s is ambiguous: %s", (source, value, expected) => {
  expect(dateIsAmbiguous(source)).toBe(expected);
  const foreign = { ...invoice, vendorTaxId: { ...invoice.vendorTaxId, value: "001234567", source: "001234567" } };
  const dated = { ...foreign, invoiceDate: { ...invoice.invoiceDate, source, value } };
  expect(checkSource(dated, "").invoice.invoiceDate.unclear).toBe(expected);
});

test("with a valid GSTIN the day comes first, whatever the AI made of it", () => {
  const read = (source: string, value: string) => checkSource({ ...invoice, invoiceDate: { ...invoice.invoiceDate, source, value } }, "").invoice.invoiceDate;
  expect(read("05/12/2026", "2026-05-12")).toMatchObject({ value: "2026-12-05", unclear: false });
  expect(read("5-12-26", "2026-12-05")).toMatchObject({ value: "2026-12-05", unclear: false });
  expect(read("5 Dec 2026", "2026-12-05")).toMatchObject({ value: "2026-12-05", unclear: false });
  const wrongId = { ...invoice, vendorTaxId: { ...invoice.vendorTaxId, value: "29AAKCK4821M1Z9" }, invoiceDate: { ...invoice.invoiceDate, source: "05/12/2026" } };
  expect(checkSource(wrongId, "").invoice.invoiceDate.unclear).toBe(true);
});

const printed = "29AAKCK4821M1Z0 KPC/26-27/0402 05 Dec 2026 PO-1042 Total INR 2 50 1,00,000.00 1,18,000.00 004512007788 DEMO0000451 9,000.00";
const good = toExtracted({ vendor: "kaveri", number: "KPC/26-27/0402", date: "2026-12-05", po: "PO-1042", currency: "INR", tax: "cgst-sgst", lines: [["Part", 2, 50]] });
for (const [key, value, source] of [["invoiceDate", "2026-12-05", "05 Dec 2026"], ["taxableValue", "100000.00", "1,00,000.00"], ["total", "118000.00", "1,18,000.00"], ["cgst", "9000", "9,000.00"], ["sgst", "9000", "9,000.00"]] as const) {
  good[key] = { value, source, page: 1, unclear: false };
}
good.lineItems[0]!.amount = { value: "100000", source: "100000", page: 1, unclear: false };
type Key = Exclude<keyof typeof good, "lineItems">;
const reading = (key: Key, value: string, source = good[key].source!) => checkSource({ ...good, [key]: { ...good[key], value, source } }, printed);

test("a correct reading has no doubts", () => {
  const { invoice, notFound, different } = checkSource(good, printed);
  expect([notFound, different]).toEqual([[], []]);
  expect(invoice).toEqual(good);
});

test.each<[Key, string]>([
  ["invoiceNumber", "KPC/26-27/040"], ["invoiceNumber", "26-27/0402"], ["invoiceDate", "2026-12-06"], ["invoiceDate", "2026-05-12"], ["poReference", "PO-1043"],
  ["vendorTaxId", "29AAKCK4821M1Z1"], ["bankAccountNumber", "004512007789"], ["bankCode", "DEMO0000452"], ["taxableValue", "10000.00"],
  ["total", "118000.50"], ["cgst", "900.00"],
])("the copied text is right but the %s is read as %s", (key, value) => {
  const { invoice, different, sentence } = reading(key, value);
  expect(different).toHaveLength(1);
  expect(invoice[key].unclear).toBe(true);
  expect(sentence).toContain(`does not match the text it was copied from: ${different[0]}`);
});

test("copied text that is only a part of a printed number does not count as found", () => {
  expect(reading("invoiceNumber", "KPC/26-27/040", "KPC/26-27/040").notFound).toEqual(["invoice number"]);
  expect(reading("total", "18000.00", "18,000.00").notFound).toEqual(["total"]);
});

test.each([
  ["1,18,000.00", "118000.00", true], ["118,000.00", "118000", true], ["118.000,00", "118000.00", true], ["₹ 1,18,000/-", "118000", true], ["Rs. 1,180.50", "1180.50", true],
  ["118 000,00", "118000.00", true], ["118,000", "118000", true], ["118.000", "118000", true], ["9% 9,000.00", "9000", true], ["-50,00", "-50.00", true],
  ["1,18,000.00", "11800000", false], ["118.000,00", "118.00", false], ["1,18,000.00", "none", false],
])("%s read as %s: %s", (source, value, right) => {
  expect(checkSource({ ...good, total: { ...good.total, source, value } }, "").different).toEqual(right ? [] : ["total"]);
});
test.each([["2026-12-05", true], ["5th December, 2026", true], ["December 5, 2026", true], ["05-DEC-26", true], ["05/12/2026", true], ["5 de dezembro de 2026", true], ["6 Dec 2026", false], ["5 Nov 2026", false], ["5 Dec 2025", false]])(
  "the date %s: %s", (source, right) => expect(checkSource({ ...good, invoiceDate: { ...good.invoiceDate, source } }, "").different).toEqual(right ? [] : ["invoice date"]));
test("labels copied along with a number are fine", () => {
  expect(reading("invoiceNumber", "KPC/26-27/0402", "Invoice No: KPC/26-27/0402").different).toEqual([]);
  expect(reading("poReference", "1042", "PO-1042").different).toEqual([]);
});

test("the numbers of every line have to be in the PDF", () => {
  const line = good.lineItems[0]!;
  const wrong = { ...good, lineItems: [line, { ...line, quantity: { ...line.quantity, value: "7" }, amount: { ...line.amount, value: "10000" } }] };
  const { invoice, notFound } = checkSource(wrong, printed);
  expect(notFound).toEqual(["line 2 quantity", "line 2 amount"]);
  expect(toFacts(invoice).unclear).toEqual(["line 2 quantity", "line 2 amount"]);
  expect(checkSource(wrong, "").notFound).toEqual([]); // a scan has no text to compare with
});
