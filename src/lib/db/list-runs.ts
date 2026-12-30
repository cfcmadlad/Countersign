import { SAVED_READING } from "../reader/types.ts";
import { resultOf } from "../rules/reason.ts";
import type { Decision, Role, RuleResult } from "../rules/types.ts";
import type { Db } from "./client.ts";

export const PAGE_SIZE = 10;
export const FILTERS = { all: "All", HOLD: "On hold", APPROVE: "Approved", REJECT: "Rejected" } as const;
export type Filter = keyof typeof FILTERS;

export type RunRow = {
  id: string; isSample: boolean; fileName: string; number: string | null; vendor: string | null; orderNumber: string | null;
  currency: string | null; totalMinor: number | null; status: "running" | "waiting" | "done" | "failed"; decision: Decision | null;
  assignedRole: Role | null; createdAt: Date;
  /** What happened, in a few words. */
  result: string;
};
export type Summary = {
  all: number; approved: number; held: number; rejected: number; waitingForMe: number; waitingForOther: number; medianMs: number | null;
  amounts: { currency: string; approvedMinor: number; heldMinor: number; rejectedMinor: number; mineMinor: number }[];
};

type Viewer = { workspaceId: string | null; role: Role };

/** The numbers at the top of the dashboard, all counted in the database. */
export async function getSummary(sql: Db, { workspaceId, role }: Viewer): Promise<Summary> {
  const [[counts], amounts, [time]] = await Promise.all([
    sql<Pick<Summary, "all" | "approved" | "held" | "rejected" | "waitingForMe" | "waitingForOther">[]>`
      select count(*)::int as all, count(*) filter (where status = 'done' and decision = 'APPROVE')::int as approved,
             count(*) filter (where status = 'waiting')::int as held,
             count(*) filter (where status = 'done' and decision = 'REJECT')::int as rejected,
             count(*) filter (where status = 'waiting' and assigned_role = ${role} and workspace_id is not null)::int as waiting_for_me,
             count(*) filter (where status = 'waiting' and assigned_role <> ${role} and workspace_id is not null)::int as waiting_for_other
      from runs where workspace_id is null or workspace_id = ${workspaceId}::uuid`,
    sql<Summary["amounts"]>`
      select i.currency, coalesce(sum(i.total_minor) filter (where r.decision = 'APPROVE'), 0)::bigint as approved_minor,
             coalesce(sum(i.total_minor) filter (where r.status = 'waiting'), 0)::bigint as held_minor,
             coalesce(sum(i.total_minor) filter (where r.status = 'done' and r.decision = 'REJECT'), 0)::bigint as rejected_minor,
             coalesce(sum(i.total_minor) filter (where r.status = 'waiting' and r.assigned_role = ${role} and r.workspace_id is not null), 0)::bigint as mine_minor
      from runs r join invoices i on i.run_id = r.id
      where (r.workspace_id is null or r.workspace_id = ${workspaceId}::uuid) and i.currency is not null and r.status in ('done', 'waiting')
      group by i.currency order by i.currency`,
    // Only this visitor's runs that the AI read. Not the sample history, and not a saved reading.
    sql<Pick<Summary, "medianMs">[]>`
      select percentile_cont(0.5) within group (order by ms)::int as median_ms from (
        select sum(extract(epoch from s.finished_at - s.started_at) * 1000) as ms
        from runs r join run_stages s on s.run_id = r.id
        where r.workspace_id = ${workspaceId}::uuid and r.decision is not null and r.ai_calls > 0 and r.model is distinct from ${SAVED_READING} group by r.id) t`,
  ]);
  return { ...counts!, ...time!, amounts };
}

/**
 * One page of the history, newest first. "mine" is what waits for this role: only that, or everything else. The sample
 * history waits for nobody.
 */
