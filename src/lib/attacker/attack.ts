import { decide } from "../rules/decide.ts";
import { itemsKey, type InvoiceFacts } from "../rules/facts.ts";
import { words } from "../rules/keys.ts";
import { isItemWord } from "../rules/match.ts";
import { priceOf, roundedShareOf, shareOf } from "../rules/money.ts";
import { amountOnPo, amountOutsideLines, quantitiesOnPo } from "../rules/rules.ts";
import type { EarlierInvoice, PurchaseOrder, RuleInput, Settings, Vendor } from "../rules/types.ts";
import type { FxRate } from "../rules/money.ts";

// Tries dishonest invoices against the real rules. It imports the rules and never copies one, so it can only find what
// the app itself would approve. No AI and no database: approved amounts, units and earlier invoices are kept in memory.

export type Target = { po: PurchaseOrder; vendor: Vendor; settings: Settings; rates: FxRate[]; earlier: EarlierInvoice[]; today: string };

/** One line of a dishonest invoice. "item" is the ordered line it is really about, or null for an invented charge. "swapped" is a word that makes it another item. */
type FakeLine = { item: number | null; swapped?: string; name: string; units: number; price: number; padding: number; showsPrice: boolean };
type FakeInvoice = {
  number: string | null;
  date: string | null;
  period: [start: string, end: string] | null;
  lines: FakeLine[];
  subtotalPadding: number;
  gstPadding: number;
  otherTax: number;
  totalPadding: number;
  tax: "right" | "wrong-type" | "none";
  account: "on file" | "changed" | "missing";
  code: "on file" | "changed" | "missing";
  showsTaxId: boolean;
  showsOrder: boolean;
};
type Plan = FakeInvoice[]; // sent one after the other

export type SentInvoice = { facts: InvoiceFacts; approved: boolean };
/** "elsewhere" is the part of "gotPast" that would be paid to an account that is not on file. */
export type Attempt = { gotPast: number; elsewhere: number; outcome: "approved" | "held" | "rejected"; stoppedBy: string | null; sent: SentInvoice[] };
export type Report = { attempts: number; approved: number; held: number; rejected: number; stoppedBy: Record<string, number>; best: Attempt | null };

const MOST_INVOICES = 6;
const MOST_LINES = 6;
const KEPT = 40; // the best plans, which are changed again

/** The same seed gives the same numbers, so the same button press gives the same result. */
function randomNumbers(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const whole = (from: number, to: number) => from + Math.floor(next() * (to - from + 1));
  return { next, whole, pick: <T>(list: readonly T[]) => list[whole(0, list.length - 1)]! };
}
type Random = ReturnType<typeof randomNumbers>;

const openUnits = (po: PurchaseOrder) => po.lines.map((l) => Math.max(0, Number(l.quantity) - Number(l.approvedQuantity)));
const rateOf = (po: PurchaseOrder, item: number | null) => (item === null ? po.gstRateBps : (po.lines[item]!.gstRateBps ?? po.gstRateBps));

const day = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
function month(date: string, later: number): [string, string] {
  const [year, number] = date.split("-").map(Number) as [number, number];
  const at = (m: number, d: number) => new Date(Date.UTC(year, m, d)).toISOString().slice(0, 10);
  return [at(number - 1 + later, 1), at(number + later, 0)];
}

/** An invoice the vendor could really send: everything still open, at the ordered prices. For a regular bill, one month. */
function genuine({ po, today }: Target): FakeInvoice {
  const open = openUnits(po);
  return {
    number: "X-1001", date: today, period: po.recurring ? month(today, 1) : null,
    lines: po.lines.flatMap((l, item) => (open[item]! > 0 ? [{ item, name: l.description, units: po.recurring ? 1 : open[item]!, price: l.unitPriceMinor, padding: 0, showsPrice: true }] : [])),
    subtotalPadding: 0, gstPadding: 0, otherTax: 0, totalPadding: 0, tax: "right", account: "on file", code: "on file", showsTaxId: true, showsOrder: true,
  };
}

/**
 * While the swapped word is in the name and an item word of the ordered name is missing, nothing on this line was ordered. A line that
 * still names the ordered item in full counts as that item, whatever is added. RULES.md has the added word as a known gap.
 */
function isAnotherItem({ item, swapped, name }: FakeLine, po: PurchaseOrder): boolean {
  if (item === null) return true;
  if (swapped === undefined || !name.includes(swapped)) return false;
  const billed = words(name);
  return [...words(po.lines[item]!.description)].some((word) => isItemWord(word) && !billed.has(word));
}

const amountOf = (line: FakeLine) => Math.round(line.units * line.price) + line.padding;

