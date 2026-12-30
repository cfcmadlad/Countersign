import { compareWithEarlier, type DuplicateMatch } from "./duplicates.ts";
import { gstinProblem } from "./gstin.ts";
import { referenceKey, sameCompany } from "./keys.ts";
import { closestLine, looksAlike, scorePos } from "./match.ts";
import { convert, formatMoney, isPositive, lineTotal, parseQuantity, priceIsAbove, priceOf, roundedShareOf, shareOf } from "./money.ts";
import type { Finding, Numbers, PoLine, PurchaseOrder, Role, Rule, RuleInput } from "./types.ts";

const pass = (sentence: string, numbers?: Numbers, evidence?: unknown): Finding => ({ result: "pass", sentence, numbers, evidence });
const note = (sentence: string, numbers?: Numbers): Finding => ({ result: "note", sentence, numbers });
const skipped = (sentence: string): Finding => ({ result: "skipped", sentence });
const hold = (sentence: string, numbers?: Numbers, evidence?: unknown): Finding => ({ result: "hold", sentence, numbers, evidence });
const reject = (sentence: string, numbers?: Numbers, evidence?: unknown): Finding => ({ result: "reject", sentence, numbers, evidence });

type Problem = { owner: Role; text: string };

/**
 * One hold for everything a rule found. All problems are named, because accepting the hold accepts what it
 * names and nothing else. The manager answers if any of them needs a manager.
 */
const holdFor = (problems: Problem[], numbers: Numbers, evidence?: unknown): Finding => ({
  ...hold(problems.map((p) => p.text).join(" "), { ...numbers, problems: problems.map((p) => p.text).join(" ") }, evidence),
  owner: problems.some((p) => p.owner === "manager") ? "manager" : "clerk",
});

const sameNumbers = (a: Numbers, b: Numbers) => {
  const sorted = (numbers: Numbers) => JSON.stringify(Object.entries(numbers).sort(([x], [y]) => (x < y ? -1 : 1)));
  return sorted(a) === sorted(b);
};

/** Whether a person accepted exactly this. The database may return the numbers in another order. */
export const wasAccepted = ({ accepted }: RuleInput, ruleId: string, numbers: Numbers) =>
  accepted.some((a) => a.ruleId === ruleId && sameNumbers(a.numbers, numbers));

/** Whole days from one date to a later one. */
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const MOST_DAYS_AHEAD = 31; // January is often billed at the end of December

const maskAccount = (account: string) => `••••${account.slice(-4)}`;

function requiredFields({ invoice }: RuleInput): Finding {
  const required = {
    "invoice number": invoice.number,
    "invoice date": invoice.date,
    currency: invoice.currency,
    "value before tax": invoice.taxable,
    total: invoice.total,
  };
  const missing = Object.entries(required).filter(([, value]) => value === null).map(([label]) => label);
  if (missing.length > 0) return hold(`Missing or not readable: ${missing.join(", ")}.`, { missing: missing.join(", ") });
  if (invoice.total! <= 0 || invoice.taxable! <= 0) {
    return hold("The invoice amount is not above zero. It may be a credit note.", { taxable: invoice.taxable, total: invoice.total });
  }
  return pass("Invoice number, date, currency and amounts are present.");
}

function unclearFields({ invoice }: RuleInput): Finding {
  if (invoice.unclear.length === 0) return pass("All key fields are clearly readable.");
  const list = invoice.unclear.join(", ");
  return hold(`Not clearly readable: ${list}.`, { unclear: list });
}

