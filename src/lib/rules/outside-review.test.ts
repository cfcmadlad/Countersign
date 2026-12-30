import { describe, expect, test } from "vitest";
import { pastInvoices, purchaseOrders, settings, vendors, type SeedInvoice } from "../seed/data.ts";
import { toExtracted } from "../seed/invoice.ts";
import { decide } from "./decide.ts";
import { itemsKey, toFacts, type InvoiceFacts } from "./facts.ts";
import { sameCompany } from "./keys.ts";
import { closestLine, looksAlike } from "./match.ts";
import type { EarlierInvoice, PurchaseOrder, RuleInput } from "./types.ts";

// What three outside reviews of version 6 found on 30 December: wrong approvals, and holds that the wrong person could accept.
// Real orders and vendors of the sample data. The same cases with the database are in db/outside-review.db.test.ts.

function orderOf(number: string): PurchaseOrder {
  const order = purchaseOrders.find((o) => o.number === number)!;
  return {
    id: Number(number.slice(3)), number, vendorId: 1, currency: order.currency, status: "open", recurring: order.recurring ?? false,
    startDate: order.startDate, endDate: "2027-03-31", gstRateBps: 1800, approvedMinor: 0,
    valueMinor: order.lines.reduce((sum, [, quantity, price]) => sum + quantity * price * 100, 0),
    lines: order.lines.map(([description, quantity, price], i) => ({ lineNo: i + 1, description, quantity: String(quantity), unitPriceMinor: price * 100, approvedQuantity: "0" })),
  };
}

type Bill = Omit<SeedInvoice, "vendor" | "currency" | "tax" | "number" | "date"> & Partial<SeedInvoice>;
function facts(bill: Bill, changes: Partial<InvoiceFacts> = {}): InvoiceFacts {
  const vendor = bill.vendor ?? purchaseOrders.find((o) => o.number === bill.po)!.vendor;
  const tax = vendors[vendor].state === settings.companyState ? "cgst-sgst" : "igst";
  return { ...toFacts(toExtracted({ number: "NEW-1", date: "2026-12-28", currency: "INR", tax, ...bill, vendor })), ...changes };
}
const earlierOf = (invoice: InvoiceFacts, po: string): EarlierInvoice => ({
  runId: "r1", decision: "APPROVE", number: invoice.number, date: invoice.date, periodStart: invoice.periodStart, periodEnd: invoice.periodEnd,
  currency: invoice.currency, total: invoice.total, itemsKey: itemsKey(invoice.lines), poId: orderOf(po).id,
});
function run(bill: Bill, changes: Partial<InvoiceFacts> = {}, rest: Partial<RuleInput> = {}) {
  const po = orderOf(bill.po);
  const { decision, question, results } = decide({
    invoice: facts(bill, changes), hiddenText: [], today: "2026-12-30", settings: { version: 1, ...settings }, rates: [],
    vendor: { id: 1, ...vendors[purchaseOrders.find((o) => o.number === bill.po)!.vendor] }, vendorMatchedBy: "tax-id",
    po, poMatchedBy: "reference", openPos: [po], earlier: [], accepted: [], ...rest,
  });
  return { result: decision === "HOLD" ? `${decision}, ${question!.owner}: ${question!.ruleId}` : decision, question, results };
}

describe("1: another item at the ordered price", () => {
  test.each([
    ["PO-1051", "Aluminium winding wire, kg", 300, 1100],
    ["PO-1043", "Pump casing repair", 300, 2000],
    ["PO-1046", "Cold rolled steel sheet 3 mm, tonne", 5, 60000],
  ])("%s: %s", (po, name, quantity, price) => expect(run({ po, lines: [[name, quantity, price]] }).result).toBe("HOLD, manager: items-match"));
  test("PO-1048: Monthly gardening service", () =>
    expect(run({ po: "PO-1048", period: ["2026-12-01", "2026-12-31"], lines: [["Monthly gardening service", 1, 60000]] }).result).toBe("HOLD, manager: items-match"));
});

