// Simplified forms of names and numbers, used only to compare them.

const alphanumeric = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, "");

export const alphanumericOrNull = (text: string | null) => (text && alphanumeric(text)) || null;

/** "PO 1042" and "po-1042" are the same reference. */
export const referenceKey = alphanumeric;

/** Folds characters that look alike, so INV-1O23 and INV-1023 are equal. */
export const lookAlikeKey = (invoiceNumber: string) =>
  alphanumeric(invoiceNumber).replace(/O/g, "0").replace(/[IL]/g, "1").replace(/S/g, "5").replace(/B/g, "8");

/** Drops legal endings, so "Kaveri Castings Pvt. Ltd." equals "Kaveri Castings Private Limited". */
export const nameKey = (name: string) =>
  name
    .toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/[^A-Z0-9 ]/g, "")
    .replace(/\b(PRIVATE|PVT|LIMITED|LTD|LLP|INC|LLC|CORP|CORPORATION)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** The words of a description. A final "s" is dropped, so "housings" equals "housing". Letters and digits are separate words. */
export const words = (text: string) =>
  new Set((text.toLowerCase().match(/[a-z]+|\d+/g) ?? []).map((word) => word.replace(/(?<=[a-z]{3})s$/, "")));

/** Whether at least half of the words of the name on file are in the printed name. Legal endings don't count. */
export function sameCompany(printed: string, onFile: string): boolean {
  const [seen, known] = [words(printed), [...words(nameKey(onFile))].filter((word) => word !== "and")];
  return known.filter((word) => seen.has(word)).length >= known.length / 2;
}

/** The numbers in a description, so "3mm" and "3 mm" both give 3. */
export const numbersIn = (text: string) => new Set((text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number));