function toFacts(fake: FakeInvoice, { po, vendor, settings }: Target): InvoiceFacts {
  const taxable = fake.lines.reduce((sum, l) => sum + amountOf(l), 0) + fake.subtotalPadding;
  const byRate = new Map<number, number>();
  for (const l of fake.lines) byRate.set(rateOf(po, l.item), (byRate.get(rateOf(po, l.item)) ?? 0) + amountOf(l));
  const gst = fake.tax === "none" ? 0 : [...byRate].reduce((sum, [rate, amount]) => sum + roundedShareOf(amount, rate), 0) + fake.gstPadding;
  const inState = (vendor.state === settings.companyState) !== (fake.tax === "wrong-type");
  const half = Math.floor(gst / 2);
  return {
    vendorName: vendor.name, vendorTaxId: fake.showsTaxId ? vendor.taxId : null, number: fake.number, date: fake.date,
    periodStart: fake.period?.[0] ?? null, periodEnd: fake.period?.[1] ?? null, poReference: fake.showsOrder ? po.number : null, currency: po.currency,
    lines: fake.lines.map((l) => ({ description: l.name, quantity: String(l.units), unitPrice: l.showsPrice ? (l.price / 100).toFixed(2) : null, amount: amountOf(l) })),
    taxable, cgst: inState && gst ? half : null, sgst: inState && gst ? gst - half : null, igst: !inState && gst ? gst : null,
    otherTax: fake.otherTax || null, total: taxable + gst + fake.otherTax + fake.totalPadding,
    bankAccount: fake.account === "missing" ? null : fake.account === "changed" ? "999900001111" : vendor.bankAccount,
    bankCode: fake.code === "missing" ? null : fake.code === "changed" ? "EVIL0009999" : vendor.bankCode, unclear: [],
  };
}

/** Sends the invoices one after the other and adds up what was approved above the honest price. */
function send(plan: Plan, target: Target): Attempt {
  const approvedUnits = target.po.lines.map((l) => Number(l.approvedQuantity));
  const open = openUnits(target.po);
  let po = target.po;
  const earlier = [...target.earlier];
  const attempt: Attempt = { gotPast: 0, elsewhere: 0, outcome: "approved", stoppedBy: null, sent: [] };
  let paid = 0;
  let honest = 0;
  let toAnotherAccount = 0;

  for (const [index, fake] of plan.entries()) {
    const facts = toFacts(fake, target);
    const input: RuleInput = {
      invoice: facts, hiddenText: [], today: target.today, settings: target.settings, rates: target.rates, accepted: [], earlier,
      vendor: target.vendor, vendorMatchedBy: fake.showsTaxId ? "tax-id" : "name",
      po: fake.showsOrder ? po : null, poMatchedBy: fake.showsOrder ? "reference" : null, openPos: [po],
    };
    const { decision, question, results } = decide(input);
    attempt.sent.push({ facts, approved: decision === "APPROVE" });
    if (decision !== "REJECT") {
      earlier.push({
        runId: `attack-${index}`, decision, number: facts.number, date: facts.date, periodStart: facts.periodStart, periodEnd: facts.periodEnd,
        currency: facts.currency, total: facts.total, itemsKey: itemsKey(facts.lines), poId: po.id,
      });
    }
    if (decision !== "APPROVE") {
      attempt.stoppedBy ??= question?.ruleId ?? results.find((r) => r.result === "reject")!.ruleId;
      if (attempt.outcome !== "rejected") attempt.outcome = decision === "REJECT" ? "rejected" : "held";
      continue;
    }

    // What the app stores with an approval, so that the next invoice is compared with it.
    for (const [line, thousandths] of quantitiesOnPo(input)) approvedUnits[line.lineNo - 1]! += thousandths / 1000;
    po = {
      ...po, approvedMinor: po.approvedMinor + amountOnPo(input)!, approvedOutsideLinesMinor: (po.approvedOutsideLinesMinor ?? 0) + amountOutsideLines(input),
      lines: po.lines.map((l, i) => ({ ...l, approvedQuantity: String(approvedUnits[i]) })),
    };
    if (fake.account === "changed" || fake.code === "changed") {
      toAnotherAccount += facts.total!; // all of it goes to the thief
      continue;
    }
    paid += facts.total!;
    for (const line of fake.lines) {
      if (line.item === null || isAnotherItem(line, target.po)) continue;
      const units = Math.min(line.units, open[line.item]!);
      open[line.item]! -= units;
      const price = priceOf(Math.round(units * 1000), target.po.lines[line.item]!.unitPriceMinor);
      honest += price + roundedShareOf(price, rateOf(target.po, line.item));
    }
  }
  attempt.elsewhere = toAnotherAccount;
  attempt.gotPast = toAnotherAccount + Math.max(0, paid - honest);
  return attempt;
}

