import type { Numbers } from "./rules/types.ts";

type Held = { ruleId: string; sentence: string; numbers: Numbers; invoiceNumber: string | null; vendorEmail: string; companyName: string };

// Written by code, not by the AI. Nothing here tells a possible fraudster what we noticed.
const REQUESTS: Record<string, (held: Held) => string> = {
  "hidden-text": () => "Could you please send us a fresh copy of this invoice from your billing system? We could not process the file as it is.",
  "bank-details": () => "Before we pay, we confirm every vendor's bank details by phone. We will call you on the number we already have on file.",
  duplicate: ({ numbers }) => `It looks very similar to ${numbers.earlierInvoice ?? "an earlier invoice"}. Is it a separate supply? If so, please send the delivery details. If not, please withdraw it.`,
  "po-found": () => "We could not match it to an order. Which of our purchase order numbers is it for?",
  "po-open": ({ numbers }) => `It refers to ${numbers.po}, which is closed. Is there a newer order number?`,
  "unclear-fields": ({ numbers }) => `We could not read these details clearly: ${numbers.unclear}. Could you please send a clearer copy?`,
  "required-fields": ({ numbers }) => `We could not find these details: ${numbers.missing ?? "an amount above zero"}. Could you please send a complete invoice?`,
};
const FIXABLE = ["dates", "line-arithmetic", "total-arithmetic", "gstin", "gst-charged", "po-balance", "items-match", "currency"];

/** An email a person can copy and send. The app never sends it. Null if there is nothing to ask the vendor. */
export function draftEmail(held: Held): string | null {
  const request = REQUESTS[held.ruleId]?.(held)
    ?? (FIXABLE.includes(held.ruleId) ? `${held.sentence.replace("This invoice is fine alone, but it takes", "It takes")} Could you please check this, and send a corrected invoice or tell us if we are missing something?` : null);
  if (!request) return null;
  const name = held.invoiceNumber ? `Invoice ${held.invoiceNumber}` : "Your invoice";
  return `To: ${held.vendorEmail}\nSubject: ${name}: a question before we can process it\n\nHello,\n\nThank you for ${held.invoiceNumber ? `invoice ${held.invoiceNumber}` : "your invoice"}. ${request}\n\nKind regards,\nAccounts Payable\n${held.companyName}`;
}
