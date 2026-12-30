import type { StageId } from "../pipeline/stages.ts";
import { SAVED_READING, type ExtractedInvoice } from "../reader/types.ts";
import type { DuplicateMatch } from "../rules/duplicates.ts";
import type { PoScore } from "../rules/match.ts";
import { toFacts } from "../rules/facts.ts";
import type { Decision, Numbers, PoLine, Role, RuleResult } from "../rules/types.ts";
import type { Db } from "./client.ts";

export type RunStage = {
  stage: StageId; attempt: number; status: "running" | "done" | "failed" | "skipped"; summary: string; startedAt: Date; finishedAt: Date | null;
  inputs: unknown; outputs: unknown;
};
export type OrderChoice = { id: number; number: string; currency: string; score: number; for: string[]; against: string[]; lines: Pick<PoLine, "description" | "quantity" | "unitPriceMinor">[] };
export type VendorChoice = { id: number; name: string; taxId: string };
export type OrderUse = {
  number: string; currency: string; valueMinor: number;
  approved: { runId: string; number: string | null; date: string | null; amountMinor: number }[];
};
export type RunView = {
  id: string; isSample: boolean; fileName: string; status: "running" | "waiting" | "done" | "failed"; decision: Decision | null; sentence: string | null;
  assignedRole: Role | null; createdAt: Date; fields: ExtractedInvoice | null;
  /** The rule that is asked about, or the one that rejected. */
  rule: RunView["rules"][number] | null; currency: string | null;
  poId: number | null; pageCount: number | null; vendorName: string | null; vendorEmail: string | null; vendorPhone: string | null; orderNumber: string | null; companyName: string;
  /** Time the AI took, and the time of everything else. Waiting for a person is in neither. */
  readingMs: number; checksMs: number;
  /** The middle of the last 50 reading times, while a run is going on. Null when there are fewer than three. */
  usualReadingMs: number | null;
  /** The time on the server, to count the seconds from. */
  now: Date;
  /** Cut off half-way: nothing has happened for three minutes. */
  stalled: boolean;
  stages: RunStage[];
  rules: Pick<RuleResult, "ruleId" | "name" | "result" | "sentence" | "numbers" | "evidence">[];
  events: { at: Date; actor: string; action: string; reason: string }[];
  review: { id: number; ruleId: string; question: string; numbers: Numbers; result: string } | null;
  orderChoices: OrderChoice[];
  vendorChoices: VendorChoice[];
  orderUse: OrderUse | null;
  /** The earlier invoice this one looks like. */
  earlier: { runId: string; fields: ExtractedInvoice; decision: Decision } | null;
};

export const isRunId = (id: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);

