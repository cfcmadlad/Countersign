import type { ExtractedInvoice } from "../reader/types.ts";
import { itemsKey, toFacts } from "../rules/facts.ts";
import { lookAlikeKey } from "../rules/keys.ts";
import type { Db } from "./client.ts";
import { findPo, findVendor } from "./identify.ts";

/** Stores what was read, then links the run to its vendor and PO. Safe to repeat. */
export async function saveInvoice(sql: Db, runId: string, fields: ExtractedInvoice) {
  const facts = toFacts(fields);
  const [vendor, po] = await Promise.all([findVendor(sql, facts), findPo(sql, facts)]);
  const row = {
    fields: sql.json(fields),
    vendorId: vendor?.vendorId ?? null,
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
    await tx`insert into invoices ${tx({ runId, ...row })} on conflict (run_id) do update set ${tx(row)}`;
    await tx`
      update runs set vendor_id = ${vendor?.vendorId ?? null}, vendor_matched_by = ${vendor?.matchedBy ?? null},
        po_id = ${po?.poId ?? null}, po_matched_by = ${po?.matchedBy ?? null}
      where id = ${runId}`;
  });
}