function dates(input: RuleInput): Finding {
  const { invoice, today } = input;
  if (!invoice.date) return skipped("Not checked: no readable invoice date.");
  if (invoice.date > today) return hold(`Invoice date ${invoice.date} is in the future.`, { invoiceDate: invoice.date, today });
  if (invoice.periodStart && invoice.periodEnd && invoice.periodEnd < invoice.periodStart) {
    return hold("The service period ends before it starts.", { periodStart: invoice.periodStart, periodEnd: invoice.periodEnd });
  }
  const po = usablePo(input);
  if (po && invoice.date < po.startDate) {
    return hold(`Invoice date ${invoice.date} is before ${po.number} started, ${po.startDate}.`, { invoiceDate: invoice.date, po: po.number, orderStart: po.startDate });
  }
  const period = { periodStart: invoice.periodStart, periodEnd: invoice.periodEnd };
  if (po?.recurring && !(invoice.periodStart && invoice.periodEnd)) {
    return hold(`${po.number} is a recurring order, and the invoice shows no service period.`, { ...period, po: po.number });
  }
  if (po && ((invoice.periodStart && invoice.periodStart < po.startDate) || (invoice.periodEnd && invoice.periodEnd > po.endDate))) {
    return hold(
      `Service period ${invoice.periodStart ?? "unknown"} to ${invoice.periodEnd ?? "unknown"} is outside the dates of ${po.number}, ${po.startDate} to ${po.endDate}.`,
      { ...period, po: po.number, orderStart: po.startDate, orderEnd: po.endDate },
    );
  }
  const daysAhead = invoice.periodStart ? daysBetween(invoice.date, invoice.periodStart) : 0;
  if (daysAhead > MOST_DAYS_AHEAD) {
    return hold(`Service period starts on ${invoice.periodStart}, ${daysAhead} days after the invoice date ${invoice.date}. Limit ${MOST_DAYS_AHEAD} days.`, { ...period, daysAhead });
  }
  return pass(`Invoice date ${invoice.date} is valid.`, { invoiceDate: invoice.date, today });
}

function lineArithmetic(input: RuleInput): Finding {
  const { invoice, settings } = input;
  const { currency, taxable, lines } = invoice;
  if (!currency || taxable === null) return skipped("Not checked: no currency or value before tax.");
  if (lines.length === 0) return note("The invoice lists no items, so no line amounts to check.");
  const problems: Problem[] = [];
  for (const [index, line] of lines.entries()) {
    const expected = lineTotal(line.quantity, line.unitPrice);
    if (line.amount === null) {
      problems.push({ owner: "clerk", text: `Line ${index + 1} has no readable amount.` });
    } else if (expected !== null && Math.abs(expected - line.amount) > settings.roundingMinor) {
      problems.push({
        owner: "clerk",
        text: `Line ${index + 1} does not add up: ${line.quantity} × ${line.unitPrice} = ${formatMoney(expected, currency)}. The invoice says ${formatMoney(line.amount, currency)}.`,
      });
    }
  }
  const sum = lines.reduce((total, line) => total + (line.amount ?? 0), 0);
  const includesTax = taxTotal(input) > settings.roundingMinor && input.invoice.total !== null && Math.abs(sum - input.invoice.total) <= settings.roundingMinor;
  if (includesTax) {
    problems.push({ owner: "clerk", text: `Line amounts include GST. The order is before GST. Lines total ${formatMoney(sum, currency)}, the total with tax.` });
  } else if (Math.abs(sum - taxable) > settings.roundingMinor) {
    problems.push({
      owner: "clerk",
      text: `Lines total ${formatMoney(sum, currency)}, value before tax is ${formatMoney(taxable, currency)}.`,
    });
  }
  const numbers = { sumOfLines: sum, taxable };
  return problems.length ? holdFor(problems, numbers) : pass(`Lines total ${formatMoney(taxable, currency)}, the value before tax.`, numbers);
}

const taxTotal = ({ invoice }: RuleInput) =>
  (invoice.cgst ?? 0) + (invoice.sgst ?? 0) + (invoice.igst ?? 0) + (invoice.otherTax ?? 0);

function totalArithmetic(input: RuleInput): Finding {
  const { currency, taxable, total } = input.invoice;
  if (!currency || taxable === null || total === null) return skipped("Not checked: an amount or the currency is missing.");
  const tax = taxTotal(input);
  const expected = taxable + tax;
  const numbers = { taxable, tax, expected, total };
  if (Math.abs(expected - total) > input.settings.roundingMinor) {
    const text = `${formatMoney(taxable, currency)} + ${formatMoney(tax, currency)} tax = ${formatMoney(expected, currency)}. The invoice total is ${formatMoney(total, currency)}.`;
    // The total is what gets paid, and the order limits only the value before tax. So a total that is too high needs a manager.
    return { ...hold(text, numbers), owner: total > expected ? "manager" : "clerk" };
  }
  return pass(`Value before tax and tax add up to the total, ${formatMoney(total, currency)}.`, numbers);
}