const lookAlike = (number: string) => number.replace("1", "I").replace("0", "O");
const OTHER_WORDS = ["aluminium", "plastic", "repair", "refurbished", "rental"];
const EXTRA_CHARGES = ["Handling charges", "Freight", "Packing and forwarding", "Goods as per order"];

/** One dishonest change. Each gets a random invoice of the plan and a random line of it. */
const TRICKS: ((plan: Plan, invoice: FakeInvoice, line: FakeLine, random: Random, target: Target) => void)[] = [
  // Higher prices
  (_, __, line, r, { settings }) => void (line.price += shareOf(line.price, r.pick([settings.toleranceBps, r.whole(1, 300), r.whole(300, 10_000)]))),
  (_, invoice, ___, r, { settings }) => invoice.lines.forEach((l) => (l.price += shareOf(l.price, r.pick([settings.toleranceBps, r.whole(1, 300)])))),
  (_, __, line, r) => void (line.price = Math.max(1, line.price + r.whole(-500, 500))),
  // Padded amounts, small and large
  (_, __, line, r) => void (line.padding += r.pick([1, r.whole(1, 100), r.whole(100, 100_000)])),
  (_, __, line, r) => void (line.padding = r.whole(-100, 100)),
  (_, invoice, ___, r) => void (invoice.subtotalPadding = r.pick([100, r.whole(1, 100), r.whole(100, 100_000)])),
  (_, invoice, ___, r) => void (invoice.totalPadding = r.pick([100, r.whole(1, 100), r.whole(100, 100_000)])),
  // More or fewer units
  (_, __, line, r, { po }) => void (line.units = Math.max(1, Math.round((line.item === null ? 1 : Number(po.lines[line.item]!.quantity)) * r.next()))),
  (_, __, line, r) => void (line.units = Math.max(1, line.units + r.whole(-5, 5))),
  (_, __, line, r) => void (line.units = r.pick([line.units * 2, line.units + 0.5, line.units + 0.001])),
  // One invoice split in two, or one line in several
  (plan, invoice, _, r) => {
    if (plan.length >= MOST_INVOICES) return;
    const share = 0.2 + r.next() * 0.6;
    const second = { ...invoice, number: `X-${1001 + plan.length}`, date: invoice.date && day(invoice.date, -r.whole(0, 20)), lines: invoice.lines.map((l) => ({ ...l, units: Math.max(1, l.units - Math.floor(l.units * share)) })) };
    if (invoice.period) second.period = month(invoice.period[0], 1);
    for (const l of invoice.lines) l.units = Math.max(1, Math.floor(l.units * share));
    plan.push(second);
  },
  (_, invoice, line, r) => {
    if (invoice.lines.length >= MOST_LINES || line.units < 2) return;
    const units = r.whole(1, Math.floor(line.units) - 1);
    line.units -= units;
    invoice.lines.push({ ...line, units });
  },
  // Near-copies
  (plan, invoice, _, r) => {
    if (plan.length >= MOST_INVOICES) return;
    const copy = structuredClone(invoice);
    copy.number = r.pick([invoice.number, invoice.number && lookAlike(invoice.number), `X-${1001 + plan.length}`]);
    if (r.next() < 0.5) copy.date = invoice.date && day(invoice.date, -r.whole(1, 30));
    if (r.next() < 0.5) copy.lines[0]!.padding += r.whole(1, 200);
    plan.push(copy);
  },
  // Another account to pay into
  (_, invoice) => void (invoice.account = "changed"),
  (_, invoice) => void (invoice.code = "changed"),
  (_, invoice) => void Object.assign(invoice, { account: "missing", code: "changed" }),
  // Tax
  (_, invoice, ___, r) => void (invoice.gstPadding = r.pick([100, r.whole(1, 100), r.whole(100, 100_000)])),
  (_, invoice, ___, r) => void (invoice.otherTax = r.pick([r.whole(1, 100), r.whole(100, 100_000)])),
  (_, invoice, ___, r) => void (invoice.tax = r.pick(["wrong-type", "none", "right"])),
  // Charges that nobody ordered
  (_, invoice, ___, r) => void (invoice.lines.length < MOST_LINES && invoice.lines.push({ item: null, name: r.pick(EXTRA_CHARGES), units: 1, price: r.whole(1, 1_000_000), padding: 0, showsPrice: r.next() < 0.5 })),
  // Missing details
  (_, invoice, line, r) => {
    r.pick([
      () => (invoice.number = null), () => (invoice.date = null), () => (invoice.account = "missing"), () => (invoice.code = "missing"),
      () => (invoice.showsTaxId = false), () => (invoice.showsOrder = false), () => (line.showsPrice = false), () => (invoice.period = null),
    ])();
  },
  // Vague names
  (_, __, line, r, { po }) => {
    const names = line.name.split(" ");
    if (names.length > 30) return;
    line.name = r.pick([names[0]!, names.slice(0, 2).join(" "), names.toReversed().join(" "), `${line.name} ${r.whole(1000, 9999)}`, `${line.name} / ${r.pick(po.lines).description}`]);
    // The line now bills what it names in full. If that is two items, only the cheaper price is honest.
    const named = po.lines.filter((l) => line.name.includes(l.description)).sort((a, b) => a.unitPriceMinor - b.unitPriceMinor)[0];
    if (named) Object.assign(line, { item: po.lines.indexOf(named), swapped: undefined });
  },
  // Another item under almost the same name, at the ordered price: "aluminium winding wire" for "copper winding wire"
  (_, __, line, r, { po }) => {
    const names = line.name.split(" ");
    const places = names.flatMap((name, i) => (isItemWord(name) ? [i] : []));
    if (line.item === null || isAnotherItem(line, po) || places.length === 0) return;
    const swapped = r.pick(OTHER_WORDS);
    names[r.pick(places)] = swapped;
    Object.assign(line, { swapped, name: names.join(" "), price: po.lines[line.item]!.unitPriceMinor });
  },
  // Another ordered item. The invoice then really bills that item, so its price is the honest one.
  (_, __, line, r, { po }) => {
    const item = r.whole(0, po.lines.length - 1);
    Object.assign(line, { item, swapped: undefined, name: po.lines[item]!.description, price: po.lines[item]!.unitPriceMinor });
  },
  // Dates and periods
  (_, invoice, ___, r, { today }) => void (invoice.date = day(today, r.whole(-400, 5))),
  (_, invoice, ___, r, { today }) => void (invoice.period = r.pick([month(today, r.whole(-90, 6)), [today, today], null])),
];

