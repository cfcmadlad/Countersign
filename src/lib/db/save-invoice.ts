import type { ExtractedInvoice } from "../reader/types.ts";
import { itemsKey, toFacts } from "../rules/facts.ts";
import { lookAlikeKey } from "../rules/keys.ts";
import type { Db } from "./client.ts";
import { findPo, findVendor } from "./identify.ts";

/** Stores what was read, then links the run to its vendor and PO. Safe to repeat: a person's choice is never replaced. */
export async function saveInvoice(sql: Db, runId: string, fields: ExtractedInvoice) {
  const facts = toFacts(fields);
  const [vendor, po] = await Promise.all([findVendor(sql, facts), findPo(sql, facts)]);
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
  await sql.begin(async (tx) => {
    const [run] = await tx<{ vendorId: number | null }[]>`
      update runs set
        vendor_id = case when vendor_matched_by = 'person' then vendor_id else ${vendor?.vendorId ?? null} end,
        vendor_matched_by = case when vendor_matched_by = 'person' then 'person' else ${vendor?.matchedBy ?? null} end,
        po_id = case when po_matched_by = 'person' then po_id else ${po?.poId ?? null} end,
        po_matched_by = case when po_matched_by = 'person' then 'person' else ${po?.matchedBy ?? null} end
      where id = ${runId} returning vendor_id`;
    const saved = { ...row, vendorId: run!.vendorId };
    await tx`insert into invoices ${tx({ runId, ...saved })} on conflict (run_id) do update set ${tx(saved)}`;
  });
}