function vendorKnown({ invoice, vendor, vendorMatchedBy }: RuleInput): Finding {
  const name = invoice.vendorName ?? "This company";
  if (!vendor) return hold(`${name} is not an approved vendor.`, { vendorName: invoice.vendorName, taxId: invoice.vendorTaxId });
  if (vendorMatchedBy === "tax-id" && invoice.vendorName && !sameCompany(invoice.vendorName, vendor.name)) {
    return hold(`Invoice is from ${invoice.vendorName}. Tax ID ${vendor.taxId} belongs to ${vendor.name}.`, { nameOnInvoice: invoice.vendorName, nameOnFile: vendor.name, taxId: vendor.taxId });
  }
  if (vendorMatchedBy === "tax-id") return pass(`Tax ID belongs to ${vendor.name}.`, { taxId: vendor.taxId });
  if (vendorMatchedBy === "person") return note(`A person chose ${vendor.name}.`, { taxIdOnInvoice: invoice.vendorTaxId, taxIdOnFile: vendor.taxId });
  if (invoice.vendorTaxId && invoice.vendorTaxId !== vendor.taxId) {
    return hold(
      `Name matches ${vendor.name}. Tax ID ${invoice.vendorTaxId} is not the one on file (${vendor.taxId}).`,
      { taxIdOnInvoice: invoice.vendorTaxId, taxIdOnFile: vendor.taxId },
    );
  }
  return note(`${vendor.name}, found by name. No tax ID on the invoice.`, { taxIdOnFile: vendor.taxId });
}

function gstNumber({ invoice, vendor }: RuleInput): Finding {
  if (!vendor) return skipped("Not checked: no vendor matched.");
  if (vendor.country !== "IN") return pass("Not needed: vendor outside India.");
  if (!invoice.vendorTaxId) return hold("No readable GSTIN on the invoice.");
  const problem = gstinProblem(invoice.vendorTaxId);
  if (problem) return hold(`GSTIN ${invoice.vendorTaxId} is not valid: ${problem}.`, { gstin: invoice.vendorTaxId });
  return pass(`GSTIN ${invoice.vendorTaxId} is valid: format and check digit are correct.`, { gstin: invoice.vendorTaxId });
}

/**
 * How much of the invoice is taxed at each rate. An order line may have its own rate. With one rate for everything,
 * that is simply the value before tax.
 */
function taxableByRate(input: RuleInput, po: PurchaseOrder, taxable: number): [rateBps: number, amount: number][] {
  const amounts = new Map<number, number>();
  for (const line of input.invoice.lines) {
    const rate = orderedLine(line.description, po)?.gstRateBps ?? po.gstRateBps;
    amounts.set(rate, (amounts.get(rate) ?? 0) + (line.amount ?? 0));
  }
  if (amounts.size <= 1) return [[[...amounts.keys()][0] ?? po.gstRateBps, taxable]];
  return [...amounts].sort(([a], [b]) => b - a);
}

