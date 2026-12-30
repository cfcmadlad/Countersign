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

/** The model name of a run that used a saved reading. Such a run is left out of the reading times. */
export const SAVED_READING = "saved reading";
export const SAVED_READING_SENTENCE = "AI reader busy. Used the reading of this sample saved on 30 December.";

// The one interface between the app and any AI provider.
/** "onRetry" is told before each new attempt, with its number and how many there can be. */
export type InvoiceReader = (pages: PageImage[], onRetry?: (attempt: number, most: number) => Promise<unknown>) => Promise<ReadResult>;

export class ReaderError extends PublicError {
  readonly reason: "rate-limited" | "unavailable" | "invalid-answer" | "refused";
  attempts = 1; // failed calls also count toward the daily limit
  /** How long the service told us to wait. */
  waitMs: number | null = null;
  constructor(reason: ReaderError["reason"], message: string) {
    super(message);
    this.reason = reason;
  }
}
