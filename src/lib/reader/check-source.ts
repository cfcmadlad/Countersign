import { KEY_FIELDS, realDate } from "../rules/facts.ts";
import { gstinProblem } from "../rules/gstin.ts";
import { alphanumericOrNull } from "../rules/keys.ts";
import type { ExtractedInvoice } from "./types.ts";

const squash = (text: string) => text.replace(/\s+/g, "").toUpperCase();

const pad = (part: string) => part.padStart(2, "0");

/** 05/12/2026 as 5 December. Indian invoices write the day first. */
function dayFirst(source: string | null): string | null {
  const [, day, month, year] = source?.match(/^\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\s*$/) ?? [];
  return day && month && year ? realDate(`${year.length === 2 ? `20${year}` : year}-${pad(month)}-${pad(day)}`) : null;
}

/** 03/04/2026 can be 3 April or 4 March, so without an Indian tax ID nobody should guess. */
export function dateIsAmbiguous(source: string | null): boolean {
  const parts = source?.match(/^\s*(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}\s*$/);
  if (!parts) return false;
  const [first, second] = [Number(parts[1]), Number(parts[2])];
  return first <= 12 && second <= 12 && first !== second;
}

/**
 * Checks the AI against the PDF's own text. If the characters it says it copied are not in the file,
 * the field is marked unclear, so a person looks at it. A scan has no text to compare with.
 */
export function checkSource(invoice: ExtractedInvoice, visibleText: string) {
  const text = squash(visibleText);
  const checked: ExtractedInvoice = { ...invoice };
  const taxId = alphanumericOrNull(invoice.vendorTaxId.value);
  const indian = taxId !== null && gstinProblem(taxId) === null;
  if (indian) {
    for (const key of ["invoiceDate", "servicePeriodStart", "servicePeriodEnd"] as const) {
      const value = dayFirst(invoice[key].source);
      if (value) checked[key] = { ...invoice[key], value };
    }
  }
  let compared = 0;
  const notFound: string[] = [];
  for (const [key, label] of Object.entries(KEY_FIELDS) as [keyof typeof KEY_FIELDS, string][]) {
    const field = checked[key];
    if (field.value === null) continue;
    let unclear = field.unclear || (key === "invoiceDate" && !indian && dateIsAmbiguous(field.source));
    if (text) {
      compared++;
      const source = squash(field.source ?? "");
      if (!source || !text.includes(source)) {
        notFound.push(label);
        unclear = true;
      }
    }
    checked[key] = { ...field, unclear };
  }
  const sentence = !text
    ? "The check against the PDF's own text is not available, because this is a scan."
    : notFound.length
      ? `Not found in the PDF's own text: ${notFound.join(", ")}. A person has to check.`
      : `All ${compared} key fields were also found in the PDF's own text.`;
  return { invoice: checked, compared, notFound, sentence };
}
