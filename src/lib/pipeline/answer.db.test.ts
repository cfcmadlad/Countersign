import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { answerReview, type Answer } from "../db/answer.ts";
import { getRun } from "../db/get-run.ts";
import { emptyDatabaseWithHistory, testDatabase } from "../db/test-database.ts";
import type { ExtractedInvoice } from "../reader/types.ts";
import type { Role } from "../rules/types.ts";
import type { SeedInvoice } from "../seed/data.ts";
import { toExtracted } from "../seed/invoice.ts";
import { saveFields } from "../db/save-invoice.ts";
import { runPipeline } from "./run.ts";

// What happens after a person answers. The invoice is already read, so no file and no AI are needed.
const sql = testDatabase();
beforeAll(() => emptyDatabaseWithHistory(sql));
afterAll(() => sql.end());

const never = () => Promise.reject(new Error("An answer must not read the invoice again."));
const tools = { sql, read: never, loadFile: never, today: () => "2026-12-29" };

async function start(invoice: Omit<SeedInvoice, "po"> & { po: string | null }, change: (fields: ExtractedInvoice) => void = () => {}) {
  const workspaceId = randomUUID();
  const fields = toExtracted({ ...invoice, po: invoice.po ?? "" });
  change(fields);
  const [run] = await sql<{ id: string }[]>`
    insert into runs (workspace_id, file_name, file_hash) values (${workspaceId}, 'x.pdf', ${randomUUID()}) returning id`;
  const runId = run!.id;
  await saveFields(sql, runId, fields);
  await runPipeline(tools, runId, 1);
  const see = async () => (await getRun(sql, runId, workspaceId))!;
  const reply = async (role: Role, answer: Answer["answer"], reason = "Checked with purchasing") => {
    const attempt = await answerReview(sql, { runId, workspaceId, role }, (await see()).review!.id, { answer, reason });
    if (attempt) await runPipeline(tools, runId, attempt);
    return see();
  };
  return { runId, workspaceId, see, reply };
}

// Steel that fits both open orders from Palar, and shows no order number.
const steel: Parameters<typeof start>[0] = { vendor: "palar", number: "PST-940", date: "2026-12-22", po: null, currency: "INR", tax: "igst", lines: [["Steel, tonne", 3, 60000]] };
const castings = (number: string, housings: number, shields: number): SeedInvoice => ({
  vendor: "kaveri", number, date: "2026-12-20", po: "PO-1042", currency: "INR", tax: "cgst-sgst",
  lines: [["Bearing housing, cast iron", housings, 1250], ["Motor end shield", shields, 900]],
});

test("two orders fit: the clerk chooses, and the run continues to a decision", async () => {
  const run = await start(steel);
  const held = await run.see();
  expect(held).toMatchObject({ status: "waiting", assignedRole: "clerk", sentence: expect.stringContaining("2 open orders") });
  expect(held.orderChoices.map((o) => o.number)).toEqual(["PO-1046", "PO-1047"]);
  const done = await run.reply("clerk", { kind: "choose", id: held.orderChoices[0]!.id });
  expect(done).toMatchObject({ status: "done", decision: "APPROVE", sentence: expect.stringContaining("PO-1046 will have ₹6,60,000 used") });
  expect(done.stages.filter((s) => s.attempt === 2).map((s) => s.stage).sort()).toEqual(["act", "decide", "match", "risk", "validate", "vendor"]);
  expect(done.events.map((e) => [e.actor, e.action])).toEqual([["Rules engine", "HOLD"], ["AP clerk", "Chose PO-1046"], ["Rules engine", "APPROVE"]]);
});

test("choosing an order never skips the later checks", async () => {
  const run = await start(steel, (fields) => { fields.bankAccountNumber.value = "999900001111"; });
  // The bank change is the more serious question, so the manager is asked first.
  expect(await run.see()).toMatchObject({ assignedRole: "manager", sentence: expect.stringContaining("Bank account changed") });
  const next = await run.reply("manager", { kind: "accept" });
  expect(next).toMatchObject({ status: "waiting", assignedRole: "clerk", review: { ruleId: "po-found" } });

  // 14 tonnes are more than either order has left, whatever the clerk picks.
  const large = await start({ ...steel, number: "PST-941", lines: [["Steel, tonne", 14, 60000]] });
  const after = await large.reply("clerk", { kind: "choose", id: (await large.see()).orderChoices[0]!.id });
  expect(after).toMatchObject({ status: "waiting", assignedRole: "manager", review: { ruleId: "po-balance" } });
});

test("only an open order of the same vendor can be chosen", async () => {
  const run = await start(steel);
  for (const number of ["PO-1042", "PO-1045"]) {
    const [order] = await sql<{ id: number }[]>`select id from purchase_orders where number = ${number}`;
    await expect(run.reply("clerk", { kind: "choose", id: order!.id })).rejects.toThrow("from the list");
  }
  expect(await run.see()).toMatchObject({ status: "waiting" });
});