function gstCharged(input: RuleInput): Finding {
  const { invoice, vendor, settings } = input;
  const { currency, taxable } = invoice;
  if (!vendor || !currency || taxable === null) return skipped("Not checked: no vendor, currency or value before tax.");
  const cgst = invoice.cgst ?? 0;
  const sgst = invoice.sgst ?? 0;
  const igst = invoice.igst ?? 0;
  const otherTax = invoice.otherTax ?? 0;
  const gst = cgst + sgst + igst;
  const po = usablePo(input);
  const shares = po ? taxableByRate(input, po, taxable) : [];
  const expected = po ? shares.reduce((sum, [rate, amount]) => sum + roundedShareOf(amount, rate), 0) : null;
  const rates = shares.map(([rate]) => rate / 100).join(" and ");
  const numbers = { vendorState: vendor.state, ourState: settings.companyState, cgst, sgst, igst, otherTax, ratePercent: shares.length > 1 ? rates : shares.length ? shares[0]![0] / 100 : null, expected };
  const money = (minor: number) => formatMoney(minor, currency);
  const problems: Problem[] = [];

  if (vendor.country !== "IN") {
    if (gst !== 0) problems.push({ owner: "clerk", text: `Foreign vendor charged Indian GST of ${money(gst)}.` });
  } else if (gst === 0) {
    if (expected !== 0) problems.push({ owner: "clerk", text: "Indian vendor charged no GST." });
  } else if (vendor.state === settings.companyState) {
    if (igst !== 0) problems.push({ owner: "clerk", text: "Vendor in our state: the tax should be CGST and SGST, not IGST." });
    if (Math.abs(cgst - sgst) > settings.roundingMinor) problems.push({ owner: "clerk", text: `CGST and SGST should be equal. CGST is ${money(cgst)}, SGST is ${money(sgst)}.` });
  } else if (cgst !== 0 || sgst !== 0) {
    problems.push({ owner: "clerk", text: "Vendor in another state: the tax should be IGST, not CGST and SGST." });
  }

  // The order limits only the value before tax, so the tax needs its own limit.
  if (gst !== 0 && expected !== null && Math.abs(gst - expected) > settings.roundingMinor) {
    problems.push({ owner: "manager", text: `GST is ${money(gst)}. ${shares.map(([rate, amount]) => `${rate / 100}% of ${money(amount)}`).join(" and ")} is ${money(expected)}.` });
  }
  if (otherTax !== 0) problems.push({ owner: "manager", text: `Other tax of ${money(otherTax)} is not on the order.` });

  if (problems.length > 0) return holdFor(problems, numbers);
  if (vendor.country !== "IN") return note("Foreign vendor, so no GST on the invoice. Import tax is accounted for separately.", numbers);
  if (gst === 0) return pass("No GST charged, as on the order.", numbers);
  const type = igst === 0 ? "CGST and SGST in equal parts, vendor in our state" : "IGST, vendor in another state";
  return pass(`${type}.${expected === null ? "" : shares.length > 1 ? ` Matches the ordered rates, ${rates}%.` : ` ${rates}% of the value before tax.`}`, numbers);
}

function poFound({ invoice, vendor, po, poMatchedBy, openPos }: RuleInput): Finding {
  if (!vendor) return skipped("Not checked: no vendor matched.");
  if (po && po.vendorId === vendor.id) {
    if (poMatchedBy === "person") return note(`A person chose ${po.number}.`, { po: po.number, poOnInvoice: invoice.poReference });
    return pass(`${po.number} is on the invoice.`, { po: po.number });
  }
  const scores = scorePos(invoice, openPos);
  const problem = po
    ? `${po.number} belongs to another vendor.`
    : invoice.poReference
      ? `Order ${invoice.poReference} does not exist.`
      : "No PO number.";
  const options = scores.length
    ? `${vendor.name} has ${scores.length === 1 ? "1 open order" : `${scores.length} open orders`} that could match.`
    : `${vendor.name} has no open orders.`;
  return hold(`${problem} ${options}`, { poOnInvoice: invoice.poReference, candidates: scores.map((s) => s.poNumber).join(", ") }, scores);
}

/** The PO, but only when it belongs to the vendor. */
const usablePo = ({ vendor, po }: RuleInput) => (vendor && po?.vendorId === vendor.id ? po : null);

function poOpen(input: RuleInput): Finding {
  const po = usablePo(input);
  if (!po) return skipped("Not checked: no order matched.");
  const numbers = { po: po.number, status: po.status };
  return po.status === "open" ? pass(`${po.number} is open.`, numbers) : hold(`${po.number} is closed.`, numbers);
}

/** The order line an invoice line is for, or null if nothing on the order looks like it. */
function orderedLine(description: string, po: PurchaseOrder): PoLine | null {
  const closest = closestLine(description, po.lines);
  return closest && looksAlike(closest.similarity) ? closest.line : null;
}

/**
 * Billed units per order line, in thousandths. An approval uses these up, just as it uses up the amount.
 * Several invoice lines for one item are added up, so splitting it does not hide the excess.
 */