/** One run with everything its page shows. Visitors see their own runs and the sample history. */
export async function getRun(sql: Db, id: string, workspaceId: string | null): Promise<RunView | null> {
  if (!isRunId(id)) return null;
  const visible = sql`(r.workspace_id is null or r.workspace_id = ${workspaceId}::uuid)`;
  const [runs, stages, rules, events, reviews] = await Promise.all([
    sql<Omit<RunView, "stages" | "rules" | "events" | "review" | "rule" | "currency" | "orderChoices" | "vendorChoices" | "orderUse" | "earlier">[]>`
      select r.id, r.is_sample, r.file_name, r.status, r.decision, r.sentence, r.assigned_role, r.created_at, r.po_id, r.page_count, now(),
             i.fields, v.name as vendor_name, v.email as vendor_email, v.phone as vendor_phone, p.number as order_number, t.reading_ms, t.checks_ms,
             case when r.status = 'running' then (
               select case when count(*) >= 3 then percentile_cont(0.5) within group (order by ms)::int end from (
                 select extract(epoch from finished_at - started_at) * 1000 as ms from run_stages
                 where stage = 'read' and status = 'done' and outputs->>'model' is distinct from ${SAVED_READING} order by finished_at desc limit 50) l) end as usual_reading_ms,
             (select company_name from settings order by version desc limit 1),
             r.status = 'running' and coalesce(t.last_change, r.created_at) < now() - interval '3 minutes' as stalled
      from runs r left join invoices i on i.run_id = r.id left join vendors v on v.id = r.vendor_id left join purchase_orders p on p.id = r.po_id
      cross join lateral (
        select coalesce(sum(extract(epoch from finished_at - started_at) * 1000) filter (where stage = 'read'), 0)::int as reading_ms,
               coalesce(sum(extract(epoch from finished_at - started_at) * 1000) filter (where stage <> 'read'), 0)::int as checks_ms, max(coalesce(finished_at, started_at)) as last_change
        from run_stages where run_id = r.id) t
      where r.id = ${id} and ${visible}`,
    // The latest try of each stage. The checks are left out of the outputs, because rule_results has them.
    sql<RunStage[]>`
      select distinct on (stage) stage, attempt, status, summary, started_at, finished_at, inputs,
             case when jsonb_typeof(outputs) = 'object' then outputs - 'checks' end as outputs
      from run_stages where run_id = ${id} order by stage, attempt desc`,
    sql<RunView["rules"]>`
      select rule_id, name, result, sentence, numbers, evidence from rule_results
      where run_id = ${id} and attempt = (select attempt from runs where id = ${id}) order by position`,
    sql<RunView["events"]>`select at, actor, action, reason from audit_events where run_id = ${id} order by id`,
    sql<NonNullable<RunView["review"]>[]>`
      select v.id::int, v.rule_id, v.question, v.numbers, d.result from reviews v
      join rule_results d on d.run_id = v.run_id and d.attempt = v.attempt and d.rule_id = v.rule_id
      where v.run_id = ${id} and v.answered_at is null`,
  ]);
  const run = runs[0];
  if (!run) return null;
  const review = run.status === "waiting" ? (reviews[0] ?? null) : null;

  // What a person needs to see before answering.
  const scores = review?.ruleId === "po-found" ? ((rules.find((r) => r.ruleId === "po-found")?.evidence ?? []) as PoScore[]) : [];
  const duplicate = rules.find((r) => r.ruleId === "duplicate" && (r.result === "hold" || r.result === "reject"))?.evidence as DuplicateMatch | undefined;
  const [orders, vendorChoices, orderUse, earlier] = await Promise.all([
    scores.length
      ? sql<Pick<OrderChoice, "id" | "currency" | "lines">[]>`
          select p.id, p.currency, jsonb_agg(jsonb_build_object('description', l.description, 'quantity', l.quantity::float8::text, 'unitPriceMinor', l.unit_price_minor) order by l.line_no) as lines
          from purchase_orders p join po_lines l on l.po_id = p.id where p.id in ${sql(scores.map((s) => s.poId))} group by p.id`
      : [],
    review?.ruleId === "vendor" ? sql<VendorChoice[]>`select id, name, tax_id from vendors order by name` : [],
    run.poId
      ? sql<OrderUse[]>`
          select p.number, p.currency, p.value_minor, coalesce((
            select jsonb_agg(jsonb_build_object('runId', r.id, 'number', i.number, 'date', i.invoice_date, 'amountMinor', a.amount_minor) order by i.invoice_date, a.created_at)
            from approvals a join runs r on r.id = a.run_id join invoices i on i.run_id = r.id where a.po_id = p.id and ${visible}), '[]') as approved
          from purchase_orders p where p.id = ${run.poId}`
      : [],
    duplicate
      ? sql<NonNullable<RunView["earlier"]>[]>`
          select r.id as run_id, r.decision, i.fields from runs r join invoices i on i.run_id = r.id where r.id = ${duplicate.earlier.runId} and ${visible}`
      : [],
  ]);
  const orderChoices = scores.flatMap((score) => {
    const order = orders.find((o) => o.id === score.poId);
    return order ? [{ ...order, number: score.poNumber, score: score.score, for: score.for, against: score.against }] : [];
  });
  const rule = rules.find((r) => (review ? r.ruleId === review.ruleId : r.result === "reject")) ?? null;
  return { ...run, rule, currency: run.fields && toFacts(run.fields).currency, stages, rules, events, review, orderChoices, vendorChoices: [...vendorChoices], orderUse: orderUse[0] ?? null, earlier: earlier[0] ?? null };
}

export async function getFilePath(sql: Db, id: string, workspaceId: string | null): Promise<string | null> {
  if (!isRunId(id) || !workspaceId) return null;
  const [run] = await sql<{ filePath: string | null }[]>`select file_path from runs where id = ${id} and workspace_id = ${workspaceId}`;
  return run?.filePath ?? null;
}
