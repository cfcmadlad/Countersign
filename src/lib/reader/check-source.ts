import { KEY_FIELDS, LINE_NUMBERS, OTHER_CHECKED_FIELDS, realDate } from "../rules/facts.ts";
import { gstinProblem } from "../rules/gstin.ts";
import { alphanumericOrNull } from "../rules/keys.ts";
import { parseMoney } from "../rules/money.ts";
import { canBeDate, isPrinted, isSameCode, printedAmounts } from "./printed-values.ts";
import type { ExtractedInvoice } from "./types.ts";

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

type Checked = keyof typeof KEY_FIELDS | keyof typeof OTHER_CHECKED_FIELDS;

/** Whether the value we would use follows from the characters the AI says it copied. */
function matchesSource(key: Checked, value: string, source: string): boolean {
  if (key === "currency") return true; // "₹" and "Rs." do not contain the letters INR
  if (key === "invoiceDate") return realDate(value) === null || canBeDate(source, value); // a rule holds a date that is not real
  if (key === "invoiceNumber") return isSameCode(source, value, false);
  if (key === "vendorTaxId" || key === "bankAccountNumber" || key === "bankCode" || key === "poReference") return isSameCode(source, value, true);
  const amount = parseMoney(value);
  return amount !== null && printedAmounts(source).has(Math.abs(amount));
}

/**
 * Checks the AI twice, in code. The characters it says it copied must be in the PDF, and the value it made of them must
 * follow from them. If not, the field is marked unclear, so a person looks at it. A scan has no text to compare with, so
 * there only the second check is possible.
 */
export function checkSource(invoice: ExtractedInvoice, visibleText: string) {
  const hasText = visibleText.trim() !== "";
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
  const different: string[] = [];
  for (const [key, label] of Object.entries({ ...KEY_FIELDS, ...OTHER_CHECKED_FIELDS }) as [Checked, string][]) {
    const field = checked[key];
    if (field.value === null) continue;
    let unclear = field.unclear || (key === "invoiceDate" && !indian && dateIsAmbiguous(field.source));
    if (hasText) {
      if (key in KEY_FIELDS) compared++;
      if (!isPrinted(visibleText, field.source ?? "")) {
        notFound.push(label);
        unclear = true;
      }
    }
    if (field.source !== null && !matchesSource(key, field.value, field.source)) {
      different.push(label);
      unclear = true;
    }
    checked[key] = { ...field, unclear };
  }

  if (hasText) {
    // The AI returns the numbers of a line without the copied characters, so the PDF itself has to contain each of them.
    const printed = printedAmounts(visibleText);
    checked.lineItems = invoice.lineItems.map((line, i) => {
      const result = { ...line };
      for (const [key, label] of Object.entries(LINE_NUMBERS) as [keyof typeof LINE_NUMBERS, string][]) {
        const value = line[key].value;
        if (value === null || printed.has(Math.round(Math.abs(Number(value.replaceAll(",", ""))) * 100))) continue;
        notFound.push(`line ${i + 1} ${label}`);
        result[key] = { ...line[key], unclear: true };
      }
      return result;
    });
  }

  const sentences = [
    !hasText
      ? "The check against the PDF's own text is not available, because this is a scan."
      : notFound.length
        ? `Not found in the PDF's own text: ${notFound.join(", ")}. A person has to check.`
        : `All ${compared} key fields were also found in the PDF's own text.`,
    ...(different.length ? [`The value does not match the text it was copied from: ${different.join(", ")}.`] : []),
  ];
  return { invoice: checked, compared, notFound, different, sentence: sentences.join(" ") };
}
