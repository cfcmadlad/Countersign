import { PublicError } from "../errors.ts";
import type { PageImage } from "../pdf/inspect.ts";

export type ExtractedField = {
  value: string | null; // null if it is not on the page
  source: string | null; // the exact characters on the page
  page: number | null;
  unclear: boolean;
};
export type ExtractedInvoice = Record<
  | "vendorName" | "vendorTaxId" | "invoiceNumber" | "invoiceDate" | "servicePeriodStart" | "servicePeriodEnd" | "poReference" | "currency"
  | "taxableValue" | "cgst" | "sgst" | "igst" | "otherTax" | "total" | "bankAccountNumber" | "bankCode",
  ExtractedField
> & { lineItems: Record<"description" | "quantity" | "unitPrice" | "amount", ExtractedField>[] };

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
