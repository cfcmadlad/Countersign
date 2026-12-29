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

function parseScaled(text: string | null, places: number): number | null {
  const decimal = text === null ? null : parseDecimal(text);
  if (!decimal || decimal.scale > places) return null;
  return toSafeNumber(decimal.digits * tenTo(places - decimal.scale));
}

/** "118000.50" becomes 11800050. Anything that is not an exact amount becomes null. */
export const parseMoney = (text: string | null) => parseScaled(text, 2);

/** "2.5" becomes 2500. Quantities have at most three decimals. */
export const parseQuantity = (text: string | null) => parseScaled(text, 3);

/** A unit price can have more decimals than a paisa, so it is only checked for being a positive number. */
export function isPositive(text: string | null): boolean {
  const decimal = text === null ? null : parseDecimal(text);
  return decimal !== null && decimal.digits > 0n;
}

/** Quantity times unit price, in the smallest unit. */
export function lineTotal(quantity: string | null, unitPrice: string | null): number | null {
  const a = quantity === null ? null : parseDecimal(quantity);
  const b = unitPrice === null ? null : parseDecimal(unitPrice);
  if (!a || !b) return null;
  return toSafeNumber(divideRounded(a.digits * b.digits * 100n, tenTo(a.scale + b.scale)));
}

/** The price of a number of units, given in thousandths of a unit. */
export const priceOf = (thousandths: number, unitPriceMinor: number) =>
  Number(divideRounded(BigInt(thousandths) * BigInt(unitPriceMinor), 1000n));

/** A share of an amount in basis points (200 = 2%), rounded down. */
export const shareOf = (amount: number, basisPoints: number) => Number((BigInt(amount) * BigInt(basisPoints)) / 10000n);

/** A share of an amount in basis points, rounded to the nearest unit. */
export const roundedShareOf = (amount: number, basisPoints: number) =>
  Number(divideRounded(BigInt(amount) * BigInt(basisPoints), 10000n));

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

/**
 * Whether a unit price is above an ordered price by more than the tolerance. Compared exactly, without
 * rounding to a paisa first. Null when a price is unreadable or there is no exchange rate.
 */
export function priceIsAbove(
  unitPrice: { text: string; currency: string },
  ordered: { minor: number; currency: string },
  toleranceBps: number,
  rates: FxRate[],
): boolean | null {
  const price = parseDecimal(unitPrice.text);
  if (!price) return null;
  let left = price.digits * 100n * 10000n;
  let right = BigInt(ordered.minor) * BigInt(10000 + toleranceBps) * tenTo(price.scale);
  if (unitPrice.currency !== ordered.currency) {
    const rate = convert(1, unitPrice.currency, ordered.currency, rates)?.rate;
    const decimal = rate && parseDecimal(rate.rate);
    if (!rate || !decimal) return null;
    const fromBase = rate.base === unitPrice.currency;
    left *= fromBase ? decimal.digits : tenTo(decimal.scale);
    right *= fromBase ? tenTo(decimal.scale) : decimal.digits;
  }
  return left > right;
}

// Creating a formatter is slow compared with a rule, so each one is made once.
const formatters = new Map<string, Intl.NumberFormat>();

export function formatMoney(amount: number, currency: string): string {
  const decimals = amount % 100 === 0 ? 0 : 2;
  const key = `${currency} ${decimals}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
      style: "currency",
      currency,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    formatters.set(key, formatter);
  }
  return formatter.format(amount / 100);
}
