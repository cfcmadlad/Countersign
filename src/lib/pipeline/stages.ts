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
type Finished = { stage: StageId; status: "done" | "failed"; summary: string; outputs: unknown; finishedAt: Date };

/**
 * Runs the stages of one attempt and writes each start, end and result as it happens. The end of a stage is written together
 * with the start of the next one, because both happen at the same moment. "finish" writes the last end.
 */
export function stageRunner(sql: Db, runId: string, attempt: number) {
  let ended: Finished | null = null;
  const update = ({ stage, status, summary, outputs, finishedAt }: Finished) => sql`
    update run_stages set status = ${status}, summary = ${summary}, outputs = ${sql.json(outputs as never)}, finished_at = ${finishedAt}
    where run_id = ${runId} and stage = ${stage} and attempt = ${attempt}`;
  const finish = async () => {
    const last = ended;
    ended = null;
    if (last) await update(last);
  };
  /** Adds a row for a stage, and ends the one before it. */
  const add = async (row: { stage: StageId; status: "running" | "done"; inputs: unknown; summary?: string; outputs?: unknown; finishedAt?: Date }, startedAt = new Date()) => {
    const last = ended;
    ended = null;
    const { stage, status, summary = "", finishedAt = null } = row;
    const values = sql({ runId, stage, attempt, status, summary, inputs: sql.json(row.inputs as never), outputs: sql.json((row.outputs ?? null) as never), startedAt, finishedAt });
    await (last ? sql`with ended as (${update(last)}) insert into run_stages ${values}` : sql`insert into run_stages ${values}`);
  };
  return {
    finish,
    /** For a stage that has nothing left to do: written once, with its result. */
    record: (stage: StageId, inputs: unknown, summary: string, outputs: unknown) => {
      const now = new Date();
      return add({ stage, status: "done", inputs, summary, outputs, finishedAt: now }, now);
    },
    async run<T>(stage: StageId, inputs: unknown, work: () => Promise<StageResult<T>>): Promise<T> {
      await add({ stage, status: "running", inputs });
      try {
        const { summary, outputs = null, value } = await work();
        ended = { stage, status: "done", summary, outputs, finishedAt: new Date() };
        return value;
      } catch (error) {
        await update({ stage, status: "failed", summary: messageFor(error), outputs: null, finishedAt: new Date() });
        throw error;
      }
    },
  };
}

/** One line for a group of checks: the problems if there are any, otherwise what passed. */
export function summarise(results: RuleResult[]): string {
  const problems = results.filter((r) => r.result === "hold" || r.result === "reject");
  if (problems.length) return problems.map((r) => r.sentence).join(" ");
  const notes = results.filter((r) => r.result === "note" || r.result === "accepted").map((r) => r.sentence);
  const skipped = results.filter((r) => r.result === "skipped").length;
  const passed = results.filter((r) => r.result === "pass").length;
  return [`${passed} of ${results.length} checks passed.`, skipped ? `${skipped} not checked.` : "", ...notes].filter(Boolean).join(" ");
}
