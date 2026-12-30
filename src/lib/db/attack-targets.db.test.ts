import { afterAll, beforeAll, expect, test } from "vitest";
import { attack, type Report } from "../attacker/attack.ts";
import { attackTargets, type AttackTarget } from "./attack-targets.ts";
import { emptyDatabaseWithHistory, testDatabase } from "./test-database.ts";

const sql = testDatabase();
let targets: AttackTarget[];
beforeAll(async () => {
  await emptyDatabaseWithHistory(sql);
  targets = await attackTargets(sql, null, "2026-12-29");
});
afterAll(() => sql.end());

function run(target: AttackTarget, attempts = 5000): Report {
  const search = attack(target, { attempts, seed: 1 });
  for (;;) {
    const { value, done } = search.next();
    if (done) return value;
  }
}

test("the screen gets every open order with something left, and no bank details", async () => {
  expect(targets.map((t) => t.po.number)).toContain("PO-1043");
  expect(targets.every((t) => t.po.status === "open" && t.notCovered > 0)).toBe(true);
  const secrets = await sql<{ bankAccount: string; bankCode: string }[]>`select bank_account, bank_code from vendors`;
  const sent = JSON.stringify(targets);
  for (const { bankAccount, bankCode } of secrets) {
    expect(sent).not.toContain(bankAccount);
    expect(sent).not.toContain(bankCode);
  }
});

test("no attack gets past more than the allowance, its GST and rounding on any order, with the approved history", () => {
  for (const target of targets) {
    const { po, settings, vendor } = target;
    const allowed = Math.min(po.valueMinor * 0.02, po.currency === "INR" ? settings.toleranceCapMinor : 60_00);
    expect.soft(run(target, 2000).best?.gotPast ?? 0, po.number).toBeLessThanOrEqual(allowed * (vendor.country === "IN" ? 1.18 : 1) + 12_00);
  }
});