test("the slow overrun: the manager accepts the money, then the units, and both are on record", async () => {
  const run = await start(castings("K-3", 200, 100));
  const held = await run.see();
  expect(held.sentence).toBe("Held. This invoice is fine alone, but it takes PO-1042 to ₹10,10,000 against an order of ₹10,00,000. The limit is ₹10,05,000.");
  expect(held.orderUse!.approved.map((a) => a.amountMinor)).toEqual([335000_00, 335000_00]);
  await expect(run.reply("clerk", { kind: "accept" })).rejects.toThrow("Only the Finance manager");
  expect(await run.reply("manager", { kind: "accept" })).toMatchObject({ status: "waiting", review: { ruleId: "items-match" } });
  expect(await run.reply("manager", { kind: "accept" })).toMatchObject({ decision: "APPROVE", sentence: expect.stringContaining("2 exceptions were accepted by a person") });
});

test("declining ends in a rejection with the person's reason, and uses nothing up", async () => {
  const run = await start(castings("K-4", 200, 100));
  const reviewId = (await run.see()).review!.id;
  const done = await run.reply("manager", { kind: "decline" }, "We never ordered these");
  expect(done).toMatchObject({ status: "done", decision: "REJECT", assignedRole: null, review: null, sentence: "Rejected. The finance manager declined it: We never ordered these" });
  expect(done.events.at(-1)).toMatchObject({ actor: "Finance manager", action: "Declined", reason: "We never ordered these" });
  expect(done.stages.find((s) => s.stage === "act")!.summary).toBe("Closed. Nothing will be paid.");
  expect(await sql`select 1 from approvals where run_id = ${run.runId}`).toHaveLength(0);
  // It stays closed.
  await expect(answerReview(sql, { ...run, role: "manager" }, reviewId, { answer: { kind: "accept" }, reason: "Changed my mind" })).rejects.toThrow("already answered");
});

test("two answers at the same moment: one counts", async () => {
  const run = await start(castings("K-5", 200, 100));
  const { id } = (await run.see()).review!;
  const send = (kind: "accept" | "decline") => answerReview(sql, { ...run, role: "manager" }, id, { answer: { kind }, reason: "Same moment" });
  const results = await Promise.allSettled([send("accept"), send("decline")]);
  expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
});

test("another visitor cannot answer, and nobody can answer the sample history", async () => {
  const run = await start(castings("K-6", 200, 100));
  const { id } = (await run.see()).review!;
  await expect(answerReview(sql, { runId: run.runId, workspaceId: randomUUID(), role: "manager" }, id, { answer: { kind: "accept" }, reason: "Not mine" })).rejects.toThrow("already answered");
  const [sample] = await sql<{ id: string; reviewId: number }[]>`select r.id, v.id as review_id from runs r join reviews v on v.run_id = r.id where r.is_sample and v.assigned_role = 'manager'`;
  await expect(answerReview(sql, { runId: sample!.id, workspaceId: randomUUID(), role: "manager" }, sample!.reviewId, { answer: { kind: "accept" }, reason: "Sample" })).rejects.toThrow("already answered");
});

test("a missing total can be typed in but not accepted, and everything is checked again", async () => {
  const run = await start(castings("K-7", 10, 0), (fields) => { fields.total = { value: null, source: null, page: null, unclear: false }; fields.lineItems.pop(); });
  expect(await run.see()).toMatchObject({ review: { ruleId: "required-fields" }, assignedRole: "clerk" });
  await expect(run.reply("clerk", { kind: "accept" })).rejects.toThrow("cannot be answered that way");
  await expect(run.reply("clerk", { kind: "correct", values: {} })).rejects.toThrow("Please check: total");
  await expect(run.reply("clerk", { kind: "correct", values: { total: "lots" } })).rejects.toThrow("Please check: total");
  // A wrong total is caught by the arithmetic.
  expect(await run.reply("clerk", { kind: "correct", values: { total: "99999.00" } })).toMatchObject({ review: { ruleId: "total-arithmetic" } });
});

test("a clerk corrects an unclear field, but cannot change a field that was not asked about", async () => {
  const run = await start(castings("K-8", 10, 10), (fields) => { fields.invoiceNumber = { value: "K-B", source: "K-B", page: 1, unclear: true }; });
  const done = await run.reply("clerk", { kind: "correct", values: { invoiceNumber: "K-8", total: "1.00" } });
  expect(done).toMatchObject({ decision: "APPROVE" });
  expect(done.fields).toMatchObject({ invoiceNumber: { value: "K-8", unclear: false }, total: { value: "25370.00" } });
  expect(done.events[1]).toMatchObject({ action: "Typed in invoice number K-8 (was K-B)" });
});

test("an unknown vendor is chosen from the list, and the bank account is still compared", async () => {
  const run = await start(castings("K-9", 10, 10), (fields) => { fields.vendorName.value = "Kaveri Castings"; fields.vendorTaxId.value = "29AAAAA0000A1Z5"; fields.bankAccountNumber.value = "123412341234"; });
  const held = await run.see();
  expect(held).toMatchObject({ review: { ruleId: "vendor" }, assignedRole: "clerk" });
  const next = await run.reply("clerk", { kind: "choose", id: held.vendorChoices.find((v) => v.name.startsWith("Kaveri"))!.id });
  expect(next).toMatchObject({ review: { ruleId: "bank-details" }, assignedRole: "manager" });
});
