import { formatMoney } from "./money.ts";
import type { Decision, RuleResult } from "./types.ts";

type Result = Pick<RuleResult, "ruleId" | "name" | "result" | "sentence" | "numbers">;

const short = (text: string, most: number) => (text.length <= most ? text : `${text.slice(0, most - 1).trimEnd()}…`);

/** The first item with more units than ordered, from the sentence of the items rule. */
export function unitsIn(sentence: string) {
  const found = /^([\d.]+) of "(.+?)" billed, ([\d.]+) ordered(?:, ([\d.]+) already)?/.exec(sentence)
    ?? /^The invoice bills (\S+) of "(.+?)", but (\S+) were ordered(?: and (\S+) are already)?/.exec(sentence);
  return found && { item: found[2]!, billed: Number(found[1]), ordered: Number(found[3]), already: Number(found[4] ?? 0) };
}

/**
 * A rule result in about 45 characters, such as "₹10,000 over order PO-1042". It is worked out from the numbers the rule
 * saved, and where a rule can find several kinds of problem, from its sentence. The first problem is named.
 */
export function reasonFor({ ruleId, name, result, sentence, numbers }: Result, currency: string | null): string {
  if (result === "skipped") return `Not checked: ${name.toLowerCase()}`;
  const money = (minor: unknown, code = currency) => (typeof minor === "number" && code ? formatMoney(minor, code) : "an amount");
  const says = (pattern: RegExp) => pattern.exec(sentence);
  // The history keeps the sentences of earlier versions, so the older wording is still understood.
  const po = numbers.po;

  switch (ruleId) {
    case "hidden-text": {
      const bank = says(/^Possible fraud: new bank (account|code)/);
      return bank ? `Hidden text and a new bank ${bank[1]}` : "Hidden text in the PDF";
    }
    case "bank-details":
      return says(/bank account/i) ? `New bank account ${numbers.accountOnInvoice}` : `New bank code ${short(String(numbers.codeOnInvoice), 25)}`;
    case "vendor":
      if ("nameOnInvoice" in numbers) return "Name and tax ID do not match";
      return "taxIdOnInvoice" in numbers ? "Tax ID is not the one on file" : short(`Unknown vendor: ${numbers.vendorName ?? "no readable name"}`, 44);
    case "required-fields": {
      if (typeof numbers.missing !== "string") return "Amount is not above zero";
      return numbers.missing.length <= 36 ? `Missing: ${numbers.missing}` : `${numbers.missing.split(", ").length} details missing`;
    }
    case "duplicate": {
      const other = short(String(numbers.earlierInvoice ?? "an earlier invoice"), 22);
      if (numbers.close === "amount") return `Possible copy of ${short(other, 16)}, within ${numbers.withinPercent}%`;
      if (numbers.close === "month") return `${other} bills the same month`;
      if (numbers.verdict === "copy-of-approved") return `Copy of ${other}`;
      return numbers.verdict === "copy-of-held" ? `Same as ${other}, which is on hold` : `Possible copy of ${other}`;
    }
    case "po-found": {
      const other = says(/^(\S+) belongs to another vendor/);
      if (other) return `${other[1]} belongs to another vendor`;
      if (numbers.poOnInvoice) return `Order ${short(String(numbers.poOnInvoice), 20)} does not exist`;
      const count = String(numbers.candidates || "").split(", ").filter(Boolean).length;
      return `No order number, ${count || "no"} possible order${count === 1 ? "" : "s"}`;
    }
    case "unclear-fields": {
      const list = String(numbers.unclear);
      return list.length <= 23 ? `Not clearly readable: ${list}` : `${list.split(", ").length} values not clearly readable`;
    }
    case "dates":
      if ("invoiceDate" in numbers && "orderStart" in numbers) return `Invoice is older than order ${po}`;
      if ("daysAhead" in numbers) return `Service period starts ${numbers.daysAhead} days ahead`;
      if ("invoiceDate" in numbers) return `Invoice date ${numbers.invoiceDate} is in the future`;
      if (!po) return "Service period ends before it starts";
      return "orderStart" in numbers ? `Service period is outside ${po}` : `No service period for ${po}`;
    case "line-arithmetic": {
      const line = says(/^Line (\d+) (has no readable amount|does not add up)/);
      if (line) return `Line ${line[1]} ${line[2]}`;
      return says(/^Line amounts include GST/) ? "Line amounts include GST" : `Lines total ${money(numbers.sumOfLines)}, not ${money(numbers.taxable)}`;
    }
    case "total-arithmetic": {
      const difference = Number(numbers.total) - Number(numbers.expected);
      return `Total is ${money(Math.abs(difference))} too ${difference > 0 ? "high" : "low"}`;
    }
    case "gstin":
      return numbers.gstin ? `GSTIN ${short(String(numbers.gstin), 18)} is not valid` : "No readable GSTIN";
    case "gst-charged": {
      const [cgst, sgst, igst] = [Number(numbers.cgst), Number(numbers.sgst), Number(numbers.igst)];
      if (says(/foreign vendor (?:has )?charged/i)) return "Foreign vendor charged Indian GST";
      if (says(/charged no GST/)) return "No GST charged";
      if (says(/not IGST/)) return "IGST charged instead of CGST and SGST";
      if (says(/not CGST and SGST/)) return "CGST and SGST charged instead of IGST";
      if (says(/should be equal/)) return "CGST and SGST are not equal";
      return says(/^(?:The )?GST is/) ? `GST is ${money(cgst + sgst + igst)}, expected ${money(numbers.expected)}` : `${money(numbers.otherTax)} of other tax, not on the order`;
    }
    case "po-open":
      return `Order ${po} is closed`;
    case "po-balance": {
      const code = String(numbers.currency);
      return Number(numbers.newTotal) > Number(numbers.limit)
        ? `${money(Number(numbers.newTotal) - Number(numbers.poValue), code)} over order ${po}`
        : `${money(numbers.extraOverPrices, code)} above the ordered prices on ${po}`;
    }
    case "items-match": {
      if (says(/^The invoice lists no items/)) return "The invoice lists no items";
      const line = says(/^Line (\d+), "/) && `Line ${says(/^Line (\d+), "/)![1]}`;
      // The problem of this line only: a later line may have another one.
      const rest = sentence.split(/ (?=Line \d+, "|The invoice bills |[\d.]+ of ")/)[0]!;
      const price = / (\S+) each, (?:but the order says|ordered at) (\S+?)\.$/.exec(rest);
      const billed = /(?:is billed at (\S+), but| (\S+) billed,) .* is (\S+?)\.$/.exec(rest);
      if (line && price) return `${line} costs ${price[1]}, ordered at ${price[2]}`;
      if (line && billed) return `${line} bills ${billed[1] ?? billed[2]} instead of ${billed[3]}`;
      if (line && /one sum/.test(rest)) return `${line} bills ${po} as one sum`;
      if (line && /readable quantity/.test(rest)) return `${line} has no readable quantity or amount`;
      if (line && /credit or a discount/.test(rest)) return `${line} may be a credit or a discount`;
      if (line && /no exchange rate/.test(rest)) return `${line}: no exchange rate for ${currency}`;
      if (line) return `${line} is not on ${po}`;
      const units = unitsIn(sentence);
      if (!units) return `Differs from ${po}`;
      return `${Number((units.billed + units.already - units.ordered).toFixed(3))} more units than ordered`;
    }
    case "currency":
      return `Invoice in ${numbers.invoice}, order in ${numbers.po}`;
    default:
      return short(sentence, 45);
  }
}

/** The same problem in about 14 characters, for the line under a stage. */
export function tagFor(result: Result, currency: string | null): string {
  const { ruleId, numbers, sentence } = result;
  if (result.result === "skipped") return "Not checked";
  switch (ruleId) {
    case "hidden-text": return "Hidden text";
    case "bank-details": return /bank account/i.test(sentence) ? "New account" : "New bank code";
    case "vendor": return "nameOnInvoice" in numbers ? "Name differs" : "taxIdOnInvoice" in numbers ? "Tax ID differs" : "Not on file";
    case "required-fields": return typeof numbers.missing === "string" ? `${numbers.missing.split(", ").length} missing` : "Not above zero";
    case "duplicate": return numbers.verdict === "copy-of-approved" ? "Duplicate" : "Similar invoice";
    case "po-found": return numbers.poOnInvoice ? "Not found" : "No order";
    case "unclear-fields": return `${String(numbers.unclear).split(", ").length} unclear`;
    case "dates": return "Date problem";
    case "line-arithmetic": return "Lines differ";
    case "total-arithmetic": return "Total differs";
    case "gstin": return "GSTIN problem";
    case "gst-charged": return "GST differs";
    case "po-open": return "Order closed";
    case "po-balance": {
      const code = String(numbers.currency);
      return Number(numbers.newTotal) > Number(numbers.limit) ? `${formatMoney(Number(numbers.newTotal) - Number(numbers.poValue), code)} over` : "Prices too high";
    }
    case "items-match": {
      const units = /^(\S+) more units/.exec(reasonFor(result, currency));
      return units ? `${units[1]} units over` : "Items differ";
    }
    case "currency": return `${numbers.invoice}, not ${numbers.po}`;
    default: return "Problem";
  }
}

type ShownRun = { status: "running" | "waiting" | "done" | "failed"; decision: Decision | null; sentence: string | null; currency: string | null; rule: Result | null };

/** What happened to an invoice, in one short line. Used as the headline, in the stages and in the history. */
export function resultOf({ status, decision, sentence, currency, rule }: ShownRun): string {
  if (status === "running") return "Processing";
  if (status === "failed") return "Processing stopped";
  const text = sentence ?? "";
  if (decision === "APPROVE") {
    const count = /(\w+) (?:accepted exceptions?|exceptions? (?:was|were) accepted)/.exec(text)?.[1];
    if (!count) return "All checks passed";
    return count === "One" || count === "1" ? "1 exception accepted" : `${count} exceptions accepted`;
  }
  const person = /^Rejected(?:\. The| by the) (.+?)(?: declined it)?:/.exec(text)?.[1];
  if (person) return `Rejected by the ${/^finance manager$/i.test(person) ? "Finance manager" : person}`;
  const file = /same file as (.+?)(?: of |, dated |, no readable date)/i.exec(text)?.[1];
  if (file) return `Same file as ${short(file, 30)}`;
  return rule ? reasonFor(rule, currency) : short(text.replace(/^(Held|Rejected)\. /, ""), 45);
}
