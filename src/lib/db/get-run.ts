import type { StageId } from "../pipeline/stages.ts";
import type { ExtractedInvoice } from "../reader/types.ts";
import type { Decision, Role, RuleResult } from "../rules/types.ts";
import type { Db } from "./client.ts";

export type RunStage = {
  stage: StageId; attempt: number; status: "running" | "done" | "failed" | "skipped"; summary: string; startedAt: Date; finishedAt: Date | null;
};
export type RunView = {
  id: string; isSample: boolean; fileName: string; status: "running" | "waiting" | "done" | "failed"; decision: Decision | null; sentence: string | null;
  assignedRole: Role | null; createdAt: Date; model: string | null; fields: ExtractedInvoice | null; stages: RunStage[];
  rules: Pick<RuleResult, "ruleId" | "name" | "result" | "sentence">[];
};

export const isRunId = (id: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);

/** One run with everything its page shows. Visitors see their own runs and the sample history. */
export async function getRun(sql: Db, id: string, workspaceId: string | null): Promise<RunView | null> {
  if (!isRunId(id)) return null;
  const [runs, stages, rules] = await Promise.all([
    sql<Omit<RunView, "stages" | "rules">[]>`
      select r.id, r.is_sample, r.file_name, r.status, r.decision, r.sentence, r.assigned_role, r.created_at, r.model, i.fields
      from runs r left join invoices i on i.run_id = r.id
      where r.id = ${id} and (r.workspace_id is null or r.workspace_id = ${workspaceId}::uuid)`,
    // The latest try of each stage.
    sql<RunStage[]>`
      select distinct on (stage) stage, attempt, status, summary, started_at, finished_at
      from run_stages where run_id = ${id} order by stage, attempt desc`,
    sql<RunView["rules"]>`
      select rule_id, name, result, sentence from rule_results
      where run_id = ${id} and attempt = (select attempt from runs where id = ${id}) order by position`,
  ]);
  return runs[0] ? { ...runs[0], stages, rules } : null;
}

export async function getFilePath(sql: Db, id: string, workspaceId: string | null): Promise<string | null> {
  if (!isRunId(id) || !workspaceId) return null;
  const [run] = await sql<{ filePath: string | null }[]>`select file_path from runs where id = ${id} and workspace_id = ${workspaceId}`;
  return run?.filePath ?? null;
}