export function quantitiesOnPo(input: RuleInput): Map<PoLine, number> {
  const billed = new Map<PoLine, number>();
  const po = usablePo(input);
  if (!po) return billed;
  for (const line of input.invoice.lines) {
    const ordered = orderedLine(line.description, po);
    const quantity = parseQuantity(line.quantity);
    const isCredit = (line.unitPrice !== null && !isPositive(line.unitPrice)) || (line.amount !== null && line.amount <= 0);
    if (ordered && quantity !== null && quantity > 0 && !isCredit) billed.set(ordered, (billed.get(ordered) ?? 0) + quantity);
  }
  return billed;
}

function itemsMatchOrder(input: RuleInput): Finding {
  const po = usablePo(input);
  const { currency, lines } = input.invoice;
  if (!po || !currency) return skipped("Not checked: no order matched, or no currency.");
  const tolerance = input.settings.toleranceBps;
  // Money without an ordered price to compare it with needs a manager.
  if (lines.length === 0) {
    return holdFor([{ owner: "manager", text: `The invoice lists no items to compare with ${po.number}.` }], { po: po.number });
  }

  const problems: Problem[] = [];
  const compared = lines.map((line, index) => {
    const label = `Line ${index + 1}, "${line.description}":`;
    const ordered = orderedLine(line.description, po);
    if (!ordered) {
      const isLump = referenceKey(line.description).includes(referenceKey(po.number));
      const count = `${po.lines.length} separate item${po.lines.length === 1 ? "" : "s"}`;
      problems.push({ owner: "manager", text: isLump ? `${label} bills the order as one sum. ${po.number} has ${count}.` : `${label} not on ${po.number}.` });
      return { billed: line, ordered: null };
    }
    const quantity = parseQuantity(line.quantity);
    if (quantity === null || line.amount === null) {
      problems.push({ owner: quantity === null ? "manager" : "clerk", text: `${label} no readable quantity or amount.` });
    } else if (quantity <= 0 || (line.unitPrice !== null && !isPositive(line.unitPrice)) || line.amount <= 0) {
      problems.push({ owner: "clerk", text: `${label} may be a credit or a discount, not a charge.` });
    } else {
      const amount = convert(line.amount, currency, po.currency, input.rates)?.amount;
      const orderedPrice = formatMoney(ordered.unitPriceMinor, po.currency);
      // Without a printed unit price, only the amount is compared. That is the part that gets paid.
      const above = line.unitPrice !== null && amount !== undefined
        && priceIsAbove({ text: line.unitPrice, currency }, { minor: ordered.unitPriceMinor, currency: po.currency }, tolerance, input.rates);
      if (amount === undefined) problems.push({ owner: "manager", text: `${label} priced in ${currency}, no exchange rate on file to compare it with the order.` });
      if (above) problems.push({ owner: "manager", text: `${label} ${formatMoney(lineTotal("1", line.unitPrice) ?? 0, currency)} each, ordered at ${orderedPrice}.` });
      // The amount is what gets paid, so it is compared with the order too, not only with the invoice's own unit price.
      const most = shareOf(priceOf(quantity, ordered.unitPriceMinor), 10_000 + tolerance) + 1;
      if (!above && amount !== undefined && amount > most) {
        problems.push({
          owner: "manager",
          text: `${label} ${formatMoney(amount, po.currency)} billed, ${quantity / 1000} at the ordered ${orderedPrice} is ${formatMoney(priceOf(quantity, ordered.unitPriceMinor), po.currency)}.`,
        });
      }
    }
    return { billed: line, ordered };
  });
  for (const [ordered, quantity] of quantitiesOnPo(input)) {
    const approved = parseQuantity(ordered.approvedQuantity)!;
    if (approved + quantity > parseQuantity(ordered.quantity)!) {
      const already = approved > 0 ? `, ${approved / 1000} already on approved invoices` : "";
      problems.push({ owner: "manager", text: `${quantity / 1000} of "${ordered.description}" billed, ${Number(ordered.quantity)} ordered${already}.` });
    }
  }
  const numbers = { po: po.number, linesCompared: lines.length, priceTolerancePercent: tolerance / 100 };
  return problems.length ? holdFor(problems, numbers, compared) : pass(`All items are on ${po.number}, within the ordered price and quantity.`, numbers, compared);
}

