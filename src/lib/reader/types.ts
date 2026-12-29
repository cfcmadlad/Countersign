import { z } from "zod";
import { PublicError } from "../errors.ts";
import type { PageImage } from "../pdf/inspect.ts";

const field = (meaning: string) =>
  z
    .object({
      value: z.string().nullable().describe("null if it is not on the page"),
      source: z.string().nullable().describe("the exact characters on the page"),
      page: z.number().int().nullable(),
      unclear: z.boolean().describe("true if the characters are hard to read"),
    })
    .describe(meaning);

const amount = (meaning: string) => field(`${meaning}. Digits and a decimal point only, such as 118000.00`);

export const invoiceSchema = z.object({
  vendorName: field("Name of the company that issued the invoice"),
  vendorTaxId: field("GSTIN or foreign tax ID of the issuer, not of the buyer"),
  invoiceNumber: field("Invoice number, copied exactly"),
  invoiceDate: field("Invoice date as YYYY-MM-DD"),
  servicePeriodStart: field("First day of the billed service period as YYYY-MM-DD"),
  servicePeriodEnd: field("Last day of the billed service period as YYYY-MM-DD"),
  poReference: field("Purchase order number"),
  currency: field("Three-letter currency code, such as INR or USD"),
  lineItems: z.array(
    z.object({
      description: field("What was billed"),
      quantity: amount("Quantity"),
      unitPrice: amount("Price for one unit"),
      amount: amount("Line amount before tax"),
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

export type ExtractedInvoice = z.infer<typeof invoiceSchema>;

export type ReadResult = {
  invoice: ExtractedInvoice;
  model: string;
  inputTokens: number;
  outputTokens: number;
  attempts: number;
};

// The one interface between the app and any AI provider.
export type InvoiceReader = (pages: PageImage[]) => Promise<ReadResult>;

export class ReaderError extends PublicError {
  readonly reason: "rate-limited" | "unavailable" | "invalid-answer" | "refused";
  attempts = 1; // failed calls also count toward the daily limit
  constructor(reason: ReaderError["reason"], message: string) {
    super(message);
    this.reason = reason;
  }
}
