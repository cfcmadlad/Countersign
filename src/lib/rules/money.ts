// Money is a whole number of paise or cents. Multiplication uses BigInt, so nothing is ever rounded by accident.

type Decimal = { digits: bigint; scale: number };

function parseDecimal(text: string): Decimal | null {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text.replaceAll(",", "").trim());
  if (!match) return null;
  const fraction = (match[3] ?? "").replace(/0+$/, "");
  return { digits: BigInt(`${match[1]}${match[2]}${fraction}`), scale: fraction.length };
}

const tenTo = (power: number) => 10n ** BigInt(power);

function toSafeNumber(value: bigint): number | null {
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

// Rounds half away from zero.
function divideRounded(top: bigint, bottom: bigint): bigint {
  const half = top < 0n ? -bottom / 2n : bottom / 2n;
  return (top + half) / bottom;
}

/** "118000.50" becomes 11800050. Anything that is not an exact amount becomes null. */
export function parseMoney(text: string | null): number | null {
  const decimal = text === null ? null : parseDecimal(text);
  if (!decimal || decimal.scale > 2) return null;
  return toSafeNumber(decimal.digits * tenTo(2 - decimal.scale));
}

/** Quantity times unit price, in the smallest unit. */
export function lineTotal(quantity: string | null, unitPrice: string | null): number | null {
  const a = quantity === null ? null : parseDecimal(quantity);
  const b = unitPrice === null ? null : parseDecimal(unitPrice);
  if (!a || !b) return null;
  return toSafeNumber(divideRounded(a.digits * b.digits * 100n, tenTo(a.scale + b.scale)));
}

/** A share of an amount in basis points (200 = 2%), rounded down. */
export const shareOf = (amount: number, basisPoints: number) => Number((BigInt(amount) * BigInt(basisPoints)) / 10000n);

export type FxRate = { base: string; quote: string; rate: string; date: string };
export type Converted = { amount: number; rate: FxRate | null };

/** Converts with a stored rate, in either direction. Null when there is no rate. */
export function convert(amount: number, from: string, to: string, rates: FxRate[]): Converted | null {
  if (from === to) return { amount, rate: null };
  const rate = rates.find((r) => (r.base === from && r.quote === to) || (r.base === to && r.quote === from));
  const decimal = rate && parseDecimal(rate.rate);
  if (!rate || !decimal || decimal.digits <= 0n) return null;
  const scale = tenTo(decimal.scale);
  const converted =
    rate.base === from
      ? divideRounded(BigInt(amount) * decimal.digits, scale)
      : divideRounded(BigInt(amount) * scale, decimal.digits);
  const safe = toSafeNumber(converted);
  return safe === null ? null : { amount: safe, rate };
}

export function formatMoney(amount: number, currency: string): string {
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: amount % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount / 100);
}
