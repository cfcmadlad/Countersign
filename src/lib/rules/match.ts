import type { InvoiceFacts } from "./facts.ts";
import { numbersIn, words } from "./keys.ts";
import { formatMoney } from "./money.ts";
import type { PoLine, PurchaseOrder } from "./types.ts";

export type PoScore = { poId: number; poNumber: string; score: number; for: string[]; against: string[] };

const POINTS = { currency: 20, items: 40, amount: 25, date: 15 };

/** Exactly half of the words is not enough: two services can share "monthly ... service". */
export const looksAlike = (similarity: number) => similarity > 0.5;

type Similarity = { similarity: number; shared: string[] };
const known = new Map<string, Similarity>(); // several rules ask about the same two names

function similarity(billed: string, ordered: string): Similarity {
  const key = `${billed}\n${ordered}`;
  let result = known.get(key);
  if (!result) {
    if (known.size > 5000) known.clear(); // a server runs for a long time
    known.set(key, (result = compareNames(billed, ordered)));
  }
  return result;
}

/**
 * How well two item names fit, from 0 to 1. Above 0.5 they count as the same item, which needs all three:
 * 75% of the ordered words, or more than half of the billed words, are shared. Suppliers add codes of their own.
 * At least two words are shared, so "Precision" alone is not "Precision actuator assembly".
 * No ordered number is replaced by another: bearing 6206 is not bearing 6205.
 */
function compareNames(billedText: string, orderedText: string): Similarity {
  const [billed, ordered] = [words(billedText), words(orderedText)];
  const shared = [...billed].filter((word) => ordered.has(word));
  if (shared.length === 0) return { similarity: 0, shared };
  const [ofBilled, ofOrdered] = [shared.length / billed.size, shared.length / ordered.size];
  const [billedNumbers, orderedNumbers] = [numbersIn(billedText), numbersIn(orderedText)];
  const otherNumber = billedNumbers.size > 0 && [...orderedNumbers].some((number) => !billedNumbers.has(number));
  const same = (ofOrdered >= 0.75 || looksAlike(ofBilled)) && shared.length >= Math.min(2, ordered.size) && !otherNumber;
  return { similarity: same ? Math.max(ofBilled, ofOrdered) : Math.min(0.5, ofBilled), shared };
}

/**
 * The order line that fits a billed item best. An ordered name that is only a part of another one that also fits loses:
 * "Pump casing, ductile iron" is not "Pump casing". On a tie, the cheapest, so a text that is vague or names two
 * items cannot pick the dearer one.
 */
export function closestLine(description: string, lines: PoLine[]): { line: PoLine; similarity: number } | null {
  if (!/[a-z0-9]/i.test(description)) return null;
  const fits = lines.map((line) => ({ line, ...similarity(description, line.description) }));
  const [best] = fits
    .filter((a) => !fits.some((b) => looksAlike(b.similarity) && b.shared.length > a.shared.length && a.shared.every((word) => b.shared.includes(word))))
    .sort((a, b) => b.similarity - a.similarity || a.line.unitPriceMinor - b.line.unitPriceMinor);
  return best ? { line: best.line, similarity: best.similarity } : null;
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
