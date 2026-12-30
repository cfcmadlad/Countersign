import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, expect, test } from "vitest";
import { getRun } from "../db/get-run.ts";
import { getSummary } from "../db/list-runs.ts";
import { emptyDatabaseWithHistory, testDatabase } from "../db/test-database.ts";
import { ReaderError, type ExtractedInvoice, type InvoiceReader } from "../reader/types.ts";
import { SAMPLES } from "../samples.ts";
import { receive } from "./receive.ts";
import { runPipeline } from "./run.ts";

// When the AI does not answer, our own samples use a real reading saved on 30 December. An upload never does.
const sql = testDatabase();
beforeAll(() => emptyDatabaseWithHistory(sql));
afterAll(() => sql.end());

const SENTENCE = "AI reader busy. Used the reading of this sample saved on 30 December.";
const fails: InvoiceReader = () => Promise.reject(Object.assign(new ReaderError("unavailable", "AI reader not available. Try again."), { attempts: 5 }));
const hangs: InvoiceReader = () => new Promise(() => {});

async function send(name: string, read: InvoiceReader, { upload = false, givesUpMs = 100, useSavedReadings = true } = {}) {
  const sample = new Uint8Array(await readFile(`public/samples/${name}`));
  const file = upload ? new Uint8Array([...sample, 10]) : sample; // one more byte, so it is no longer our file
  const workspace = randomUUID();
  const { runId } = await receive(sql, async () => {}, workspace, name, file);
  await runPipeline({ sql, read, today: () => "2026-12-29", loadFile: async () => file, givesUpMs, useSavedReadings }, runId, 1);
  const run = (await getRun(sql, runId, workspace))!;
  const [row] = await sql<{ model: string | null; aiCalls: number }[]>`select model, ai_calls from runs where id = ${runId}`;
  return { run, ...row!, workspace, runId, reading: run.stages.find((s) => s.stage === "read")! };
}

test.each(SAMPLES.map(({ file }) => file))("%s is decided when the reader fails, and all 16 rules run", async (file) => {
  const { run, model, aiCalls, reading } = await send(file, fails);
  expect(run.decision).not.toBeNull();
  expect(run.rules).toHaveLength(16);
  expect(reading).toMatchObject({ status: "done", summary: SENTENCE, outputs: { model: "saved reading" } });
  expect({ model, aiCalls }).toEqual({ model: "saved reading", aiCalls: 5 });
});

test("a reader that hangs is given up, and it makes no more calls", async () => {
  let calls = 1;
  const slow: InvoiceReader = async (_, onRetry) => {
    for (;;) {
      await new Promise((done) => setTimeout(done, 80));
      await onRetry!(calls + 1, 5);
      calls++;
    }
  };
  const { run, model, aiCalls } = await send("normal.pdf", slow);
  expect(run).toMatchObject({ decision: "APPROVE" });
  expect({ model, aiCalls }).toEqual({ model: "saved reading", aiCalls: 2 });
  await new Promise((done) => setTimeout(done, 300));
  expect(calls).toBe(2);
  expect((await send("normal.pdf", hangs)).model).toBe("saved reading");
});

test("a reader that works is used, also for a sample", async () => {
  const readings = JSON.parse(await readFile("evaluation/sample-readings.json", "utf8")) as Record<string, ExtractedInvoice>;
  const { model, reading } = await send("normal.pdf", async () => ({ invoice: readings["normal.pdf"]!, model: "live", inputTokens: 1, outputTokens: 1, attempts: 1 }));
  expect(model).toBe("live");
  expect(reading.summary).toContain("8 of 8 key fields match the PDF text");
});

test("an upload never uses a saved reading, whatever its name", async () => {
  const { run, model } = await send("normal.pdf", fails, { upload: true });
  expect(run).toMatchObject({ status: "failed", decision: null, sentence: "AI reader not available. Try again." });
  expect(model).toBeNull();
});

test("an evaluation of the AI never gets a saved reading", async () => {
  expect((await send("normal.pdf", fails, { useSavedReadings: false })).run).toMatchObject({ status: "failed", decision: null });
});

test("a saved reading is left out of the typical time", async () => {
  const { workspace } = await send("normal.pdf", fails);
  expect((await getSummary(sql, { workspaceId: workspace, role: "clerk" })).medianMs).toBeNull();
});

test("when the daily limit is used up, a sample is decided without a call and an upload is refused", async () => {
  let called = false;
  const counts: InvoiceReader = () => { called = true; return fails([]); };
  await sql`update runs set ai_calls = 100000 where id = (select id from runs where workspace_id is not null limit 1)`;
  expect((await send("normal.pdf", counts)).model).toBe("saved reading");
  expect((await send("normal.pdf", counts, { upload: true })).run.sentence).toBe("Daily limit reached. Resets within 24 hours.");
  expect(called).toBe(false);
});
