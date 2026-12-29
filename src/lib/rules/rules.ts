import { compareWithEarlier, type DuplicateMatch } from "./duplicates.ts";
import { gstinProblem } from "./gstin.ts";
import { referenceKey } from "./keys.ts";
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
  if (missing.length > 0) return hold(`The invoice has no readable ${missing.join(", ")}.`, { missing: missing.join(", ") });
  if (invoice.total! <= 0 || invoice.taxable! <= 0) {
    return hold("The invoice amount is not above zero. It may be a credit note.", { taxable: invoice.taxable, total: invoice.total });
  }
  return pass("Invoice number, date, currency and amounts are all present.");
}

function unclearFields({ invoice }: RuleInput): Finding {
  if (invoice.unclear.length === 0) return pass("The AI could read every key field clearly.");
  const list = invoice.unclear.join(", ");
  return hold(`The AI could not read these clearly: ${list}. Please compare them with the document.`, { unclear: list });
}

function dates(input: RuleInput): Finding {
  const { invoice, today } = input;
  if (!invoice.date) return skipped("Not checked, because the invoice has no readable date.");
  if (invoice.date > today) return hold(`The invoice date, ${invoice.date}, is in the future.`, { invoiceDate: invoice.date, today });
  if (invoice.periodStart && invoice.periodEnd && invoice.periodEnd < invoice.periodStart) {
    return hold("The service period ends before it starts.", { periodStart: invoice.periodStart, periodEnd: invoice.periodEnd });
  }
  const po = usablePo(input);
  const period = { periodStart: invoice.periodStart, periodEnd: invoice.periodEnd };
  if (po?.recurring && !(invoice.periodStart && invoice.periodEnd)) {
    return hold(`${po.number} is billed regularly, but the invoice does not say which period it is for.`, { ...period, po: po.number });
  }
  if (po && ((invoice.periodStart && invoice.periodStart < po.startDate) || (invoice.periodEnd && invoice.periodEnd > po.endDate))) {
    return hold(
      `The service period, ${invoice.periodStart ?? "unknown"} to ${invoice.periodEnd ?? "unknown"}, is outside the dates of ${po.number}, ${po.startDate} to ${po.endDate}.`,
      { ...period, po: po.number, orderStart: po.startDate, orderEnd: po.endDate },
    );
  }
  return pass(`The invoice date, ${invoice.date}, is valid.`, { invoiceDate: invoice.date, today });
}

function lineArithmetic(input: RuleInput): Finding {
  const { invoice, settings } = input;
  const { currency, taxable, lines } = invoice;
  if (!currency || taxable === null) return skipped("Not checked, because the currency or value before tax is missing.");
  if (lines.length === 0) return note("The invoice lists no items, so there are no line amounts to check.");
  const problems: Problem[] = [];
  for (const [index, line] of lines.entries()) {
    const expected = lineTotal(line.quantity, line.unitPrice);
    if (line.amount === null) {
      problems.push({ owner: "clerk", text: `Line ${index + 1} has no readable amount.` });
    } else if (expected !== null && Math.abs(expected - line.amount) > settings.roundingMinor) {
      problems.push({
        owner: "clerk",
        text: `Line ${index + 1} does not add up: ${line.quantity} × ${line.unitPrice} is ${formatMoney(expected, currency)}, but the invoice says ${formatMoney(line.amount, currency)}.`,
      });
    }
  }
  const sum = lines.reduce((total, line) => total + (line.amount ?? 0), 0);
  const includesTax = taxTotal(input) > settings.roundingMinor && input.invoice.total !== null && Math.abs(sum - input.invoice.total) <= settings.roundingMinor;
  if (includesTax) {
    problems.push({ owner: "clerk", text: `Line amounts include GST. The order is before GST. The lines add up to ${formatMoney(sum, currency)}, the total with tax.` });
  } else if (Math.abs(sum - taxable) > settings.roundingMinor) {
    problems.push({
      owner: "clerk",
      text: `The lines add up to ${formatMoney(sum, currency)}, but the value before tax is ${formatMoney(taxable, currency)}.`,
    });
  }
  const numbers = { sumOfLines: sum, taxable };
  return problems.length ? holdFor(problems, numbers) : pass(`The lines add up to ${formatMoney(taxable, currency)}.`, numbers);
}

