import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, expect, test } from "vitest";
import { answerReview } from "../db/answer.ts";
import { getRun } from "../db/get-run.ts";
import { emptyDatabaseWithHistory, testDatabase } from "../db/test-database.ts";
import type { InvoiceReader } from "../reader/types.ts";
import type { SeedInvoice } from "../seed/data.ts";
import { toExtracted } from "../seed/invoice.ts";
import { receive } from "./receive.ts";
import { runPipeline } from "./run.ts";

// Counts every statement sent to the database, BEGIN and COMMIT included, and every AI call. The AI is a stand-in.
const LIMIT = 45; // it was 88 on 30 December, before step 8 of docs/BUILD_PLAN.md

const statements: string[] = [];
const sql = testDatabase((text) => void statements.push(text));
beforeAll(() => emptyDatabaseWithHistory(sql));
afterAll(() => sql.end());

const castings: SeedInvoice = { vendor: "kaveri", number: "KPC/26-27/0402", date: "2026-12-28", po: "PO-1043", currency: "INR", tax: "cgst-sgst", lines: [["Pump casing, ductile iron", 100, 2000]] };

function setUp(invoice: SeedInvoice) {
  const fields = toExtracted(invoice);
  if (invoice === castings) {
    fields.invoiceDate.source = "28 Dec 2026"; // as printed on the sample
    fields.taxableValue.source = "2,00,000.00";
    fields.total.source = "2,36,000.00";
    fields.cgst.source = fields.sgst.source = "18,000.00";
  }
  let aiCalls = 0;
  const read: InvoiceReader = async () => ({ invoice: (aiCalls++, fields), model: "stand-in", inputTokens: 1, outputTokens: 1, attempts: 1 });
  const files = new Map<string, Uint8Array>();
  const store = async (path: string, file: Uint8Array) => void files.set(path, file);
  return { store, calls: () => aiCalls, tools: { sql, read, today: () => "2026-12-29", loadFile: async (path: string) => files.get(path)! } };
}

test("an approved run stays inside its limit of statements and uses the AI once, an exact copy not at all", async () => {
  const { store, tools, calls } = setUp(castings);
  const workspace = randomUUID();
  const pdf = new Uint8Array(await readFile("public/samples/normal.pdf"));
  await sql`select 1`; // opens a connection, so its own set-up is not counted
  statements.length = 0;
  const { runId } = await receive(sql, store, workspace, "x.pdf", pdf);
  // The file is still in memory after the upload, so it is not downloaded.
  await runPipeline({ ...tools, loadFile: () => Promise.reject(new Error("downloaded again")) }, runId, 1, pdf);
  const count = statements.length;
  console.log(`Database statements for one approved run: ${count} (limit ${LIMIT})`);
  expect((await getRun(sql, runId, workspace))!.decision).toBe("APPROVE");
  expect(calls()).toBe(1);
  expect(count).toBeLessThanOrEqual(LIMIT);

  expect((await receive(sql, store, workspace, "copy.pdf", pdf)).finished).toBe(true);
  expect(calls()).toBe(1);
});

test("an answer does not use the AI again", async () => {
  const { store, tools, calls } = setUp({ ...castings, number: "KPC/26-27/0418", po: "PO-1042", lines: [["Bearing housing, cast iron", 200, 1250], ["Motor end shield", 100, 900]] });
  const workspace = randomUUID();
  // A scan, so that the reading is not compared with the text of another invoice.
  const { runId } = await receive(sql, store, workspace, "x.pdf", new Uint8Array(await readFile("public/samples/poor-scan.pdf")));
  await runPipeline(tools, runId, 1);
  const held = (await getRun(sql, runId, workspace))!;
  const attempt = await answerReview(sql, { runId, workspaceId: workspace, role: "manager" }, held.review!.id, { answer: { kind: "accept" }, reason: "Agreed" });
  await runPipeline(tools, runId, attempt!);
  expect(calls()).toBe(1);
});
