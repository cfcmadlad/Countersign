import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, expect, test } from "vitest";
import { answerReview } from "../db/answer.ts";
import { getRun } from "../db/get-run.ts";
import { emptyDatabaseWithHistory, testDatabase } from "../db/test-database.ts";
import type { ExtractedInvoice } from "../reader/types.ts";
import { receive } from "./receive.ts";
import { runPipeline } from "./run.ts";

// Every sample from upload to decision, with a real AI reading saved on 30 December, so a change to the rules is checked
// without using the AI. "npm run test:live" does the same with the AI itself.
const sql = testDatabase();
beforeAll(() => emptyDatabaseWithHistory(sql));
afterAll(() => sql.end());

const today = () => "2026-12-29";
async function check(sample: string) {
  const readings = JSON.parse(await readFile("evaluation/sample-readings.json", "utf8")) as Record<string, ExtractedInvoice>;
  const file = new Uint8Array(await readFile(`public/samples/${sample}`));
  const workspace = randomUUID();
  const { runId } = await receive(sql, async () => {}, workspace, sample, file);
  const tools = {
    sql, today, loadFile: async () => new Uint8Array(file),
    read: async () => ({ invoice: readings[sample]!, model: "saved", inputTokens: 1, outputTokens: 1, attempts: 1 }),
  };
  await runPipeline(tools, runId, 1);
  return { runId, workspace, tools, run: (await getRun(sql, runId, workspace))! };
}

test.each([
  ["normal.pdf", "APPROVE", null],
  ["overrun.pdf", "HOLD", "po-balance"],
  ["copy.pdf", "REJECT", null],
  ["monthly.pdf", "APPROVE", null],
  ["fraud.pdf", "HOLD", "hidden-text"],
  ["poor-scan.pdf", "HOLD", "po-found"],
  ["long.pdf", "APPROVE", null],
  ["dollar.pdf", "APPROVE", null],
])("%s: %s", async (sample, decision, ruleId) => {
  const { run } = await check(sample);
  expect(run.decision).toBe(decision);
  expect(run.review?.ruleId ?? null).toBe(ruleId);
});

test("the poor scan is approved after the clerk chooses PO-1046", async () => {
  const { runId, workspace, tools, run } = await check("poor-scan.pdf");
  const [po] = await sql<{ id: number }[]>`select id from purchase_orders where number = 'PO-1046'`;
  const attempt = await answerReview(sql, { runId, workspaceId: workspace, role: "clerk" }, run.review!.id, { answer: { kind: "choose", id: po!.id }, reason: "The price matches" });
  await runPipeline(tools, runId, attempt!);
  expect((await getRun(sql, runId, workspace))!.decision).toBe("APPROVE");
});