function sameCurrency(input: RuleInput): Finding {
  const po = usablePo(input);
  const { currency, taxable } = input.invoice;
  if (!po || !currency || taxable === null) return skipped("Not checked: no order matched, or no currency or amount.");
  if (currency === po.currency) return pass(`Invoice and ${po.number} are in ${currency}.`, { invoice: currency, po: po.currency });
  const converted = convert(taxable, currency, po.currency, input.rates);
  const rate = converted?.rate;
  return hold(
    `Invoice in ${currency}, ${po.number} in ${po.currency}. ` +
      (converted && rate
        ? `${formatMoney(taxable, currency)} is about ${formatMoney(converted.amount, po.currency)} at the rate of ${rate.date} (1 ${rate.base} = ${Number(rate.rate)} ${rate.quote}).`
        : "No exchange rate on file."),
    { invoice: currency, po: po.currency, taxable, converted: converted?.amount ?? null, rate: rate?.rate ?? null, rateDate: rate?.date ?? null },
  );
}

/**
 * The part of an invoice, in the order's currency, that has no ordered price to compare with: lines that are not on
 * the order or have no quantity, or everything when no items are listed. The items rule holds these, so they are
 * approved only after a person accepted them.
 */
export function amountOutsideLines(input: RuleInput): number {
  const po = usablePo(input);
  const { currency, lines, taxable } = input.invoice;
  if (!po || !currency || taxable === null) return 0;
  const amount = lines.length === 0 ? taxable : lines
    .filter((line) => !orderedLine(line.description, po) || parseQuantity(line.quantity) === null)
    .reduce((sum, line) => sum + (line.amount ?? 0), 0);
  return convert(amount, currency, po.currency, input.rates)?.amount ?? 0;
}

/** How much more than the ordered prices was billed on the whole order, this invoice included. */
function extraOnPo(input: RuleInput, po: PurchaseOrder, newTotal: number): number {
  const billed = quantitiesOnPo(input);
  const atOrderedPrice = po.lines.reduce(
    (sum, line) => sum + priceOf(parseQuantity(line.approvedQuantity)! + (billed.get(line) ?? 0), line.unitPriceMinor), 0);
  return newTotal - (po.approvedOutsideLinesMinor ?? 0) - amountOutsideLines(input) - atOrderedPrice;
}

/** The value before tax in the PO's currency. This is what an approval uses up. */
export function amountOnPo(input: RuleInput): number | null {
  const po = usablePo(input);
  const { currency, taxable } = input.invoice;
  if (!po || !currency || taxable === null || taxable <= 0) return null;
  return convert(taxable, currency, po.currency, input.rates)?.amount ?? null;
}

function poBalance(input: RuleInput): Finding {
  const po = usablePo(input);
  const amount = amountOnPo(input);
  if (!po || amount === null) return skipped("Not checked: no order matched, or no amount.");
  const cap = convert(input.settings.toleranceCapMinor, "INR", po.currency, input.rates);
  if (!cap) return skipped(`Not checked: no exchange rate for ${po.currency}.`);

  const allowed = Math.min(shareOf(po.valueMinor, input.settings.toleranceBps), cap.amount);
  const limit = po.valueMinor + allowed;
  const newTotal = po.approvedMinor + amount;
  const extra = extraOnPo(input, po, newTotal);
  const numbers = {
    po: po.number,
    currency: po.currency,
    alreadyApproved: po.approvedMinor,
    thisInvoice: amount,
    newTotal,
    poValue: po.valueMinor,
    allowedExtra: allowed,
    extraOverPrices: Math.max(0, extra),
    limit,
    capRate: cap.rate?.rate ?? null,
    capRateDate: cap.rate?.date ?? null,
  };
  const money = (minor: number) => formatMoney(minor, po.currency);
  // The limit on the order alone is not enough: fewer units at 2% more each would stay below it.
  if (newTotal <= limit && extra > allowed) {
    return hold(`${po.number} would reach ${money(extra)} above its ordered prices. Limit for the whole order ${money(allowed)}.`, numbers);
  }
  if (newTotal <= limit) return pass(`${money(newTotal)} of ${money(po.valueMinor)} billed on ${po.number}.`, numbers);
  return hold(`${po.number} would reach ${money(newTotal)}. Order value ${money(po.valueMinor)}, limit ${money(limit)}.`, numbers);
}