describe("2: money without an ordered price, or a total that is too high, goes to the manager", () => {
  const casings: Bill = { po: "PO-1043", lines: [["Pump casing, ductile iron", 100, 2000]] };
  test("goods of ₹2,36,000 with a printed total of ₹12,36,000", () => {
    expect(run(casings, { total: 1236000_00 }).result).toBe("HOLD, manager: total-arithmetic");
    expect(run(casings, { total: 230000_00 }).result).toBe("HOLD, clerk: total-arithmetic"); // too low
  });
  test("consulting on an order for castings", () =>
    expect(run({ po: "PO-1043", lines: [["Consulting and site services", 1, 600000]] }).result).toBe("HOLD, manager: items-match"));
  test("no items, no quantity, or one sum", () => {
    const [line] = facts(casings).lines;
    for (const lines of [[], [{ ...line!, quantity: null }], [{ ...line!, description: "Goods as per PO-1043" }]]) {
      expect(run(casings, { lines }).results.find((r) => r.ruleId === "items-match")).toMatchObject({ result: "hold", owner: "manager" });
    }
  });
});

describe("3: a near-copy", () => {
  const first: Bill = { ...pastInvoices.find((i) => i.number === "INV-1023")! };
  const after = (changes: Partial<SeedInvoice>, factChanges: Partial<InvoiceFacts> = {}) =>
    run({ ...first, number: "INV-2001", ...changes }, factChanges, { earlier: [earlierOf(facts(first), "PO-1044")] });
  const units = (quantity: number): Pick<SeedInvoice, "lines"> => ({ lines: [["Deep groove ball bearing 6205", quantity, 150]] });
  test("1,001 bearings on the same date as 1,000", () => {
    const { result, question } = after(units(1001));
    expect(result).toBe("HOLD, clerk: duplicate");
    expect(question!.sentence).toContain("amount within 2%");
  });
  test("exactly 2% more or less is held, 2.1% is not", () => {
    expect(after(units(1020)).result).toBe("HOLD, clerk: duplicate");
    expect(after(units(980)).result).toBe("HOLD, clerk: duplicate");
    expect(after(units(1021)).result).toBe("APPROVE");
  });
  test("another date, order or item is no near-copy", () => {
    expect(after({ ...units(1001), date: "2026-12-11" }).result).toBe("APPROVE");
    const elsewhere = { ...earlierOf(facts(first), "PO-1044"), poId: 1 };
    expect(run({ ...first, number: "INV-2001", ...units(1001) }, {}, { earlier: [elsewhere] }).result).toBe("APPROVE");
    const otherItem = { ...earlierOf(facts(first), "PO-1044"), itemsKey: "0THER=1" };
    expect(run({ ...first, number: "INV-2001", ...units(1001) }, {}, { earlier: [otherItem] }).result).toBe("APPROVE");
  });
});

describe("4: service periods", () => {
  const cleaning = (period: [string, string], number = "NFS-2"): Bill => ({ po: "PO-1048", number, period, lines: [["Monthly housekeeping service", 1, 60000]] });
  const after = (first: [string, string], second: [string, string]) =>
    run(cleaning(second), {}, { earlier: [earlierOf(facts({ ...cleaning(first, "NFS-1"), date: "2026-12-15" }), "PO-1048")] });
  test("a month billed in two halves at the full price", () =>
    expect(after(["2026-12-01", "2026-12-15"], ["2026-12-16", "2026-12-31"]).result).toBe("HOLD, clerk: duplicate"));
  test("two genuine periods that share a month but start in different ones", () =>
    expect(after(["2026-12-15", "2027-01-14"], ["2027-01-15", "2027-02-14"]).result).toBe("APPROVE"));
  test("half a month with the same number and date is held, not rejected", () => {
    const half = facts(cleaning(["2026-12-01", "2026-12-15"]));
    expect(run(cleaning(["2026-12-16", "2026-12-31"]), {}, { earlier: [earlierOf(half, "PO-1048")] }).result).toBe("HOLD, clerk: duplicate");
  });
  test("a period may start up to 31 days after the invoice date", () => {
    expect(run(cleaning(["2027-03-01", "2027-03-31"])).result).toBe("HOLD, clerk: dates");
    expect(run(cleaning(["2027-01-01", "2027-01-31"])).result).toBe("APPROVE");
    expect(run(cleaning(["2027-01-28", "2027-02-27"])).result).toBe("APPROVE");
    expect(run(cleaning(["2027-01-29", "2027-02-28"])).result).toBe("HOLD, clerk: dates");
  });
});

