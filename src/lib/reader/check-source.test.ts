import { expect, test } from "vitest";
import { toExtracted } from "../seed/invoice.ts";
import { checkSource, dateIsAmbiguous } from "./check-source.ts";

const invoice = toExtracted({ vendor: "kaveri", number: "A-1", date: "2026-12-10", po: "PO-1042", currency: "INR", tax: "cgst-sgst", lines: [["Part", 2, 50]] });
const text = "29AAKCK4821M1Z0 A-1 2026-12-10 PO- 1042 Total (INR) 100.00 118.00 0045 1200 7788";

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

test.each([["03/04/2026", true], ["3-4-26", true], ["03.04.2026", true], ["04/04/2026", false], ["13/04/2026", false], ["04/13/2026", false], ["2026-03-04", false], ["3 Apr 2026", false], [null, false]])(
  "%s ambiguous: %s", (source, expected) => {
    expect(dateIsAmbiguous(source)).toBe(expected);
    const foreign = { ...invoice, vendorTaxId: { ...invoice.vendorTaxId, value: "001234567" } };
    const dated = { ...foreign, invoiceDate: { ...invoice.invoiceDate, source } };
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