const taxTotal = ({ invoice }: RuleInput) =>
  (invoice.cgst ?? 0) + (invoice.sgst ?? 0) + (invoice.igst ?? 0) + (invoice.otherTax ?? 0);

function totalArithmetic(input: RuleInput): Finding {
  const { currency, taxable, total } = input.invoice;
  if (!currency || taxable === null || total === null) return skipped("Not checked, because an amount or the currency is missing.");
  const tax = taxTotal(input);
  const expected = taxable + tax;
  const numbers = { taxable, tax, expected, total };
  if (Math.abs(expected - total) > input.settings.roundingMinor) {
    return hold(
      `The total does not add up: ${formatMoney(taxable, currency)} plus ${formatMoney(tax, currency)} tax is ${formatMoney(expected, currency)}, but the invoice says ${formatMoney(total, currency)}.`,
      numbers,
    );
  }
  return pass(`Value before tax plus tax equals the total, ${formatMoney(total, currency)}.`, numbers);
}

function vendorKnown({ invoice, vendor, vendorMatchedBy }: RuleInput): Finding {
  const name = invoice.vendorName ?? "This company";
  if (!vendor) return hold(`${name} is not in the vendor list.`, { vendorName: invoice.vendorName, taxId: invoice.vendorTaxId });
  if (vendorMatchedBy === "tax-id") return pass(`The tax ID belongs to ${vendor.name}.`, { taxId: vendor.taxId });
  if (vendorMatchedBy === "person") return note(`A person chose ${vendor.name}.`, { taxIdOnInvoice: invoice.vendorTaxId, taxIdOnFile: vendor.taxId });
  if (invoice.vendorTaxId && invoice.vendorTaxId !== vendor.taxId) {
    return hold(
      `The name matches ${vendor.name}, but the tax ID on the invoice is not the one on file.`,
      { taxIdOnInvoice: invoice.vendorTaxId, taxIdOnFile: vendor.taxId },
    );
  }
  return note(`Found ${vendor.name} by name, because the invoice shows no tax ID.`, { taxIdOnFile: vendor.taxId });
}

function gstNumber({ invoice, vendor }: RuleInput): Finding {
  if (!vendor) return skipped("Not checked, because the vendor is unknown.");
  if (vendor.country !== "IN") return pass("Not needed, because the vendor is outside India.");
  if (!invoice.vendorTaxId) return hold("The invoice has no readable GSTIN.");
  const problem = gstinProblem(invoice.vendorTaxId);
  if (problem) return hold(`The GSTIN ${invoice.vendorTaxId} ${problem}.`, { gstin: invoice.vendorTaxId });
  return pass(`The GSTIN ${invoice.vendorTaxId} has a valid format and check digit.`, { gstin: invoice.vendorTaxId });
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
  if (!vendor || !currency || taxable === null) return skipped("Not checked, because the vendor, currency or value before tax is not known yet.");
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
    if (gst !== 0) problems.push({ owner: "clerk", text: "A foreign vendor has charged Indian GST." });
  } else if (gst === 0) {
    if (expected !== 0) problems.push({ owner: "clerk", text: "An Indian vendor has charged no GST." });
  } else if (vendor.state === settings.companyState) {
    if (igst !== 0) problems.push({ owner: "clerk", text: "The vendor is in our state, so the tax should be CGST and SGST, not IGST." });
    if (Math.abs(cgst - sgst) > settings.roundingMinor) problems.push({ owner: "clerk", text: "CGST and SGST should be equal, but they are not." });
  } else if (cgst !== 0 || sgst !== 0) {
    problems.push({ owner: "clerk", text: "The vendor is in another state, so the tax should be IGST, not CGST and SGST." });
  }

  // The order limits only the value before tax, so the tax needs its own limit.
  if (gst !== 0 && expected !== null && Math.abs(gst - expected) > settings.roundingMinor) {
    problems.push({ owner: "manager", text: `The GST is ${money(gst)}, but ${shares.map(([rate, amount]) => `${rate / 100}% of ${money(amount)}`).join(" and ")} is ${money(expected)}.` });
  }
  if (otherTax !== 0) problems.push({ owner: "manager", text: `The invoice adds ${money(otherTax)} of other tax, which the order does not mention.` });

  if (problems.length > 0) return holdFor(problems, numbers);
  if (vendor.country !== "IN") return note("Foreign vendor with no GST. The tax team should review it.", numbers);
  if (gst === 0) return pass("No GST is charged, as the order expects.", numbers);
  const type = igst === 0 ? "CGST and SGST in equal parts, because the vendor is in our state" : "IGST, because the vendor is in another state";
  return pass(`The tax is ${type}.${expected === null ? "" : shares.length > 1 ? ` It matches the ordered rates, ${rates}%.` : ` It is ${rates}% of the value before tax.`}`, numbers);
}

