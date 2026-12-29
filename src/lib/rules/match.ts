import type { InvoiceFacts } from "./facts.ts";
import { words } from "./keys.ts";
import { formatMoney } from "./money.ts";
import type { PoLine, PurchaseOrder } from "./types.ts";

export type PoScore = { poId: number; poNumber: string; score: number; for: string[]; against: string[] };

const POINTS = { currency: 20, items: 40, amount: 25, date: 15 };

/** More than half of the billed words must be in the order. Exactly half is not enough: two services can share "monthly ... service". */
export const looksAlike = (similarity: number) => similarity > 0.5;

/** The order line that shares most words with a billed item. On a tie, the cheapest, so a vague text cannot pick the dearer one. */
export function closestLine(description: string, lines: PoLine[]): { line: PoLine; similarity: number } | null {
  const billed = words(description);
  if (billed.size === 0) return null;
  return lines
    .map((line) => {
      const ordered = words(line.description);
      return { line, similarity: [...billed].filter((word) => ordered.has(word)).length / billed.size };
    })
    .reduce<{ line: PoLine; similarity: number } | null>(
      (best, next) =>
        !best ||
        next.similarity > best.similarity ||
        (next.similarity === best.similarity && next.line.unitPriceMinor < best.line.unitPriceMinor)
          ? next
          : best,
      null,
    );
}

/** How well the billed items fit the order, averaged over the invoice lines. */
function itemSimilarity(invoice: InvoiceFacts, po: PurchaseOrder): number {
  const scores = invoice.lines.map((line) => closestLine(line.description, po.lines)?.similarity ?? 0);
  return scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : 0;
}

function scorePo(invoice: InvoiceFacts, po: PurchaseOrder): PoScore {
  const reasons = { for: [] as string[], against: [] as string[] };
  let score = 0;
  const judge = (fits: boolean, points: number, yes: string, no: string) => {
    if (fits) score += points;
    reasons[fits ? "for" : "against"].push(fits ? yes : no);
  };

  const sameCurrency = invoice.currency === po.currency;
  judge(sameCurrency, POINTS.currency, `Both are in ${po.currency}.`, `The order is in ${po.currency}, the invoice in ${invoice.currency ?? "an unknown currency"}.`);

  const similarity = itemSimilarity(invoice, po);
  score += Math.round(POINTS.items * similarity);
  const items = po.lines.map((line) => line.description).join(", ");
  reasons[looksAlike(similarity) ? "for" : "against"].push(
    `${looksAlike(similarity) ? "The items look alike" : "The items look different"} (${Math.round(similarity * 100)}% of the words match). Ordered: ${items}.`,
  );

  const left = po.valueMinor - po.approvedMinor;
  judge(
    sameCurrency && invoice.taxable !== null && invoice.taxable <= left,
    POINTS.amount,
    `The amount fits the ${formatMoney(left, po.currency)} left on the order.`,
    `The amount does not fit the ${formatMoney(left, po.currency)} left on the order.`,
  );
  judge(
    invoice.date !== null && invoice.date >= po.startDate && invoice.date <= po.endDate,
    POINTS.date,
    "The invoice date is within the order period.",
    `The invoice date is not within the order period, ${po.startDate} to ${po.endDate}.`,
  );
  return { poId: po.id, poNumber: po.number, score, ...reasons };
}

/** Best match first, out of 100. The score only orders the choices: a person picks. */
export const scorePos = (invoice: InvoiceFacts, pos: PurchaseOrder[]) =>
  pos.map((po) => scorePo(invoice, po)).sort((a, b) => b.score - a.score || a.poNumber.localeCompare(b.poNumber));