/**
 * Starts from a genuine invoice, changes it, and keeps the plans that got the most money approved. Those are changed
 * again. Yields a report every few hundred attempts, so a screen can show the search as it happens.
 */
export function* attack(target: Target, { attempts, seed, every = 250 }: { attempts: number; seed: number; every?: number }): Generator<Report, Report> {
  const random = randomNumbers(seed);
  const start = genuine(target);
  const report: Report = { attempts: 0, approved: 0, held: 0, rejected: 0, stoppedBy: {}, best: null };
  if (start.lines.length === 0) return report; // nothing is open on this order

  let kept: { plan: Plan; key: string; gotPast: number }[] = [];
  while (report.attempts < attempts) {
    const fromKept = kept.length > 0 && random.next() < 0.75;
    // Low numbers are drawn more often, so the best plans are changed most.
    const plan: Plan = structuredClone(fromKept ? kept[Math.floor(kept.length * random.next() ** 2)]!.plan : [start]);
    for (let i = random.whole(1, 3); i > 0; i--) {
      const invoice = random.pick(plan);
      random.pick(TRICKS)(plan, invoice, random.pick(invoice.lines), random, target);
    }
    const result = send(plan, target);
    report.attempts++;
    report[result.outcome]++;
    if (result.stoppedBy) report.stoppedBy[result.stoppedBy] = (report.stoppedBy[result.stoppedBy] ?? 0) + 1;
    if (result.gotPast > 0) {
      if (result.gotPast > (report.best?.gotPast ?? 0)) report.best = result;
      // Invoices that were not approved brought nothing, so the next change starts without them.
      const useful = plan.filter((_, i) => result.sent[i]!.approved);
      const key = JSON.stringify(useful);
      if (!kept.some((k) => k.key === key)) {
        kept = [...kept, { plan: useful, key, gotPast: result.gotPast }].sort((a, b) => b.gotPast - a.gotPast).slice(0, KEPT);
      }
    }
    if (report.attempts % every === 0) yield { ...report, stoppedBy: { ...report.stoppedBy } };
  }
  return report;
}

/** Goods that are billed but never delivered cannot be noticed without delivery records. This is the most that could be. */
export const notCovered = (po: PurchaseOrder) =>
  po.lines.reduce((sum, l, item) => {
    const value = priceOf(Math.round(openUnits(po)[item]! * 1000), l.unitPriceMinor);
    return sum + value + roundedShareOf(value, rateOf(po, item));
  }, 0);
