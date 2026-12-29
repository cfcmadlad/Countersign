import type { Db } from "../db/client.ts";
import { messageFor } from "../errors.ts";
import type { RuleResult } from "../rules/types.ts";

export const STAGES = [
  { id: "receive", name: "Receive" },
  { id: "inspect", name: "Inspect PDF" },
  { id: "read", name: "Read fields" },
  { id: "validate", name: "Check amounts" },
  { id: "vendor", name: "Find vendor" },
  { id: "match", name: "Match order" },
  { id: "risk", name: "Check risk" },
  { id: "decide", name: "Decide" },
  { id: "act", name: "Record result" },
] as const;
export type StageId = (typeof STAGES)[number]["id"];

/** Which stage shows which rule. The decision runs all of them again. */
export const STAGE_RULES: Partial<Record<StageId, string[]>> = {
  validate: ["required-fields", "unclear-fields", "dates", "line-arithmetic", "total-arithmetic"],
  vendor: ["vendor", "gstin"],
  match: ["po-found", "po-open", "items-match", "currency", "gst-charged"],
  risk: ["hidden-text", "bank-details", "duplicate", "po-balance"],
};

type StageResult<T> = { summary: string; outputs?: unknown; value: T };

/** Runs one stage and writes its start, end and result to the database as it happens. */
export async function runStage<T>(
  sql: Db, runId: string, attempt: number, stage: StageId, inputs: unknown, work: () => Promise<StageResult<T>>,
): Promise<T> {
  await sql`
    insert into run_stages ${sql({ runId, stage, attempt, status: "running", inputs: sql.json(inputs as never), startedAt: new Date() })}`;
  const finish = (status: "done" | "failed", summary: string, outputs: unknown = null) => sql`
    update run_stages set status = ${status}, summary = ${summary}, outputs = ${sql.json(outputs as never)}, finished_at = ${new Date()}
    where run_id = ${runId} and stage = ${stage} and attempt = ${attempt}`;
  try {
    const { summary, outputs, value } = await work();
    await finish("done", summary, outputs);
    return value;
  } catch (error) {
    await finish("failed", messageFor(error));
    throw error;
  }
}

/** One line for a group of checks: the problems if there are any, otherwise what passed. */
export function summarise(results: RuleResult[]): string {
  const problems = results.filter((r) => r.result === "hold" || r.result === "reject");
  if (problems.length) return problems.map((r) => r.sentence).join(" ");
  const notes = results.filter((r) => r.result === "note" || r.result === "accepted").map((r) => r.sentence);
  const skipped = results.filter((r) => r.result === "skipped").length;
  const passed = results.filter((r) => r.result === "pass").length;
  return [`${passed} of ${results.length} checks passed.`, skipped ? `${skipped} could not run yet.` : "", ...notes].filter(Boolean).join(" ");
}
