import { itemsKey, type InvoiceFacts } from "./facts.ts";
import { lookAlikeKey } from "./keys.ts";
import type { EarlierInvoice, PurchaseOrder } from "./types.ts";

export type DuplicateMatch = {
  verdict: "different" | "monthly" | "mixed" | "duplicate";
  earlier: EarlierInvoice;
  same: { number: boolean; date: boolean; items: boolean; total: boolean; period: boolean | null };
};

const STRENGTH = { different: 0, monthly: 1, mixed: 2, duplicate: 3 };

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
    if (same.number && same.date && same.items && same.total && same.period !== false) return "duplicate";
    if (same.number) return "mixed";
    if (onSameRecurringPo && same.period === false) return "monthly";
    if (onSameRecurringPo && same.period) return "mixed";
    return same.items && same.total ? "mixed" : "different";
  };
  return { verdict: verdict(), earlier, same };
}

/** The strongest sign of a duplicate among the vendor's earlier invoices. */
export function strongestDuplicate(invoice: InvoiceFacts, po: PurchaseOrder | null, earlier: EarlierInvoice[]) {
  return earlier
    .map((other) => compare(invoice, po, other))
    .reduce<DuplicateMatch | null>((best, next) => (!best || STRENGTH[next.verdict] > STRENGTH[best.verdict] ? next : best), null);
}
