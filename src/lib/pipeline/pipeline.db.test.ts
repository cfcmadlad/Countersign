import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, expect, test } from "vitest";
import { getFilePath, getRun } from "../db/get-run.ts";
import { emptyDatabaseWithHistory, testDatabase } from "../db/test-database.ts";
import { ReaderError, type ExtractedInvoice, type InvoiceReader } from "../reader/types.ts";
import { toExtracted } from "../seed/invoice.ts";
import { receive } from "./receive.ts";
import { claimRetry, runPipeline } from "./run.ts";

// The whole path from upload to decision, with a real PDF and database. Only the AI and file storage are stand-ins.
const sql = testDatabase();
beforeAll(() => emptyDatabaseWithHistory(sql));
afterAll(() => sql.end());

const files = new Map<string, Uint8Array>();
const store = async (path: string, file: Uint8Array) => void files.set(path, file);
// One byte more than the sample, so that it counts as an upload and never uses the saved reading.
const pdf = async () => new Uint8Array([...await readFile("public/samples/normal.pdf"), 10]);

// What a correct reading of the sample looks like, with the date as it is printed.
function correct(): ExtractedInvoice {
  const invoice = toExtracted({ vendor: "kaveri", number: "KPC/26-27/0402", date: "2026-12-28", po: "PO-1043", currency: "INR", tax: "cgst-sgst", lines: [["Pump casing, ductile iron", 100, 2000]] });
  invoice.invoiceDate.source = "28 Dec 2026";
  invoice.taxableValue.source = "2,00,000.00";
  invoice.total.source = "2,36,000.00";
  invoice.cgst.source = invoice.sgst.source = "18,000.00";
  return invoice;
}
const reader = (invoice = correct()): InvoiceReader => async () => ({ invoice, model: "stand-in", inputTokens: 1, outputTokens: 1, attempts: 1 });
const tools = (read = reader()) => ({ sql, read, today: () => "2026-12-29", loadFile: async (path: string) => files.get(path)! });

test("a normal invoice goes from upload to approval, and every stage is recorded", async () => {
  const workspace = randomUUID();
  const { runId, finished } = await receive(sql, store, workspace, "invoice.pdf", await pdf());
  expect(finished).toBe(false);
  await runPipeline(tools(), runId, 1);
  const run = (await getRun(sql, runId, workspace))!;
  expect(run).toMatchObject({ status: "done", decision: "APPROVE", sentence: "Approved. ₹2,00,000 of ₹6,00,000 billed on PO-1043." });
  expect(run.stages.map((s) => `${s.stage} ${s.status}`).sort()).toEqual(
    ["act done", "decide done", "inspect done", "match done", "read done", "receive done", "risk done", "validate done", "vendor done"]);
  expect(run.stages.every((s) => s.finishedAt && s.summary)).toBe(true);
  expect(run.stages.find((s) => s.stage === "read")!.summary).toContain("8 of 8 key fields match the PDF text");

  // Another visitor sees neither the run nor the file.
  expect(await getRun(sql, runId, randomUUID())).toBeNull();
  expect(await getFilePath(sql, runId, randomUUID())).toBeNull();
  expect(await getFilePath(sql, runId, null)).toBeNull();

  // The same file again is rejected without using the AI.
  const again = await receive(sql, store, workspace, "copy.pdf", await pdf());
  expect(again.finished).toBe(true);
  expect(await getRun(sql, again.runId, workspace)).toMatchObject({ decision: "REJECT", sentence: expect.stringContaining("Same file as KPC/26-27/0402") });
});

test("a total the AI made up is held, because it is not in the PDF", async () => {
  const workspace = randomUUID();
  const { runId } = await receive(sql, store, workspace, "x.pdf", await pdf());
  const wrong = correct();
  wrong.total.source = "2,35,999.50";
  wrong.total.value = "235999.50"; // within the rounding allowance, so only the comparison can notice it
  await runPipeline(tools(reader(wrong)), runId, 1);
  expect(await getRun(sql, runId, workspace)).toMatchObject({ status: "waiting", decision: "HOLD", assignedRole: "clerk", sentence: expect.stringContaining("Not clearly readable: total") });
});

test("an invoice number with a missing digit and a wrong date are held, although the copied text is right", async () => {
  const workspace = randomUUID();
  const { runId } = await receive(sql, store, workspace, "x.pdf", await pdf());
  const wrong = correct();
  wrong.invoiceNumber.value = "KPC/26-27/040";
  wrong.invoiceDate.value = "2026-12-18";
  await runPipeline(tools(reader(wrong)), runId, 1);
  expect(await getRun(sql, runId, workspace)).toMatchObject({ decision: "HOLD", assignedRole: "clerk", sentence: expect.stringContaining("Not clearly readable: invoice number, invoice date") });
});

test("a failed AI call stops the run, counts toward the limit, and can be retried once", async () => {
  const workspace = randomUUID();
  const { runId } = await receive(sql, store, workspace, "x.pdf", await pdf());
  expect(await claimRetry(sql, runId, workspace)).toBeNull(); // still running
  const failure = Object.assign(new ReaderError("unavailable", "AI reader not available. Try again."), { attempts: 3 });
  await runPipeline(tools(() => Promise.reject(failure)), runId, 1);
  expect(await getRun(sql, runId, workspace)).toMatchObject({ status: "failed", decision: null, sentence: "AI reader not available. Try again." });
  expect((await sql`select ai_calls from runs where id = ${runId}`)[0]).toEqual({ aiCalls: 3 });

  expect(await claimRetry(sql, runId, randomUUID())).toBeNull(); // not theirs
  const claims = await Promise.all([claimRetry(sql, runId, workspace), claimRetry(sql, runId, workspace)]);
  expect(claims.toSorted()).toEqual([2, null]);
  await runPipeline(tools(), runId, 2);
  expect(await getRun(sql, runId, workspace)).toMatchObject({ decision: "APPROVE" });
});

test("unexpected errors are not shown to the visitor", async () => {
  const workspace = randomUUID();
  const { runId } = await receive(sql, () => Promise.reject(new Error("secret host name")), workspace, "x.pdf", await pdf());
  expect((await getRun(sql, runId, workspace))!.sentence).toBe("Processing failed. Try again.");
});

test("bad files and too many uploads are refused", async () => {
  const send = (file: Uint8Array, workspace = randomUUID()) => receive(sql, store, workspace, "x.pdf", file);
  await expect(send(new Uint8Array())).rejects.toThrow("empty");
  await expect(send(Buffer.from("hello"))).rejects.toThrow("not a PDF");
  await expect(send(new Uint8Array(4 * 1024 * 1024 + 1))).rejects.toThrow("larger than 4 MB");
  const workspace = randomUUID();
  const file = await pdf();
  const sent = await Promise.allSettled(Array.from({ length: 22 }, () => send(file, workspace)));
  expect(sent.filter((r) => r.status === "fulfilled")).toHaveLength(20);
});

test("while the AI is busy, the reading stage says which attempt is next", async () => {
  const seen: string[] = [];
  const { runId } = await receive(sql, store, randomUUID(), "x.pdf", await pdf());
  const busy: InvoiceReader = async (pages, onRetry) => {
    await onRetry!(2, 5);
    const [stage] = await sql<{ summary: string }[]>`select summary from run_stages where run_id = ${runId} and stage = 'read'`;
    seen.push(stage!.summary);
    return reader()(pages);
  };
  await runPipeline(tools(busy), runId, 1);
  expect(seen).toEqual(["Reader busy, attempt 2 of 5"]);
  expect((await sql`select from run_stages where run_id = ${runId} and status <> 'done'`).length).toBe(0);
});
