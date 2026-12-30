import type { ExtractedInvoice } from "./reader/types.ts";
import { KEY_FIELDS, OTHER_CHECKED_FIELDS } from "./rules/facts.ts";
import type { RuleResult } from "./rules/types.ts";

/** A text to point at on the invoice. "near" is printed in the same row, for amounts that are printed more than once. */
export type Mark = { text: string; near: string | null; kind: "problem" | "order" | "hidden" };
type Field = Exclude<keyof ExtractedInvoice, "lineItems">;

const NEAR: Partial<Record<Field, string>> = { taxableValue: "Taxable value", cgst: "CGST", sgst: "SGST", igst: "IGST", total: "Total" };
export const nearOf = (field: string) => NEAR[field as Field] ?? null;

/** Where a problem is printed: the values that caused a hold or a rejection, and the order number for reference. */
export function marksFor(fields: ExtractedInvoice | null, rules: Pick<RuleResult, "ruleId" | "result" | "sentence" | "numbers" | "evidence">[]): Mark[] {
  if (!fields) return [];
  const problems = rules.filter((rule) => rule.result === "hold" || rule.result === "reject");
  if (problems.length === 0) return [];
  const marks: Mark[] = [];
  const add = (text: string | null | undefined, near: string | null = null, kind: Mark["kind"] = "problem") => {
    if (text && !marks.some((mark) => mark.text === text && mark.near === near)) marks.push({ text, near, kind });
  };
  const field = (...keys: Field[]) => keys.forEach((key) => add(fields[key].source, nearOf(key)));
  const line = (index: number, key: "description" | "quantity" | "unitPrice" | "amount") => {
    const item = fields.lineItems[index];
    if (item) add(item[key].source ?? item.description.source, key === "description" ? null : item.description.source);
  };

  for (const { ruleId, sentence, numbers, evidence } of problems) {
    switch (ruleId) {
      case "hidden-text": String(numbers.hiddenText).split(" / ").forEach((text) => add(text, null, "hidden")); break;
      case "bank-details": field(numbers.accountOnInvoice !== numbers.accountOnFile && numbers.accountOnInvoice ? "bankAccountNumber" : "bankCode"); break;
      case "vendor": field(fields.vendorTaxId.source && !("nameOnInvoice" in numbers) ? "vendorTaxId" : "vendorName"); break;
      case "gstin": field("vendorTaxId"); break;
      case "duplicate": field("invoiceNumber"); break;
      case "po-found": case "po-open": field("poReference"); break;
      case "currency": field("currency"); break;
      case "dates": field(...("invoiceDate" in numbers ? ["invoiceDate" as const] : ["servicePeriodStart" as const, "servicePeriodEnd" as const])); break;
      case "total-arithmetic": field("total"); break;
      case "gst-charged": field("cgst", "sgst", "igst", "otherTax"); break;
      case "po-balance": field("taxableValue"); break;
      case "unclear-fields": {
        const names = String(numbers.unclear).split(", ");
        for (const [key, label] of Object.entries({ ...KEY_FIELDS, ...OTHER_CHECKED_FIELDS })) if (names.includes(label)) field(key as Field);
        break;
      }
      case "line-arithmetic":
      case "items-match": {
        for (const [, number, rest] of sentence.matchAll(/Line (\d+)(.*?)(?= Line \d+|$)/g)) {
          line(Number(number) - 1, ruleId === "line-arithmetic" ? "amount" : / costs | each, ordered at /.test(rest!) ? "unitPrice" : / is billed at | billed, .* at the ordered /.test(rest!) ? "amount" : "description");
        }
        if (/(?:^|\. )(?:The lines add up|Lines total)/.test(sentence)) field("taxableValue");
        const compared = Array.isArray(evidence) ? (evidence as { ordered: { description: string } | null }[]) : [];
        for (const [, item] of sentence.matchAll(/\S+ of "([^"]*)"(?:, but| billed,)/g)) compared.forEach((c, index) => c.ordered?.description === item && line(index, "quantity"));
      }
    }
  }
  // The grey box, unless the order number itself is the problem.
  if (!marks.some((mark) => mark.text === fields.poReference.source)) add(fields.poReference.source, null, "order");
  return marks;
}
