import { z } from "zod";
import type { ExtractedField, ExtractedInvoice } from "./types.ts";

// The form the AI fills in. It is as short as possible, because most of the waiting time is the AI writing:
// a field that is not on the page is left out, and so are "page 1" and "easy to read".
const field = (meaning: string) =>
  z
    .object({
      value: z.string(),
      source: z.string().describe("the exact characters on the page"),
      page: z.number().int().optional().describe("only if it is not page 1"),
      unclear: z.boolean().optional().describe("only if the characters are hard to read"),
    })
    .optional()
    .describe(meaning);
const amount = (meaning: string) => field(`${meaning}. Value: digits and a decimal point only, such as 118000.00`);
const number = (meaning: string) => z.string().optional().describe(`${meaning}. Digits and a decimal point only`);

export const answerSchema = z.object({
  vendorName: field("Name of the company that issued the invoice"),
  vendorTaxId: field("GSTIN or foreign tax ID of the issuer, not of the buyer"),
  invoiceNumber: field("Invoice number, copied exactly"),
  invoiceDate: field("Invoice date. Value: YYYY-MM-DD"),
  servicePeriodStart: field("First day of the billed service period. Value: YYYY-MM-DD"),
  servicePeriodEnd: field("Last day of the billed service period. Value: YYYY-MM-DD"),
  poReference: field("Purchase order number"),
  currency: field("Value: three-letter currency code, such as INR or USD"),
  lineItems: z.array(
    z.object({
      description: z.string().describe("What was billed, copied exactly"),
      quantity: number("Quantity"),
      unitPrice: number("Price for one unit"),
      amount: number("Line amount before tax"),
    }),
  ),
  taxableValue: amount("Total before tax"),
  cgst: amount("CGST amount"),
  sgst: amount("SGST amount"),
  igst: amount("IGST amount"),
  otherTax: amount("Any other tax amount"),
  total: amount("Final total including tax"),
  bankAccountNumber: field("Bank account number or IBAN to pay into"),
  bankCode: field("IFSC, SWIFT or routing code"),
});

type Answer = z.infer<typeof answerSchema>;

/** Fills in what the AI left out, so the rest of the app always sees every field. */
export function toInvoice({ lineItems, ...answer }: Answer): ExtractedInvoice {
  const full = (f: Answer["total"]): ExtractedField =>
    f ? { value: f.value, source: f.source, page: f.page ?? 1, unclear: f.unclear ?? false } : { value: null, source: null, page: null, unclear: false };
  const plain = (value: string | undefined) => full(value === undefined ? undefined : { value, source: value });
  const keys = Object.keys(answerSchema.shape).filter((key) => key !== "lineItems") as (keyof typeof answer)[];
  return {
    ...(Object.fromEntries(keys.map((key) => [key, full(answer[key])])) as Omit<ExtractedInvoice, "lineItems">),
    lineItems: lineItems.map((line) => ({
      description: plain(line.description), quantity: plain(line.quantity), unitPrice: plain(line.unitPrice), amount: plain(line.amount),
    })),
  };
}
