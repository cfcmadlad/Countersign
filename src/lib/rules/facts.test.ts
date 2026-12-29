import { expect, test } from "vitest";
import { toExtracted } from "../seed/invoice.ts";
import type { ExtractedInvoice } from "../reader/types.ts";
import { itemsKey, realDate, toFacts } from "./facts.ts";

// Turning the AI's text into facts. Anything that is not certain must become null, never a guess.
const read = (change: (invoice: ExtractedInvoice) => void = () => {}) => {
  const extracted = toExtracted({ vendor: "kaveri", number: "A-1", date: "2026-12-10", po: "PO-1042", currency: "INR", tax: "cgst-sgst", lines: [["Part", 2, 50]] });
  change(extracted);
  return toFacts(extracted);
};

test("a clean invoice", () => {
  expect(read()).toEqual({
    vendorName: "Kaveri Precision Castings Pvt Ltd", vendorTaxId: "29AAKCK4821M1Z0", number: "A-1", date: "2026-12-10", periodStart: null, periodEnd: null,
    poReference: "PO-1042", currency: "INR", lines: [{ description: "Part", quantity: "2", unitPrice: "50.00", amount: 100_00 }],
    taxable: 100_00, cgst: 9_00, sgst: 9_00, igst: null, otherTax: null, total: 118_00, bankAccount: "004512007788", bankCode: "DEMO0000451", unclear: [],
  });
});

test.each(["2026-12-10", "2028-02-29"])("%s is a date", (text) => expect(realDate(text)).toBe(text));
test.each(["2026-02-29", "2026-13-01", "10/12/2026", "2026-12-1", "26-12-10", "x2026-12-10", "2026-12-10x", "2026-12-10T00:00", "2026-12", "2026", "", null])(
  "%s is not a date", (text) => expect(realDate(text)).toBeNull());

test.each([[" inr ", "INR"], ["usd", "USD"], ["Rs", null], ["RUPEES", null], ["US$", null], ["X INR", null], [null, null], ["  ", null]])(
  "currency %j is read as %s", (text, expected) => expect(read((i) => (i.currency.value = text)).currency).toBe(expected));

test("spaces and punctuation are ignored in numbers used for comparing", () => {
  const facts = read((i) => {
    i.vendorTaxId.value = "29 aakck4821m1z0";
    i.bankAccountNumber.value = "0045-1200 7788";
    i.bankCode.value = "--";
    i.invoiceNumber.value = "  A-1 ";
  });
  expect(facts).toMatchObject({ vendorTaxId: "29AAKCK4821M1Z0", bankAccount: "004512007788", bankCode: null, number: "A-1" });
});

test("a lone total is the value before tax only when no tax of any kind is shown", () => {
  const only = (tax: "cgst" | "sgst" | "igst" | "otherTax" | null) =>
    read((i) => {
      i.taxableValue.value = null;
      for (const key of ["cgst", "sgst", "igst", "otherTax"] as const) i[key].value = key === tax ? "unreadable" : null;
    }).taxable;
  expect(only(null)).toBe(118_00);
  for (const tax of ["cgst", "sgst", "igst", "otherTax"] as const) expect(only(tax)).toBeNull();
  expect(read((i) => (i.taxableValue.value = "?")).taxable).toBeNull();
});

test("unclear key fields are named", () => {
  expect(read((i) => { i.total.unclear = true; i.bankAccountNumber.unclear = true; i.vendorName.unclear = true; }).unclear).toEqual(["total", "bank account"]);
});

test("a line without a description or amount stays incomplete", () => {
  const { lines } = read((i) => { i.lineItems[0]!.description.value = null; i.lineItems[0]!.amount.value = null; });
  expect(lines).toEqual([{ description: "", quantity: "2", unitPrice: "50.00", amount: null }]);
});

test("the items key ignores line order but not the item or its amount", () => {
  const a = { description: "Box", quantity: "1", unitPrice: "1", amount: 100 };
  const b = { ...a, description: "Lid" };
  expect(itemsKey([a, b])).toBe(itemsKey([b, a]));
  expect(new Set([itemsKey([a]), itemsKey([b]), itemsKey([{ ...a, amount: 101 }]), itemsKey([{ ...a, amount: null }]), itemsKey([a, a])]).size).toBe(5);
});