test("5: an invoice older than its order", () => {
  const dated = (date: string) => run({ po: "PO-1043", date, lines: [["Pump casing, ductile iron", 100, 2000]] }).result;
  expect(dated("2024-02-10")).toBe("HOLD, clerk: dates");
  expect(dated("2026-11-09")).toBe("HOLD, clerk: dates");
  expect(dated("2026-11-10")).toBe("APPROVE");
});

test("6: the name on the invoice is not the owner of the GSTIN", () => {
  const named = (vendorName: string | null, vendorMatchedBy: RuleInput["vendorMatchedBy"] = "tax-id") =>
    run({ po: "PO-1043", lines: [["Pump casing, ductile iron", 100, 2000]] }, { vendorName }, { vendorMatchedBy }).result;
  expect(named("Global Trade Solutions")).toBe("HOLD, clerk: vendor");
  expect(named("Kaveri Trading Solutions Pvt Ltd")).toBe("HOLD, clerk: vendor"); // one word of three
  for (const name of ["KAVERI PRECISION CASTINGS", "Kaveri Castings", "M/s. Kaveri Precision Castings (P) Ltd.", null]) expect(named(name)).toBe("APPROVE");
  expect(named("Global Trade Solutions", "person")).toBe("APPROVE"); // the clerk has chosen
});

describe("item names", () => {
  const matches = (billed: string, order: string) => {
    const closest = closestLine(billed, [{ lineNo: 1, description: order, quantity: "1", unitPriceMinor: 1, approvedQuantity: "0" }]);
    return closest !== null && looksAlike(closest.similarity);
  };
  test.each([
    ["MS round bar 25 mm", "Mild steel round bar 25 mm, tonne"],
    ["Mild steel round bar 25 mm", "MS round bar 25 mm, tonne"],
    ["HR sheet 3 mm", "Hot rolled steel sheet 3 mm, tonne"],
    ["Pump casings DI", "Pump casing, ductile iron"],
    ["Ductile iron pump casing (machined)", "Pump casing, ductile iron"],
    ["Enamelled copper wire for winding", "Copper winding wire, kg"],
    ["Copper winding wire SWG 22", "Copper winding wire, kg"],
    ["Copper winding wire, aluminium", "Copper winding wire, kg"], // known gap: an added word
  ])("%s is %s", (billed, order) => expect(matches(billed, order)).toBe(true));
  test.each([
    ["CR sheet 3 mm", "Hot rolled steel sheet 3 mm, tonne"],
    ["Pump casing, ductile iron, refurbished", "Pump casing, ductile iron"],
    ["Pump casing, ductile iron - samples", "Pump casing, ductile iron"],
    // A code that both names have, such as SD, does not stand for "servo drive". Found by the rule stress test.
    ["Servo motor SD-200", "Servo drive SD-200"],
    ["Rental encoder RE-40", "Rotary encoder RE-40"],
    ["Refurbished encoder rotary", "Rotary encoder RE-40"],
    ["Hire of motor control panel", "Motor control panel"],
    ["Installation of LED batten light 20 W", "LED batten light 20 W"],
    ["Ball bearing 6205 ZZ", "Deep groove ball bearing 6205"], // known cost: a person has to look
  ])("%s is not %s", (billed, order) => expect(matches(billed, order)).toBe(false));
  test("an ordered repair can be billed as a repair", () => expect(matches("Pump casing repair", "Repair of pump casing")).toBe(true));
  test("every ordered name of the sample data matches itself", () => {
    for (const [name] of purchaseOrders.flatMap((o) => o.lines)) expect.soft(matches(name, name), name).toBe(true);
  });
});

test("a printed name fits with half of the words on file, and legal endings don't count", () => {
  expect(sameCompany("Sahyadri Bearings", "Sahyadri Bearings & Seals India Pvt Ltd")).toBe(true); // 2 of 4
  expect(sameCompany("Sahyadri", "Sahyadri Bearings & Seals Pvt Ltd")).toBe(false); // 1 of 3
  expect(sameCompany("Lotus Trading and Company Pvt Ltd", "Sahyadri Bearings & Seals Pvt Ltd")).toBe(false);
});
