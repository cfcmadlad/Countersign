import { itemsKey, type InvoiceFacts } from "./facts.ts";
import { lookAlikeKey } from "./keys.ts";
import type { EarlierInvoice, PurchaseOrder } from "./types.ts";

// Weakest first.
const VERDICTS = ["different", "monthly", "mixed", "copy-of-held", "copy-of-approved"] as const;

export type DuplicateMatch = {
  verdict: (typeof VERDICTS)[number];
  earlier: EarlierInvoice;
  same: { number: boolean; date: boolean; items: boolean; total: boolean; period: boolean | null };
};

function compare(invoice: InvoiceFacts, po: PurchaseOrder | null, earlier: EarlierInvoice): DuplicateMatch {
  const bothPeriods = invoice.periodStart && invoice.periodEnd && earlier.periodStart && earlier.periodEnd;
  const overlaps = bothPeriods ? invoice.periodStart! <= earlier.periodEnd! && earlier.periodStart! <= invoice.periodEnd! : null;
  const same = {
    number: !!invoice.number && !!earlier.number && lookAlikeKey(invoice.number) === lookAlikeKey(earlier.number),
    date: invoice.date !== null && invoice.date === earlier.date,
    items: invoice.lines.length > 0 && itemsKey(invoice.lines) === earlier.itemsKey,
    total: invoice.total !== null && invoice.total === earlier.total && invoice.currency === earlier.currency,
    period: overlaps,
  };
  const onSameRecurringPo = !!po?.recurring && po.id === earlier.poId;

  const verdict = (): DuplicateMatch["verdict"] => {
    if (same.number && same.date && same.items && same.total && same.period !== false) {
      // Only an approved invoice proves that this one was already accepted. A held one may be the fake.
      return earlier.decision === "APPROVE" ? "copy-of-approved" : "copy-of-held";
    }
    if (same.number) return "mixed";
    if (onSameRecurringPo && same.period === false) return "monthly";
    if (onSameRecurringPo && same.period) return "mixed";
    return same.total && (same.date || same.items) ? "mixed" : "different";
  };
  return { verdict: verdict(), earlier, same };
}

/** Compares with every earlier invoice. Strongest sign first, and always in the same order. */
export const compareWithEarlier = (invoice: InvoiceFacts, po: PurchaseOrder | null, earlier: EarlierInvoice[]) =>
  earlier
    .map((other) => compare(invoice, po, other))
    .sort(
      (a, b) =>
        VERDICTS.indexOf(b.verdict) - VERDICTS.indexOf(a.verdict) || (a.earlier.runId < b.earlier.runId ? -1 : 1),
    );
