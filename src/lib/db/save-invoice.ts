import type { ExtractedInvoice } from "../reader/types.ts";
import { itemsKey, toFacts, type InvoiceFacts } from "../rules/facts.ts";
import { lookAlikeKey } from "../rules/keys.ts";
import type { RuleInput } from "../rules/types.ts";
import type { Db, Queries } from "./client.ts";
import { findPo, findVendor } from "./identify.ts";

// Each function is safe to repeat, and a person's choice of vendor or order is never replaced.

/** Stores what was read. */
export async function saveFields(sql: Queries, runId: string, fields: ExtractedInvoice): Promise<InvoiceFacts> {
  const facts = toFacts(fields);
  const row = {
    fields: sql.json(fields),
    number: facts.number,
    numberKey: facts.number && lookAlikeKey(facts.number),
    invoiceDate: facts.date,
    periodStart: facts.periodStart,
    periodEnd: facts.periodEnd,
    currency: facts.currency,
    totalMinor: facts.total,
    itemsKey: itemsKey(facts.lines),
  };
  await sql`insert into invoices ${sql({ runId, ...row })} on conflict (run_id) do update set ${sql(row)}`;
  return facts;
}

export async function linkVendor(sql: Db, runId: string, facts: InvoiceFacts) {
  const vendor = await findVendor(sql, facts);
  const [linked] = await sql<Pick<RuleInput, "vendorMatchedBy">[] & { vendorId: number | null }[]>`
    with run as (
      update runs set
        vendor_id = case when vendor_matched_by = 'person' then vendor_id else ${vendor?.vendorId ?? null} end,
        vendor_matched_by = case when vendor_matched_by = 'person' then 'person' else ${vendor?.matchedBy ?? null} end
      where id = ${runId} returning id, vendor_id, vendor_matched_by
    )
    update invoices i set vendor_id = run.vendor_id from run where i.run_id = run.id
    returning run.vendor_id, run.vendor_matched_by`;
  return linked!;
}

export async function linkPo(sql: Db, runId: string, facts: InvoiceFacts) {
  const po = await findPo(sql, facts);
  const [linked] = await sql<Pick<RuleInput, "poMatchedBy">[] & { poId: number | null }[]>`
    update runs set
      po_id = case when po_matched_by = 'person' then po_id else ${po?.poId ?? null} end,
      po_matched_by = case when po_matched_by = 'person' then 'person' else ${po?.matchedBy ?? null} end
    where id = ${runId} returning po_id, po_matched_by`;
  return linked!;
}

/** All three at once, for the sample history and tests. */
export async function saveInvoice(sql: Db, runId: string, fields: ExtractedInvoice) {
  const facts = await saveFields(sql, runId, fields);
  await linkVendor(sql, runId, facts);
  await linkPo(sql, runId, facts);
}