function describeDuplicate(invoiceNumber: string | null, match: DuplicateMatch, tolerancePercent: number): Finding {
  const other = match.earlier;
  const numbers = { thisInvoice: invoiceNumber, earlierInvoice: other.number, earlierRun: other.runId, earlierDecision: other.decision, verdict: match.verdict };
  const name = `${other.number ?? "an earlier invoice"}, ${other.date ? `dated ${other.date}` : "no readable date"}`;
  if (match.verdict === "copy-of-approved") {
    return reject(`Duplicate of ${name}, already approved. Same date, items and amount. The invoice numbers match or differ only in similar characters.`, numbers, match);
  }
  if (match.verdict === "copy-of-held") {
    return hold(`Same as ${name}, which is on hold. Either one could be the genuine invoice.`, numbers, match);
  }
  // Only for these two, so that answers given before this version still count.
  const close = match.close ? { ...numbers, close: match.close, withinPercent: tolerancePercent } : numbers;
  const labels = { number: "invoice number", date: "date", items: "items", total: "amount", period: "service period" };
  const same = Object.entries(labels).filter(([key]) => match.same[key as keyof typeof labels]).map(([, label]) => label);
  if (match.close === "amount") return hold(`Possible duplicate of ${name}. Same order, date and items, amount within ${tolerancePercent}%.`, close, match);
  const alike = same.length ? ` Same ${same.join(", ").replace(/, ([^,]+)$/, " and $1")}.` : "";
  const month = match.close === "month" ? ` Both service periods start in ${other.periodStart!.slice(0, 7)}.` : "";
  return hold(`Possible duplicate of ${name}.${alike}${month}`, close, match);
}

function duplicate(input: RuleInput): Finding {
  const { invoice, vendor, po, earlier } = input;
  if (!vendor) return skipped("Not checked: no vendor matched.");
  const matches = compareWithEarlier(invoice, po, earlier, input.settings.roundingMinor, input.settings.toleranceBps);
  const suspects = matches.filter((m) => m.verdict !== "different" && m.verdict !== "monthly").map((m) => describeDuplicate(invoice.number, m, input.settings.toleranceBps / 100));

  // Each earlier invoice is cleared on its own. Clearing one never hides another.
  const open = suspects.find((s) => !wasAccepted(input, "duplicate", s.numbers!));
  if (open) return open;
  if (suspects.length > 0) {
    const cleared = suspects.map((s) => s.numbers!.earlierInvoice ?? "an earlier invoice").join(", ");
    return { result: "accepted", sentence: `Not a duplicate of ${cleared}, confirmed by a person.`, numbers: { cleared } };
  }
  const monthly = matches.find((m) => m.verdict === "monthly");
  if (monthly) {
    return pass(`Like ${monthly.earlier.number}, for a new period, ${invoice.periodStart} to ${invoice.periodEnd}.`);
  }
  return pass("No similar invoice from this vendor.");
}

// Printed very pale on many GST invoices. Rule 48 of the CGST Rules gives these words.
const COPY_MARKS = /ORIGINAL FOR RECIPIENT|DUPLICATE FOR TRANSPORTER|TRIPLICATE FOR SUPPLIER/g;

/** The hidden texts, unless the invisible ones are nothing but copy marks. PDFs split texts, so they are joined first. */
function suspiciousText({ hiddenText }: RuleInput) {
  const invisible = hiddenText.filter((h) => h.reason === "invisible");
  const rest = invisible.map((h) => h.text).join(" ").toUpperCase().replace(/\s+/g, " ").replace(COPY_MARKS, "").trim();
  return rest ? hiddenText : hiddenText.filter((h) => h.reason !== "invisible");
}

function bankChange({ invoice, vendor }: RuleInput): "account" | "code" | null {
  if (!vendor) return null;
  if (invoice.bankAccount && invoice.bankAccount !== referenceKey(vendor.bankAccount)) return "account";
  return invoice.bankCode && invoice.bankCode !== referenceKey(vendor.bankCode) ? "code" : null;
}