export async function listRuns(sql: Db, { workspaceId, role }: Viewer, { search = "", filter = "all", page = 1, size = PAGE_SIZE, mine }: { search?: string; filter?: Filter; page?: number; size?: number; mine?: "only" | "left out" }) {
  const text = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  const only = {
    all: sql`true`,
    APPROVE: sql`r.status = 'done' and r.decision = 'APPROVE'`,
    HOLD: sql`r.status = 'waiting'`,
    REJECT: sql`r.status = 'done' and r.decision = 'REJECT'`,
  }[filter];
  const forMe = sql`(r.status = 'waiting' and r.assigned_role = ${role} and r.workspace_id is not null)`;
  const rows = await sql<(Omit<RunRow, "result"> & { matches: number; sentence: string | null; rule: RuleResult | null })[]>`
    select r.id, r.is_sample, r.file_name, i.number, v.name as vendor, p.number as order_number, i.currency, i.total_minor,
           r.status, r.decision, r.assigned_role, r.created_at, r.sentence, case when d.rule_id is not null then
             jsonb_build_object('ruleId', d.rule_id, 'name', d.name, 'result', d.result, 'sentence', d.sentence, 'numbers', d.numbers) end as rule, count(*) over ()::int as matches
    from runs r left join invoices i on i.run_id = r.id left join vendors v on v.id = r.vendor_id left join purchase_orders p on p.id = r.po_id
      -- The rule that is asked about, or the one that rejected. Only the duplicate rule rejects, so there is one at most.
      left join reviews w on w.run_id = r.id and w.answered_at is null and r.status = 'waiting'
      left join rule_results d on d.run_id = r.id and d.attempt = r.attempt and (d.rule_id = w.rule_id or (r.decision = 'REJECT' and d.result = 'reject'))
    where (r.workspace_id is null or r.workspace_id = ${workspaceId}::uuid) and ${only} ${mine === "only" ? sql`and ${forMe}` : mine ? sql`and not coalesce(${forMe}, false)` : sql``}
      ${search ? sql`and (i.number ilike ${text} or v.name ilike ${text} or p.number ilike ${text} or r.file_name ilike ${text})` : sql``}
    order by r.created_at desc, r.id limit ${size} offset ${(page - 1) * size}`;
  return { rows: rows.map((row): RunRow => ({ ...row, result: resultOf(row) })), pages: Math.max(1, Math.ceil((rows[0]?.matches ?? 0) / size)), matches: rows[0]?.matches ?? 0 };
}

export type OrderRow = {
  id: number; number: string; currency: string; valueMinor: number; status: "open" | "closed"; recurring: boolean;
  vendor: { name: string; taxId: string; phone: string; bankEnding: string };
  lines: { description: string; quantity: number; unitPriceMinor: number; used: number }[];
  approved: { runId: string; number: string | null; date: string | null; amountMinor: number }[];
};

/** Every order with what approved invoices used up. The list is short, so it has no pages. */
export async function listOrders(sql: Db, workspaceId: string | null): Promise<OrderRow[]> {
  return sql<OrderRow[]>`
    with mine as (select a.* from approvals a where a.workspace_id is null or a.workspace_id = ${workspaceId}::uuid),
    invoices_on as (
      select m.po_id, jsonb_agg(jsonb_build_object('runId', m.run_id, 'number', i.number, 'date', i.invoice_date, 'amountMinor', m.amount_minor) order by i.invoice_date, m.created_at) as approved
      from mine m join invoices i on i.run_id = m.run_id group by m.po_id),
    units as (select q.po_id, q.line_no, sum(q.quantity) as used from approval_lines q join mine m on m.run_id = q.run_id group by q.po_id, q.line_no),
    items as (
      select l.po_id, jsonb_agg(jsonb_build_object('description', l.description, 'quantity', l.quantity, 'unitPriceMinor', l.unit_price_minor, 'used', coalesce(u.used, 0)) order by l.line_no) as lines
      from po_lines l left join units u using (po_id, line_no) group by l.po_id)
    select p.id, p.number, p.currency, p.value_minor, p.status, p.recurring, items.lines, coalesce(invoices_on.approved, '[]') as approved,
           jsonb_build_object('name', v.name, 'taxId', v.tax_id, 'phone', v.phone, 'bankEnding', right(v.bank_account, 4)) as vendor
    from purchase_orders p join vendors v on v.id = p.vendor_id join items on items.po_id = p.id left join invoices_on on invoices_on.po_id = p.id
    order by p.number`;
}
