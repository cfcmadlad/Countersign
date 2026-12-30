import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { runPipeline } from "../pipeline/run.ts";
import type { ExtractedInvoice } from "../reader/types.ts";
import { pastInvoices, type SeedInvoice } from "../seed/data.ts";
import { toExtracted } from "../seed/invoice.ts";
import { answerReview } from "./answer.ts";
import { getRun } from "./get-run.ts";
import { saveFields } from "./save-invoice.ts";
import { emptyDatabaseWithHistory, testDatabase } from "./test-database.ts";

// The cases of rules/outside-review.test.ts that need the database: with the sample history, through every stage.
const sql = testDatabase();
beforeAll(() => emptyDatabaseWithHistory(sql));
afterAll(() => sql.end());

const never = () => Promise.reject(new Error("Not needed."));
const tools = { sql, read: never, loadFile: never, today: () => "2026-12-30" };

async function send(invoice: SeedInvoice, workspaceId: string = randomUUID(), change: (fields: ExtractedInvoice) => void = () => {}) {
  const fields = toExtracted(invoice);
  change(fields);
  const [run] = await sql<{ id: string }[]>`
    insert into runs (workspace_id, file_name, file_hash) values (${workspaceId}, 'x.pdf', ${randomUUID()}) returning id`;
  await saveFields(sql, run!.id, fields);
  await runPipeline(tools, run!.id, 1);
  const see = async () => (await getRun(sql, run!.id, workspaceId))!;
  return { runId: run!.id, workspaceId, see };
}
const past = (number: string) => pastInvoices.find((i) => i.number === number)!;

test("1,001 bearings on the date of INV-1023, which billed 1,000", async () => {
  const run = await send({ ...past("INV-1023"), number: "INV-1090", lines: [["Deep groove ball bearing 6205", 1001, 150]] });
  expect(await run.see()).toMatchObject({ decision: "HOLD", assignedRole: "clerk", review: { ruleId: "duplicate" }, sentence: expect.stringContaining("amount within 2%"), earlier: { decision: "APPROVE" } });
});

const cleaning = (number: string, period: [string, string]): SeedInvoice => ({ ...past("NFS/26-27/118"), number, date: "2026-12-28", period });
test("December billed in two halves at the full price: the second is held", async () => {
  const first = await send(cleaning("N-1", ["2026-12-01", "2026-12-15"]));
  expect((await first.see()).decision).toBe("APPROVE");
  const second = await send(cleaning("N-2", ["2026-12-16", "2026-12-31"]), first.workspaceId);
  expect(await second.see()).toMatchObject({ decision: "HOLD", assignedRole: "clerk", sentence: expect.stringContaining("Both service periods start in 2026-12.") });
  // The clerk can still clear it.
  const { review } = await second.see();
  const attempt = await answerReview(sql, { ...second, role: "clerk" }, review!.id, { answer: { kind: "accept" }, reason: "Two teams, agreed" });
  await runPipeline(tools, second.runId, attempt!);
  expect((await second.see()).decision).toBe("APPROVE");
});
test("periods from the middle of one month to the next are genuine", async () => {
  const first = await send(cleaning("N-3", ["2026-12-15", "2027-01-14"]));
  expect((await first.see()).decision).toBe("APPROVE");
  const second = await send(cleaning("N-4", ["2027-01-15", "2027-02-14"]), first.workspaceId);
  expect((await second.see()).decision).toBe("APPROVE");
});

test("a name that does not belong to the GSTIN: the clerk chooses the vendor, and the run continues", async () => {
  const castings: SeedInvoice = { vendor: "kaveri", number: "K-1", date: "2026-12-28", po: "PO-1043", currency: "INR", tax: "cgst-sgst", lines: [["Pump casing, ductile iron", 10, 2000]] };
  const run = await send(castings, randomUUID(), (fields) => { fields.vendorName.value = "Global Trade Solutions"; });
  const held = await run.see();
  expect(held).toMatchObject({ decision: "HOLD", assignedRole: "clerk", review: { ruleId: "vendor" } });
  const kaveri = held.vendorChoices.find((v) => v.name.startsWith("Kaveri"))!;
  const attempt = await answerReview(sql, { ...run, role: "clerk" }, held.review!.id, { answer: { kind: "choose", id: kaveri.id }, reason: "Called them: new trade name" });
  await runPipeline(tools, run.runId, attempt!);
  expect(await run.see()).toMatchObject({ status: "done", decision: "APPROVE" });
});