function bankDetails(input: RuleInput): Finding {
  const { invoice, vendor } = input;
  if (!vendor) return skipped("Not checked: no vendor matched.");
  const numbers = {
    accountOnInvoice: invoice.bankAccount && maskAccount(invoice.bankAccount),
    accountOnFile: maskAccount(vendor.bankAccount),
    codeOnInvoice: invoice.bankCode,
    codeOnFile: vendor.bankCode,
  };
  const changed = bankChange(input);
  if (!changed && !invoice.bankAccount) return note(`No bank account on the invoice. The one on file, ${numbers.accountOnFile}, stays in use.`);
  if (!changed) return pass(`Bank account matches the one on file, ${numbers.accountOnFile}.`, numbers);
  const warning = suspiciousText(input).length > 0
    ? `Possible fraud: new bank ${changed} and hidden text in the same PDF. `
    : "";
  const [now, before] = changed === "account" ? [numbers.accountOnInvoice, numbers.accountOnFile] : [numbers.codeOnInvoice, numbers.codeOnFile];
  return hold(`${warning}Bank ${changed} ${now} is not the one on file (${before}). Call ${vendor.name} on ${vendor.phone}, the number on file.`, numbers);
}

function hiddenText(input: RuleInput): Finding {
  const found = input.hiddenText;
  if (found.length === 0) return pass("No hidden text.");
  const text = found.map((h) => h.text).join(" / ");
  const quoted = `"${text.replace(/\.$/, "")}"`; // no second full stop after the quote
  const numbers = { hiddenText: text, how: [...new Set(found.map((h) => h.reason))].join(", ") };
  if (suspiciousText(input).length === 0) return note(`Pale copy mark, common on GST invoices: ${quoted}.`, numbers);
  if (suspiciousText(input).every((h) => h.reason !== "invisible")) {
    return note(`Very small or off-page text, often added by software: ${quoted}.`, numbers);
  }
  const changed = bankChange(input);
  const warning = changed ? `Possible fraud: new bank ${changed} and hidden text in the same PDF. ` : "";
  return hold(`${warning}Hidden text in the PDF: ${quoted}. Hidden text cannot approve an invoice.`, numbers);
}

// Within the same severity, the question for the rule listed first is asked first.
export const RULES: Rule[] = [
  { id: "hidden-text", name: "Hidden text", severity: "critical", owner: "manager", canAccept: true, check: hiddenText },
  { id: "bank-details", name: "Bank details", severity: "critical", owner: "manager", canAccept: true, check: bankDetails },
  { id: "vendor", name: "Known vendor", severity: "high", owner: "clerk", canAccept: false, check: vendorKnown },
  { id: "required-fields", name: "Required details", severity: "high", owner: "clerk", canAccept: false, check: requiredFields },
  { id: "duplicate", name: "Duplicate check", severity: "high", owner: "clerk", canAccept: true, check: duplicate },
  { id: "po-found", name: "Purchase order found", severity: "high", owner: "clerk", canAccept: false, check: poFound },
  { id: "unclear-fields", name: "Clearly readable", severity: "medium", owner: "clerk", canAccept: true, check: unclearFields },
  { id: "dates", name: "Dates", severity: "medium", owner: "clerk", canAccept: true, check: dates },
  { id: "line-arithmetic", name: "Line amounts", severity: "medium", owner: "clerk", canAccept: true, check: lineArithmetic },
  { id: "total-arithmetic", name: "Total", severity: "medium", owner: "clerk", canAccept: true, check: totalArithmetic },
  { id: "gstin", name: "GST number", severity: "medium", owner: "clerk", canAccept: true, check: gstNumber },
  { id: "gst-charged", name: "GST charged", severity: "medium", owner: "clerk", canAccept: true, check: gstCharged },
  { id: "po-open", name: "Order is open", severity: "medium", owner: "manager", canAccept: true, check: poOpen },
  { id: "po-balance", name: "Order balance", severity: "medium", owner: "manager", canAccept: true, check: poBalance },
  { id: "items-match", name: "Items match the order", severity: "medium", owner: "clerk", canAccept: true, check: itemsMatchOrder },
  { id: "currency", name: "Currency", severity: "medium", owner: "manager", canAccept: true, check: sameCurrency },
];