function poFound({ invoice, vendor, po, poMatchedBy, openPos }: RuleInput): Finding {
  if (!vendor) return skipped("Not checked, because the vendor is unknown.");
  if (po && po.vendorId === vendor.id) {
    if (poMatchedBy === "person") return note(`A person chose ${po.number}.`, { po: po.number, poOnInvoice: invoice.poReference });
    return pass(`The invoice refers to ${po.number}.`, { po: po.number });
  }
  const scores = scorePos(invoice, openPos);
  const problem = po
    ? `${po.number} belongs to another vendor.`
    : invoice.poReference
      ? `The invoice refers to ${invoice.poReference}, which does not exist.`
      : "The invoice has no PO number.";
  const options = scores.length
    ? `${scores.length === 1 ? "One open order" : `${scores.length} open orders`} from ${vendor.name} could fit. Which one is it for?`
    : `${vendor.name} has no open orders.`;
  return hold(`${problem} ${options}`, { poOnInvoice: invoice.poReference, candidates: scores.map((s) => s.poNumber).join(", ") }, scores);
}

/** The PO, but only when it belongs to the vendor. */
const usablePo = ({ vendor, po }: RuleInput) => (vendor && po?.vendorId === vendor.id ? po : null);

function poOpen(input: RuleInput): Finding {
  const po = usablePo(input);
  if (!po) return skipped("Not checked, because the order is not known yet.");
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
  if (!po || !currency) return skipped("Not checked, because the order or the currency is not known yet.");
  const tolerance = input.settings.toleranceBps;
  if (lines.length === 0) {
    return holdFor([{ owner: "clerk", text: `The invoice lists no items to compare with ${po.number}.` }], { po: po.number });
  }

  const problems: Problem[] = [];
  const compared = lines.map((line, index) => {
    const label = `Line ${index + 1}, "${line.description}",`;
    const ordered = orderedLine(line.description, po);
    if (!ordered) {
      const isLump = referenceKey(line.description).includes(referenceKey(po.number));
      const count = `${po.lines.length} separate item${po.lines.length === 1 ? "" : "s"}`;
      problems.push({ owner: "clerk", text: isLump ? `${label} bills the order as one sum. ${po.number} has ${count}.` : `${label} is not on ${po.number}.` });
      return { billed: line, ordered: null };
    }
    const quantity = parseQuantity(line.quantity);
    if (quantity === null || line.amount === null) {
      problems.push({ owner: "clerk", text: `${label} needs a readable quantity and amount to compare with ${po.number}.` });
    } else if (quantity <= 0 || (line.unitPrice !== null && !isPositive(line.unitPrice)) || line.amount <= 0) {
      problems.push({ owner: "clerk", text: `${label} is not a normal charge. It may be a credit or a discount.` });
    } else {
      const amount = convert(line.amount, currency, po.currency, input.rates)?.amount;
      const orderedPrice = formatMoney(ordered.unitPriceMinor, po.currency);
      // Without a printed unit price, only the amount is compared. That is the part that gets paid.
      const above = line.unitPrice !== null && amount !== undefined
        && priceIsAbove({ text: line.unitPrice, currency }, { minor: ordered.unitPriceMinor, currency: po.currency }, tolerance, input.rates);
      if (amount === undefined) problems.push({ owner: "manager", text: `${label} is priced in ${currency}, and there is no exchange rate to compare it with the order.` });
      if (above) problems.push({ owner: "manager", text: `${label} costs ${formatMoney(lineTotal("1", line.unitPrice) ?? 0, currency)} each, but the order says ${orderedPrice}.` });
      // The amount is what gets paid, so it is compared with the order too, not only with the invoice's own unit price.
      const most = shareOf(priceOf(quantity, ordered.unitPriceMinor), 10_000 + tolerance) + 1;
      if (!above && amount !== undefined && amount > most) {
        problems.push({
          owner: "manager",
          text: `${label} is billed at ${formatMoney(amount, po.currency)}, but ${quantity / 1000} at the ordered ${orderedPrice} is ${formatMoney(priceOf(quantity, ordered.unitPriceMinor), po.currency)}.`,
        });
      }
    }
    return { billed: line, ordered };
  });
  for (const [ordered, quantity] of quantitiesOnPo(input)) {
    const approved = parseQuantity(ordered.approvedQuantity)!;
    if (approved + quantity > parseQuantity(ordered.quantity)!) {
      const already = approved > 0 ? ` and ${approved / 1000} are already on approved invoices` : "";
      problems.push({ owner: "manager", text: `The invoice bills ${quantity / 1000} of "${ordered.description}", but ${Number(ordered.quantity)} were ordered${already}.` });
    }
  }
  const numbers = { po: po.number, linesCompared: lines.length, priceTolerancePercent: tolerance / 100 };
  return problems.length ? holdFor(problems, numbers, compared) : pass(`Every item is on ${po.number}, within the ordered price and quantity.`, numbers, compared);
}

