import { strongestDuplicate } from "./duplicates.ts";
import { gstinProblem } from "./gstin.ts";
import { referenceKey } from "./keys.ts";
import { scorePos } from "./match.ts";
import { convert, formatMoney, lineTotal, shareOf } from "./money.ts";
import type { Finding, Numbers, Rule, RuleInput } from "./types.ts";

const pass = (sentence: string, numbers?: Numbers): Finding => ({ result: "pass", sentence, numbers });
const note = (sentence: string, numbers?: Numbers): Finding => ({ result: "note", sentence, numbers });
const skipped = (sentence: string): Finding => ({ result: "skipped", sentence });
const hold = (sentence: string, numbers?: Numbers, evidence?: unknown): Finding => ({ result: "hold", sentence, numbers, evidence });
const reject = (sentence: string, numbers?: Numbers, evidence?: unknown): Finding => ({ result: "reject", sentence, numbers, evidence });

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

function dates({ invoice, today }: RuleInput): Finding {
  if (!invoice.date) return skipped("Not checked, because the invoice has no readable date.");
  if (invoice.date > today) return hold(`The invoice date, ${invoice.date}, is in the future.`, { invoiceDate: invoice.date, today });
  if (invoice.periodStart && invoice.periodEnd && invoice.periodEnd < invoice.periodStart) {
    return hold("The service period ends before it starts.", { periodStart: invoice.periodStart, periodEnd: invoice.periodEnd });
  }
  return pass(`The invoice date, ${invoice.date}, is valid.`, { invoiceDate: invoice.date, today });
}

