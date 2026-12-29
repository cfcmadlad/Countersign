import { alphanumericOrNull } from "../rules/keys.ts";

// Works a value out again from the characters that were copied from the page, without the AI.

/** Every amount a text could mean, in hundredths. "1,18,000.00", "118,000.00", "118.000,00" and "118 000,00" are all 118000. */
export function printedAmounts(text: string): Set<number> {
  const whole = text.replace(/(?<=\d)\s+(?=\d{3}(?!\d))/g, ""); // a space can separate thousands
  const amounts = new Set<number>();
  for (const [part] of `${whole} | ${text}`.matchAll(/\d(?:[\d.,']*\d)?/g)) {
    const last = Math.max(part.lastIndexOf("."), part.lastIndexOf(","));
    const kinds = new Set(part.match(/[.,]/g));
    const once = last >= 0 && part.split(part[last]!).length === 2;
    const decimals = part.length - last - 1;
    // The last separator marks the decimals if it appears once and is not followed by three digits.
    const isDecimal = once && (decimals !== 3 || kinds.size === 2);
    const digits = (piece: string) => piece.replace(/\D/g, "");
    amounts.add(Math.round(Number(isDecimal ? `${digits(part.slice(0, last))}.${digits(part.slice(last))}` : digits(part)) * 100));
  }
  return amounts;
}

const MONTHS = ["jan", "feb|fev", "mar", "apr|abr", "may|mai", "jun", "jul", "aug|ago", "sep|set", "oct|out", "nov", "dec|dez"];

/** Whether a printed date can mean this day. Which of 05/12 is the day is decided elsewhere. */
export function canBeDate(text: string, isoDate: string): boolean {
  const [year, month, day] = isoDate.split("-").map(Number) as [number, number, number];
  const numbers = (text.match(/\d+/g) ?? []).map(Number);
  const has = (wanted: number[]) => wanted.every((n) => numbers.includes(n));
  const named = MONTHS.findIndex((names) => new RegExp(`(?<![a-z])(?:${names})`, "i").test(text)) + 1;
  if (!has([year]) && !has([year % 100])) return false;
  if (named > 0) return named === month && has([day]);
  return numbers.length >= 3 ? has([month, day]) && (day !== month || numbers.filter((n) => n === day).length >= 2) : has([day]);
}

/** Whether a copied text gives this number or code, apart from spaces, punctuation and a label in front, such as "Invoice No:". */
export function isSameCode(source: string, value: string, shortLabels: boolean): boolean {
  const wanted = alphanumericOrNull(value);
  const texts = [source, source.replace(/^.*(?::|#|\b(?:no|nr|number)\b\.?)\s*/i, "")];
  // Before a tax ID, order or bank number, a word such as "GSTIN" or "PO" is a label too. In an invoice number it is not.
  if (shortLabels) texts.push(source.replace(/^(?:[a-z./]+[\s:.#-]+)+/i, ""));
  return texts.some((text) => alphanumericOrNull(text) === wanted);
}

const escaped = (character: string) => character.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whether a text is in the document as a whole word or number: "18,000.00" is not found in "1,18,000.00". */
export function isPrinted(document: string, wanted: string): boolean {
  const letters = [...wanted.replace(/\s+/g, "")];
  if (letters.length === 0) return false;
  const edge = (letter: string) => (/\d/.test(letter) ? "\\d" : /\p{L}/u.test(letter) ? "\\p{L}" : null);
  const [first, last] = [edge(letters[0]!), edge(letters.at(-1)!)];
  const isAmount = /^[\d.,]+$/.test(letters.join(""));
  // In an amount, currency letters may touch the number: "INR2,000". In a code, no letter or digit may.
  const before = !first ? "" : isAmount ? "(?<!\\d|\\d[.,])" : "(?<![\\p{L}\\d])";
  const after = !last ? "" : isAmount ? "(?!\\d|[.,]\\d)" : "(?![\\p{L}\\d])";
  return new RegExp(before + letters.map(escaped).join("\\s*") + after, "iu").test(document);
}
