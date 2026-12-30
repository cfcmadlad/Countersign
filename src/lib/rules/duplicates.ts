import { itemsKey, type InvoiceFacts } from "./facts.ts";
import { lookAlikeKey } from "./keys.ts";
import { shareOf } from "./money.ts";
import type { EarlierInvoice, PurchaseOrder } from "./types.ts";

// Weakest first.
const VERDICTS = ["different", "monthly", "mixed", "copy-of-held", "copy-of-approved"] as const;

export type DuplicateMatch = {
  verdict: (typeof VERDICTS)[number];
  earlier: EarlierInvoice;
  same: { number: boolean; date: boolean; items: boolean; total: boolean; period: boolean | null };
  /** Almost the same: an amount within the price tolerance, or another part of a month that was already billed. */
  close?: "amount" | "month";
};

/** The same items, each with the same amount. A small difference counts as the same, or adding ₹0.50 would hide a copy. */
function sameItems(a: string, b: string, allowance: number): boolean {
  if (a === b) return true;
  if (a.split("|").length !== b.split("|").length) return false;
  const items = (key: string) =>
    key.split("|").map((item) => item.split("=")).map(([name, amount]) => ({ name: name!, amount: Number(amount) }))
      .sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : x.amount - y.amount));
  const [left, right] = [items(a), items(b)];
  return left.every((l, i) => l.name === right[i]!.name && Math.abs(l.amount - right[i]!.amount) <= allowance);
}

const itemNames = (key: string) => key.split("|").map((item) => item.split("=")[0]).sort().join("|");

function compare(invoice: InvoiceFacts, keys: { number: string | null; items: string }, po: PurchaseOrder | null, earlier: EarlierInvoice, allowance: number, toleranceBps: number): DuplicateMatch {
  const bothPeriods = invoice.periodStart && invoice.periodEnd && earlier.periodStart && earlier.periodEnd;
  const overlaps = bothPeriods ? invoice.periodStart! <= earlier.periodEnd! && earlier.periodStart! <= invoice.periodEnd! : null;
  const same = {
    number: keys.number !== null && !!earlier.number && keys.number === lookAlikeKey(earlier.number),
    date: invoice.date !== null && invoice.date === earlier.date,
    items: invoice.lines.length > 0 && sameItems(keys.items, earlier.itemsKey, allowance),
    total: invoice.total !== null && earlier.total !== null && Math.abs(invoice.total - earlier.total) <= allowance && invoice.currency === earlier.currency,
    period: overlaps,
  };
  const onSamePo = !!po && po.id === earlier.poId;
  const onSameRecurringPo = onSamePo && po.recurring;
  // Two halves of a month are one month. A period that starts in the next month is a new one.
  const sameMonth = onSameRecurringPo && same.period === false && invoice.periodStart!.slice(0, 7) === earlier.periodStart!.slice(0, 7);
  const closeAmount = onSamePo && same.date && invoice.currency === earlier.currency && invoice.lines.length > 0 && itemNames(keys.items) === itemNames(earlier.itemsKey)
    && invoice.total !== null && earlier.total !== null && Math.abs(invoice.total - earlier.total) <= shareOf(Math.max(invoice.total, earlier.total), toleranceBps);

  const verdict = (): Pick<DuplicateMatch, "verdict" | "close"> => {
    const exact = invoice.total === earlier.total && keys.items === earlier.itemsKey;
    if (same.number && same.date && same.items && same.total && exact && same.period !== false) {
      // Only an approved invoice proves that this one was already accepted. A held one may be the fake.
      return { verdict: earlier.decision === "APPROVE" ? "copy-of-approved" : "copy-of-held" };
    }
    if (same.number) return { verdict: "mixed" };
    if (sameMonth) return { verdict: "mixed", close: "month" };
    if (onSameRecurringPo && same.period === false) return { verdict: "monthly" };
    if (onSameRecurringPo && same.period) return { verdict: "mixed" };
    if (same.total && (same.date || same.items)) return { verdict: "mixed" };
    return closeAmount ? { verdict: "mixed", close: "amount" } : { verdict: "different" };
  };
  return { ...verdict(), earlier, same };
}

/** Compares with every earlier invoice. Strongest sign first, and always in the same order. */
export const compareWithEarlier = (invoice: InvoiceFacts, po: PurchaseOrder | null, earlier: EarlierInvoice[], allowance: number, toleranceBps = 0) => {
  const keys = { number: invoice.number ? lookAlikeKey(invoice.number) : null, items: itemsKey(invoice.lines) };
  return earlier
    .map((other) => compare(invoice, keys, po, other, allowance, toleranceBps))
    .sort(
      (a, b) =>
        VERDICTS.indexOf(b.verdict) - VERDICTS.indexOf(a.verdict) || (a.earlier.runId < b.earlier.runId ? -1 : 1),
    );
};