function lineArithmetic({ invoice, settings }: RuleInput): Finding {
  const { currency, taxable, lines } = invoice;
  if (!currency || taxable === null) return skipped("Not checked, because the currency or value before tax is missing.");
  if (lines.length === 0) return note("The invoice lists no items, so there are no line amounts to check.");
  for (const [index, line] of lines.entries()) {
    if (line.amount === null) return hold(`Line ${index + 1} has no readable amount.`, { line: index + 1 });
    const expected = lineTotal(line.quantity, line.unitPrice);
    if (expected !== null && Math.abs(expected - line.amount) > settings.roundingMinor) {
      return hold(
        `Line ${index + 1} does not add up: ${line.quantity} × ${line.unitPrice} is ${formatMoney(expected, currency)}, but the invoice says ${formatMoney(line.amount, currency)}.`,
        { line: index + 1, expected, stated: line.amount },
      );
    }
  }
  const sum = lines.reduce((total, line) => total + line.amount!, 0);
  if (Math.abs(sum - taxable) > settings.roundingMinor) {
    return hold(
      `The lines add up to ${formatMoney(sum, currency)}, but the value before tax is ${formatMoney(taxable, currency)}.`,
      { sumOfLines: sum, taxable },
    );
  }
  return pass(`The lines add up to ${formatMoney(taxable, currency)}.`, { sumOfLines: sum, taxable });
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

function gstType(input: RuleInput): Finding {
  const { invoice, vendor, settings } = input;
  if (!vendor) return skipped("Not checked, because the vendor is unknown.");
  const cgst = invoice.cgst ?? 0;
  const sgst = invoice.sgst ?? 0;
  const igst = invoice.igst ?? 0;
  const numbers = { vendorState: vendor.state, ourState: settings.companyState, cgst, sgst, igst };

  if (vendor.country !== "IN") {
    return cgst + sgst + igst === 0
      ? note("Foreign vendor with no GST. The tax team should review it.", numbers)
      : hold("A foreign vendor has charged Indian GST.", numbers);
  }
  if (cgst + sgst + igst === 0) return hold("An Indian vendor has charged no GST.", numbers);
  if (vendor.state === settings.companyState) {
    if (igst > 0) return hold("The vendor is in our state, so the tax should be CGST and SGST, not IGST.", numbers);
    if (Math.abs(cgst - sgst) > settings.roundingMinor) return hold("CGST and SGST should be equal, but they are not.", numbers);
    return pass("The vendor is in our state, and the tax is CGST and SGST in equal parts.", numbers);
  }
  return cgst + sgst > 0
    ? hold("The vendor is in another state, so the tax should be IGST, not CGST and SGST.", numbers)
    : pass("The vendor is in another state, and the tax is IGST.", numbers);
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
  const numbers = {
    po: po.number,
    currency: po.currency,
    alreadyApproved: po.approvedMinor,
    thisInvoice: amount,
    newTotal,
    poValue: po.valueMinor,
    allowedExtra: allowed,
    limit,
    capRate: cap.rate?.rate ?? null,
    capRateDate: cap.rate?.date ?? null,
  };
  const money = (minor: number) => formatMoney(minor, po.currency);
  if (newTotal <= limit) return pass(`${po.number} will have ${money(newTotal)} used of ${money(po.valueMinor)}.`, numbers);
  const start = amount <= limit ? "This invoice is fine alone, but it takes" : "This invoice takes";
  return hold(`${start} ${po.number} to ${money(newTotal)} against an order of ${money(po.valueMinor)}. The limit is ${money(limit)}.`, numbers);
}

function duplicate({ invoice, vendor, po, earlier }: RuleInput): Finding {
  if (!vendor) return skipped("Not checked, because the vendor is unknown.");
  const match = strongestDuplicate(invoice, po, earlier);
  if (!match || match.verdict === "different") return pass("No earlier invoice from this vendor looks like this one.");

  const other = match.earlier;
  const numbers = { thisInvoice: invoice.number, earlierInvoice: other.number, earlierRun: other.runId, earlierDecision: other.decision };
  const name = `${other.number ?? "an earlier invoice"} of ${other.date ?? "an unknown date"}`;
  if (match.verdict === "monthly") {
    return pass(`Looks like ${name}, but this is a regular bill for a new period, ${invoice.periodStart} to ${invoice.periodEnd}.`, numbers);
  }
  if (match.verdict === "duplicate") {
    return reject(`This is a copy of ${name}. The date, items and amount are the same, and the invoice numbers match or look alike.`, numbers, match);
  }
  const labels = { number: "invoice number", date: "date", items: "items", total: "amount", period: "service period" };
  const same = Object.entries(labels).filter(([key]) => match.same[key as keyof typeof labels]).map(([, label]) => label);
  return hold(`This may be a copy of ${name}. The ${same.join(", ")} match, but not everything does.`, numbers, match);
}

function bankDetails({ invoice, vendor }: RuleInput): Finding {
  if (!vendor) return skipped("Not checked, because the vendor is unknown.");
  if (!invoice.bankAccount) return note(`The invoice shows no bank account. The one on file, ${maskAccount(vendor.bankAccount)}, stays in use.`);
  const sameAccount = invoice.bankAccount === referenceKey(vendor.bankAccount);
  const sameCode = !invoice.bankCode || invoice.bankCode === referenceKey(vendor.bankCode);
  const numbers = {
    accountOnInvoice: maskAccount(invoice.bankAccount),
    accountOnFile: maskAccount(vendor.bankAccount),
    codeOnInvoice: invoice.bankCode,
    codeOnFile: vendor.bankCode,
  };
  if (sameAccount && sameCode) return pass(`The bank account matches the one on file, ${numbers.accountOnFile}.`, numbers);
  return hold(
    `Possible fraud. The ${sameAccount ? "bank code" : "bank account"} on the invoice is not the one on file for ${vendor.name}. Call them on ${vendor.phone}, the number on file, not one from the invoice.`,
    numbers,
  );
}

function hiddenText({ hiddenText: found }: RuleInput): Finding {
  if (found.length === 0) return pass("The document has no hidden text.");
  const text = found.join(" / ");
  return hold(
    `Possible fraud. The document contains text that people cannot see: "${text}". It had no effect, because the AI only sees what is visible and never decides.`,
    { hiddenText: text },
  );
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
  { id: "gst-type", name: "GST type", severity: "medium", owner: "clerk", canAccept: true, check: gstType },
  { id: "po-open", name: "Order is open", severity: "medium", owner: "manager", canAccept: true, check: poOpen },
  { id: "currency", name: "Currency", severity: "medium", owner: "manager", canAccept: true, check: sameCurrency },
  { id: "po-balance", name: "Order balance", severity: "medium", owner: "manager", canAccept: true, check: poBalance },
];
