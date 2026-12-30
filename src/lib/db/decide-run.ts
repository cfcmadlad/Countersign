import type { ExtractedInvoice } from "../reader/types.ts";
import { decide, RULES_VERSION } from "../rules/decide.ts";
import { toFacts } from "../rules/facts.ts";
import { lookAlikeKey } from "../rules/keys.ts";
import type { FxRate } from "../rules/money.ts";
import { amountOnPo, quantitiesOnPo } from "../rules/rules.ts";
import type { AcceptedException, Decision, EarlierInvoice, HiddenText, PurchaseOrder, Role, RuleInput, Settings, Vendor } from "../rules/types.ts";
import type { Db, Queries, Transaction } from "./client.ts";

type RunRow = {
  workspaceId: string | null;
  status: string;
  decision: Decision | null;
  sentence: string | null;
  attempt: number;
  createdAt: Date;
  vendorId: number | null;
  vendorMatchedBy: RuleInput["vendorMatchedBy"];
  poId: number | null;
  poMatchedBy: RuleInput["poMatchedBy"];
  hiddenText: HiddenText[];
  fields: ExtractedInvoice;
};

export type Preview = Pick<RunRow, "workspaceId" | "createdAt" | "hiddenText" | "fields" | "vendorId" | "vendorMatchedBy" | "poId" | "poMatchedBy">;

/** Loads what the rules need without locking anything, so that a stage can show its own checks before the decision. */
export const previewInput = (sql: Db, runId: string, run: Preview, today: string) => loadInput(sql, runId, run, today);

/**
 * Decides one run. The vendor and the PO stay locked from the first read to the approval, so two
 * invoices approved at the same moment cannot both use the same balance.
 */
export async function decideRun(sql: Db, runId: string, today: string): Promise<{ decision: Decision; sentence: string; assignedRole: Role | null }> {
  return sql.begin(async (tx) => {
    const run = await lockRun(tx, runId);
    // A retry after a lost connection must not decide twice.
    if (run.status === "done") return { decision: run.decision!, sentence: run.sentence!, assignedRole: null };

    // Always the vendor first, then the PO, so two runs can never wait for each other.
    await tx`select 1 from vendors where id = ${run.vendorId} for update`;
    await tx`select 1 from purchase_orders where id = ${run.poId} for update`;

    const input = await loadInput(tx, runId, run, today);
    const outcome = decide(input);
    const attempt = run.attempt + 1;
    const amount = amountOnPo(input);

    await tx`insert into rule_results ${tx(
      outcome.results.map((r, position) => ({
        runId, attempt, position, ruleId: r.ruleId, name: r.name, result: r.result, severity: r.severity,
        numbers: tx.json(r.numbers), evidence: r.evidence === null ? null : tx.json(r.evidence as never), sentence: r.sentence,
      })),
    )}`;
    if (outcome.decision === "APPROVE") {
      if (amount === null || run.poId === null) throw new Error("An approval needs an order and an amount.");
      await tx`insert into approvals ${tx({ runId, poId: run.poId, workspaceId: run.workspaceId, amountMinor: amount })}`;
      const quantities = [...quantitiesOnPo(input)].map(([line, thousandths]) => ({
        runId, poId: run.poId, lineNo: line.lineNo, quantity: thousandths / 1000,
      }));
      if (quantities.length) await tx`insert into approval_lines ${tx(quantities)}`;
    }
    const question = outcome.question;
    if (question) {
      await tx`
        insert into reviews ${tx({
          runId, attempt, ruleId: question.ruleId, assignedRole: question.owner, question: question.sentence, numbers: tx.json(question.numbers),
        })}
        on conflict (run_id) where answered_at is null do update
        set attempt = excluded.attempt, rule_id = excluded.rule_id, assigned_role = excluded.assigned_role,
            question = excluded.question, numbers = excluded.numbers`;
    }
    const { version, ...limits } = input.settings;
    await tx`
      update runs set status = ${question ? "waiting" : "done"}, decision = ${outcome.decision}, sentence = ${outcome.sentence},
        assigned_role = ${question?.owner ?? null}, attempt = ${attempt}, rules_version = ${RULES_VERSION},
        settings_version = ${version}, limits = ${tx.json(limits)}, finished_at = now()
      where id = ${runId}`;
    await tx`insert into audit_events ${tx({ runId, actor: "Rules engine", action: outcome.decision, reason: outcome.sentence })}`;
    return { decision: outcome.decision, sentence: outcome.sentence, assignedRole: question?.owner ?? null };
  });
}

/** Locks the run and what was read from it, and loads both. */
async function lockRun(tx: Transaction, runId: string): Promise<RunRow> {
  const [run] = await tx<RunRow[]>`
    select r.workspace_id, r.status, r.decision, r.sentence, r.attempt, r.created_at, r.vendor_id, r.vendor_matched_by,
           r.po_id, r.po_matched_by, r.hidden_text, i.fields
    from runs r join invoices i on i.run_id = r.id where r.id = ${runId} for update of r, i`;
  if (!run) throw new Error(`Run ${runId} has no invoice to decide on.`);
  return run;
}