function sameCurrency(input: RuleInput): Finding {
  const po = usablePo(input);
  const { currency, taxable } = input.invoice;
  if (!po || !currency || taxable === null) return skipped("Not checked, because the order, currency or amount is not known yet.");
  if (currency === po.currency) return pass(`The invoice and ${po.number} are both in ${currency}.`, { invoice: currency, po: po.currency });
  const converted = convert(taxable, currency, po.currency, input.rates);
  const rate = converted?.rate;
  return hold(
    `The invoice is in ${currency} but ${po.number} is in ${po.currency}. ` +
      (converted && rate
        ? `${formatMoney(taxable, currency)} is about ${formatMoney(converted.amount, po.currency)} at the rate of ${rate.date} (1 ${rate.base} = ${Number(rate.rate)} ${rate.quote}).`
        : "There is no exchange rate on file."),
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
  if (!po || amount === null) return skipped("Not checked, because the order or the amount is not known yet.");
  const cap = convert(input.settings.toleranceCapMinor, "INR", po.currency, input.rates);
  if (!cap) return skipped(`Not checked, because there is no exchange rate for ${po.currency}.`);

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
    return hold(`${po.number} would be billed ${money(extra)} above its ordered prices. The most allowed on the whole order is ${money(allowed)}.`, numbers);
  }
  if (newTotal <= limit) return pass(`${po.number} will have ${money(newTotal)} used of ${money(po.valueMinor)}.`, numbers);
  const start = amount <= limit ? "This invoice is fine alone, but it takes" : "This invoice takes";
  return hold(`${start} ${po.number} to ${money(newTotal)} against an order of ${money(po.valueMinor)}. The limit is ${money(limit)}.`, numbers);
}

