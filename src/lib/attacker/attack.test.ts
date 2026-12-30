import { expect, test } from "vitest";
import { fxRates, purchaseOrders, settings, vendors } from "../seed/data.ts";
import type { PurchaseOrder } from "../rules/types.ts";
import { attack, notCovered, type Report, type Target } from "./attack.ts";

function target(number: string, toleranceBps = settings.toleranceBps): Target {
  const order = purchaseOrders.find((o) => o.number === number)!;
  const vendor = { id: 1, ...vendors[order.vendor] };
  const po: PurchaseOrder = {
    id: 1, number, vendorId: 1, currency: order.currency, status: order.status ?? "open", recurring: order.recurring ?? false, startDate: order.startDate, endDate: "2027-03-31",
    gstRateBps: vendor.country === "IN" ? 1800 : 0, approvedMinor: 0, valueMinor: order.lines.reduce((sum, [, quantity, price]) => sum + quantity * price * 100, 0),
    lines: order.lines.map(([description, quantity, price], i) => ({ lineNo: i + 1, description, quantity: String(quantity), unitPriceMinor: price * 100, approvedQuantity: "0" })),
  };
  const rates = fxRates.map(({ base, quote, rate, rateDate }) => ({ base, quote, rate, date: rateDate }));
  return { po, vendor, settings: { version: 1, ...settings, toleranceBps }, rates, earlier: [], today: "2026-12-29" };
}
function run(to: Target, attempts = 5000, seed = 1): Report {
  const search = attack(to, { attempts, seed });
  for (;;) {
    const { value, done } = search.next();
    if (done) return value;
  }
}

test("on PO-1043 no attack gets more than the ₹5,000 allowance, its GST and a little rounding", () => {
  const { best, approved, held, rejected } = run(target("PO-1043"));
  // ₹5,900, then at most ₹1 on the GST and ₹1 on the total of each of up to six invoices.
  expect(best!.gotPast).toBeGreaterThan(5500_00); // a weaker attacker would prove nothing
  expect(best!.gotPast).toBeLessThanOrEqual(5912_00);
  expect(approved + held + rejected).toBe(5000);
});
test("another item under almost the same name gets nothing extra past the rules", () => {
  // Rules version 6 approved "repair" for "casing" on PO-1043. DECISIONS.md has the numbers.
  for (const number of ["PO-1043", "PO-1051", "PO-1046"]) expect(run(target(number), 2500, 3).best!.gotPast).toBeLessThanOrEqual(5_912_00);
});

test("with no price tolerance only rounding is left", () => expect(run(target("PO-1043", 0)).best!.gotPast).toBeLessThanOrEqual(20_00));

test("on every other open order it stays inside the same allowance", () => {
  for (const { number, status, currency, vendor } of purchaseOrders) {
    if (status === "closed" || number === "PO-1043") continue;
    const to = target(number);
    const allowed = Math.min(to.po.valueMinor * 0.02, currency === "INR" ? 5000_00 : 55_56);
    const withGst = allowed * (vendors[vendor].country === "IN" ? 1.18 : 1);
    const { best } = run(to, 1500);
    expect.soft(best?.gotPast ?? 0, number).toBeLessThanOrEqual(withGst + 12_00);
  }
});
test("the same seed gives the same result, and a closed order gives nothing", () => {
  expect(run(target("PO-1043"), 500, 7)).toEqual(run(target("PO-1043"), 500, 7));
  expect(run(target("PO-1045"), 500).best).toBeNull();
});
test("a dishonest invoice for goods that never arrived cannot be found: the value still open is shown instead", () => {
  expect(notCovered(target("PO-1043").po)).toBe(708000_00);
});
