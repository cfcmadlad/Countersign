// Compares the saved readings of the sealed sets with the answers. No AI. The scoring is the same as in scripts/evaluate.ts.
//   node scripts/score-sealed.ts D:/Countersign-sealed
import { readFileSync, writeFileSync } from "node:fs";
import type { ExtractedInvoice } from "../src/lib/reader/types.ts";

type Values = Record<string, string | null>;
type Line = { description: string; quantity: number | null; unitPrice: number | null; amount: number | null };
const root = process.argv[2]!;
const text = (n: number | null | undefined) => (n === null || n === undefined ? null : n.toFixed(2));
const tax = (n: number | null | undefined) => (n ? n.toFixed(2) : null); // the answers write a tax that is not charged as 0
const lines = (all: Line[]): Values => Object.fromEntries([["number of lines", String(all.length)], ...all.flatMap((line, i) => [
  [`line ${i + 1} description`, line.description], [`line ${i + 1} quantity`, text(line.quantity)], [`line ${i + 1} unitPrice`, text(line.unitPrice)], [`line ${i + 1} amount`, text(line.amount)],
])]) as Values;

const answers: Record<string, (document: string) => Values> = {
  "real-final": (document) => {
    const a = JSON.parse(readFileSync(`${root}/real-invoices-final-sealed/real-final/answers/answers.json`, "utf8"))[document];
    return { invoiceNumber: a.invoiceNumber, invoiceDate: a.date, vendorTaxId: a.supplierTaxId, currency: a.currency, taxableValue: text(a.netAmount), otherTax: tax(a.vat), total: text(a.total), ...lines(a.lines) };
  },
  invoicelm: (document) => {
    const a = JSON.parse(JSON.parse(readFileSync(`${root}/invoicelm test invoices/answers/${document.replace(".jpg", ".json")}`, "utf8")).label);
    return {
      invoiceNumber: a.invoice_number, invoiceDate: a.invoice_date, vendorTaxId: a.supplier.gstin, taxableValue: text(a.totals.taxable_value), cgst: tax(a.totals.cgst), sgst: tax(a.totals.sgst), igst: tax(a.totals.igst), total: text(a.totals.grand_total),
      ...lines(a.line_items.map((l: { description: string; quantity: number; rate: number; taxable_value: number }) => ({ description: l.description, quantity: l.quantity, unitPrice: l.rate, amount: l.taxable_value }))),
    };
  },
};
const tidy = (value: string | null) =>
  value && /^(0|[1-9][\d,]*)(\.\d+)?$/.test(value) ? String(Number(value.replaceAll(",", ""))) : (value?.replaceAll(/\s+/g, " ").trim().toLowerCase() ?? null);
const isTax = (key: string) => ["cgst", "sgst", "igst", "otherTax"].includes(key);

for (const [set, answerOf] of Object.entries(answers)) {
  const { documents, commit } = JSON.parse(readFileSync(`evaluation/results/sealed-${set}-readings.json`, "utf8")) as { commit: string; documents: Record<string, { read: ExtractedInvoice; used: ExtractedInvoice }> };
  const total: Record<string, [right: number, of: number]> = {};
  const wrong: { document: string; field: string; printed: string | null; read: string | null; markedUnclear: boolean }[] = [];
  for (const [document, { read, used }] of Object.entries(documents)) {
    for (const [key, printed] of Object.entries(answerOf(document))) {
      const [, number, column] = /^line (\d+) (\w+)$/.exec(key) ?? [];
      const at = (invoice: ExtractedInvoice) => (number ? invoice.lineItems[Number(number) - 1]?.[column as "amount"] : invoice[key as "total"]);
      let got = key === "number of lines" ? String(read.lineItems.length) : (at(read)?.value ?? null);
      if (isTax(key) && got !== null && Number(got) === 0) got = null;
      const group = number ? `line ${column}` : key;
      const [right, of] = (total[group] ??= [0, 0]);
      const ok = tidy(printed) === tidy(got);
      total[group] = [right + Number(ok), of + 1];
      if (!ok) wrong.push({ document, field: key, printed, read: got, markedUnclear: at(used)?.unclear ?? false });
    }
  }
  const [right, of] = Object.values(total).reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0]);
  console.log(`\n${set}: ${right} of ${of} fields right, ${Object.keys(documents).length} documents`);
  console.table(Object.fromEntries(Object.entries(total).map(([key, [a, b]]) => [key, `${a} of ${b}`])));
  wrong.forEach((w) => console.log(`  ${w.document} ${w.field}: printed ${w.printed}, read ${w.read}${w.markedUnclear ? " (marked unclear)" : ""}`));
  writeFileSync(`evaluation/results/sealed-${set}-score.json`, JSON.stringify({ set, readingsCommit: commit, right, of, perField: total, wrong }, null, 1) + "\n");
}
