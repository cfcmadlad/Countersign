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

/** The same items, each with the same amount. A small difference counts as the same, or adding ₹0.50 would hide a copy. */
function sameItems(a: string, b: string, allowance: number): boolean {
  const items = (key: string) =>
    key.split("|").map((item) => item.split("=")).map(([name, amount]) => ({ name: name!, amount: Number(amount) }))
      .sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : x.amount - y.amount));
  const [left, right] = [items(a), items(b)];
  return a === b || (left.length === right.length && left.every((l, i) => l.name === right[i]!.name && Math.abs(l.amount - right[i]!.amount) <= allowance));
}

function compare(invoice: InvoiceFacts, po: PurchaseOrder | null, earlier: EarlierInvoice, allowance: number): DuplicateMatch {
  const bothPeriods = invoice.periodStart && invoice.periodEnd && earlier.periodStart && earlier.periodEnd;
  const overlaps = bothPeriods ? invoice.periodStart! <= earlier.periodEnd! && earlier.periodStart! <= invoice.periodEnd! : null;
  const same = {
    number: !!invoice.number && !!earlier.number && lookAlikeKey(invoice.number) === lookAlikeKey(earlier.number),
    date: invoice.date !== null && invoice.date === earlier.date,
    items: invoice.lines.length > 0 && sameItems(itemsKey(invoice.lines), earlier.itemsKey, allowance),
    total: invoice.total !== null && earlier.total !== null && Math.abs(invoice.total - earlier.total) <= allowance && invoice.currency === earlier.currency,
    period: overlaps,
  };
  const onSameRecurringPo = !!po?.recurring && po.id === earlier.poId;

  const verdict = (): DuplicateMatch["verdict"] => {
    const exact = invoice.total === earlier.total && itemsKey(invoice.lines) === earlier.itemsKey;
    if (same.number && same.date && same.items && same.total && exact && same.period !== false) {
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
export const compareWithEarlier = (invoice: InvoiceFacts, po: PurchaseOrder | null, earlier: EarlierInvoice[], allowance: number) =>
  earlier
    .map((other) => compare(invoice, po, other, allowance))
    .sort(
      (a, b) =>
        VERDICTS.indexOf(b.verdict) - VERDICTS.indexOf(a.verdict) || (a.earlier.runId < b.earlier.runId ? -1 : 1),
    );
