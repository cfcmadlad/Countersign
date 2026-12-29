const CHARACTERS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** The 15th character of a GSTIN, worked out from the first 14. */
export function gstinCheckDigit(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = CHARACTERS.indexOf(first14[i]!) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARACTERS[(36 - (sum % 36)) % 36]!;
}

/** Explains what is wrong with a GSTIN, or returns null when it is well formed. */
export function gstinProblem(gstin: string): string | null {
  // State code, PAN (5 letters, 4 digits, 1 letter), registration number, Z, check digit.
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) return "does not have the format of a GSTIN";
  if (gstin[14] !== gstinCheckDigit(gstin)) return "has a wrong check digit, so at least one character is wrong";
  return null;
}