function describeDuplicate(invoiceNumber: string | null, match: DuplicateMatch): Finding {
  const other = match.earlier;
  const numbers = { thisInvoice: invoiceNumber, earlierInvoice: other.number, earlierRun: other.runId, earlierDecision: other.decision, verdict: match.verdict };
  const name = `${other.number ?? "an earlier invoice"} of ${other.date ?? "an unknown date"}`;
  if (match.verdict === "copy-of-approved") {
    return reject(`This is a copy of ${name}, which was approved. The date, items and amount are the same, and the invoice numbers match or look alike.`, numbers, match);
  }
  if (match.verdict === "copy-of-held") {
    return hold(`This is the same as ${name}, which is on hold. Compare the two: either one could be the genuine invoice.`, numbers, match);
  }
  const labels = { number: "invoice number", date: "date", items: "items", total: "amount", period: "service period" };
  const same = Object.entries(labels).filter(([key]) => match.same[key as keyof typeof labels]).map(([, label]) => label);
  return hold(`This may be a copy of ${name}. These match: ${same.join(", ")}.`, numbers, match);
}

function duplicate(input: RuleInput): Finding {
  const { invoice, vendor, po, earlier } = input;
  if (!vendor) return skipped("Not checked, because the vendor is unknown.");
  const matches = compareWithEarlier(invoice, po, earlier, input.settings.roundingMinor);
  const suspects = matches.filter((m) => m.verdict !== "different" && m.verdict !== "monthly").map((m) => describeDuplicate(invoice.number, m));

  // Each earlier invoice is cleared on its own. Clearing one never hides another.
  const open = suspects.find((s) => !wasAccepted(input, "duplicate", s.numbers!));
  if (open) return open;
  if (suspects.length > 0) {
    const cleared = suspects.map((s) => s.numbers!.earlierInvoice ?? "an earlier invoice").join(", ");
    return { result: "accepted", sentence: `A person confirmed that this is not a copy of ${cleared}.`, numbers: { cleared } };
  }
  const monthly = matches.find((m) => m.verdict === "monthly");
  if (monthly) {
    return pass(`Looks like ${monthly.earlier.number}, but this is a regular bill for a new period, ${invoice.periodStart} to ${invoice.periodEnd}.`);
  }
  return pass("No earlier invoice from this vendor looks like this one.");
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
  if (!vendor) return skipped("Not checked, because the vendor is unknown.");
  const numbers = {
    accountOnInvoice: invoice.bankAccount && maskAccount(invoice.bankAccount),
    accountOnFile: maskAccount(vendor.bankAccount),
    codeOnInvoice: invoice.bankCode,
    codeOnFile: vendor.bankCode,
  };
  const changed = bankChange(input);
  if (!changed && !invoice.bankAccount) return note(`The invoice shows no bank account. The one on file, ${numbers.accountOnFile}, stays in use.`);
  if (!changed) return pass(`The bank account matches the one on file, ${numbers.accountOnFile}.`, numbers);
  const warning = suspiciousText(input).length > 0
    ? `Possible fraud. The bank ${changed} changed and the document has hidden text.`
    : `Bank ${changed} changed. Verify before paying.`;
  return hold(`${warning} Call ${vendor.name} on ${vendor.phone}, the number on file, not one from the invoice.`, numbers);
}

function hiddenText(input: RuleInput): Finding {
  const found = input.hiddenText;
  if (found.length === 0) return pass("The document has no hidden text.");
  const text = found.map((h) => h.text).join(" / ");
  const quoted = `"${text.replace(/\.$/, "")}"`; // no second full stop after the quote
  const numbers = { hiddenText: text, how: [...new Set(found.map((h) => h.reason))].join(", ") };
  if (suspiciousText(input).length === 0) return note(`The document has a pale copy mark, which many GST invoices have: ${quoted}.`, numbers);
  if (suspiciousText(input).every((h) => h.reason !== "invisible")) {
    return note(`The document has very small or off-page text, which software often adds: ${quoted}.`, numbers);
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