/** All six inputs in one statement, so they are also from one moment. PostgreSQL sends them as JSON, "rate" as text to keep it exact. */
async function loadInput(tx: Queries, runId: string, run: Preview, today: string): Promise<RuleInput> {
  const invoice = toFacts(run.fields);
  // Sample history is visible to everyone. Other visitors' runs are not.
  const visible = (table: string) =>
    tx`(${tx(table)}.workspace_id is null or ${tx(table)}.workspace_id = ${run.workspaceId}::uuid)`;

  type Loaded = { settings: Settings | null; rates: FxRate[]; vendor: Vendor | null; pos: PurchaseOrder[]; earlier: EarlierInvoice[]; accepted: AcceptedException[] };
  const list = (rows: ReturnType<typeof visible>) => tx`coalesce((select jsonb_agg(to_jsonb(x)) from (${rows}) x), '[]')`;
  const [loaded] = await tx<Loaded[]>`select
    (select to_jsonb(x) from (
      select version, company_name, company_state, tolerance_bps, tolerance_cap_minor, rounding_minor
      from settings order by version desc limit 1) x) as settings,
    ${list(tx`
      select distinct on (base, quote) base, quote, rate::text, rate_date as date
      from fx_rates where rate_date <= ${today} order by base, quote, rate_date desc`)} as rates,
    (select to_jsonb(x) from (
      select id, name, tax_id, country, state, phone, bank_account, bank_code from vendors where id = ${run.vendorId}) x) as vendor,
    ${list(tx`
      with used as (
        select q.po_id, q.line_no, sum(q.quantity) as quantity from approval_lines q join approvals a on a.run_id = q.run_id
        where ${visible("a")} and q.po_id in (select id from purchase_orders where id = ${run.poId} or vendor_id = ${run.vendorId})
        group by q.po_id, q.line_no
      )
      select p.id, p.number, p.vendor_id, p.currency, p.value_minor, p.status, p.recurring, p.start_date, p.end_date, p.gst_rate_bps,
        coalesce((select jsonb_agg(jsonb_build_object(
                    'lineNo', l.line_no, 'description', l.description, 'quantity', l.quantity::text, 'unitPriceMinor', l.unit_price_minor,
                    'approvedQuantity', coalesce(used.quantity, 0)::text, 'gstRateBps', l.gst_rate_bps) order by l.line_no)
                  from po_lines l left join used using (po_id, line_no) where l.po_id = p.id), '[]') as lines,
        coalesce((select sum(a.amount_minor) from approvals a where a.po_id = p.id and ${visible("a")}), 0)::bigint as approved_minor,
        -- Lines without an ordered price, taken from the comparison that was saved with the final decision.
        -- An invoice without any items counts as a whole.
        coalesce((select sum(case when jsonb_typeof(rr.evidence) = 'array' then (
                    select coalesce(sum((c -> 'billed' ->> 'amount')::bigint), 0) from jsonb_array_elements(rr.evidence) c
                    where jsonb_typeof(c -> 'ordered') = 'null' or jsonb_typeof(c -> 'billed' -> 'quantity') = 'null'
                  ) else a.amount_minor end)
                  from approvals a join runs ar on ar.id = a.run_id join invoices ai on ai.run_id = a.run_id
                  join rule_results rr on rr.run_id = a.run_id and rr.attempt = ar.attempt and rr.rule_id = 'items-match'
                  where a.po_id = p.id and ai.currency = p.currency and ${visible("a")}), 0)::bigint as approved_outside_lines_minor
      from purchase_orders p
      where p.id = ${run.poId} or (p.vendor_id = ${run.vendorId} and p.status = 'open')`)} as pos,
    -- Approved invoices always count. A held one counts only for runs that came after it,
    -- otherwise two held copies would block each other for ever.
    ${list(tx`
      select r.id as run_id, r.decision, i.number, i.invoice_date as date, i.period_start, i.period_end, i.currency,
             i.total_minor as total, i.items_key, r.po_id
      from invoices i join runs r on r.id = i.run_id
      where i.vendor_id = ${run.vendorId} and r.id <> ${runId} and ${visible("r")}
        and (r.decision = 'APPROVE' or (r.decision = 'HOLD' and r.created_at < ${run.createdAt}))
        and (i.number_key = ${invoice.number ? lookAlikeKey(invoice.number) : null}
             or i.total_minor between ${invoice.total}::bigint - (select rounding_minor from settings order by version desc limit 1)
                                  and ${invoice.total}::bigint + (select rounding_minor from settings order by version desc limit 1)
             or (r.po_id = ${run.poId} and (
                  i.invoice_date = ${invoice.date}
                  or (i.period_start <= ${invoice.periodEnd} and i.period_end >= ${invoice.periodStart})
                  or date_trunc('month', i.period_start) = date_trunc('month', ${invoice.periodStart}::date))))`)} as earlier,
    ${list(tx`select rule_id, numbers from reviews where run_id = ${runId} and answer = 'accept'`)} as accepted`;
  const { settings, rates, vendor, pos, earlier, accepted } = loaded!;
  if (!settings) throw new Error("The settings table is empty. Run the seed script.");

  return {
    invoice,
    hiddenText: run.hiddenText,
    today,
    settings,
    rates,
    vendor,
    vendorMatchedBy: run.vendorMatchedBy,
    po: pos.find((po) => po.id === run.poId) ?? null,
    poMatchedBy: run.poMatchedBy,
    openPos: pos.filter((po) => po.status === "open" && po.vendorId === run.vendorId),
    earlier,
    accepted,
  };
}
