import { notCovered, type Target } from "../attacker/attack.ts";
import { toInvoice } from "../reader/answer.ts";
import type { EarlierInvoice } from "../rules/types.ts";
import type { Db } from "./client.ts";
import { previewInput } from "./decide-run.ts";

/** An order as the attacker sees it, and the value on it that nobody could check without delivery records. */
export type AttackTarget = Target & { notCovered: number };

const NO_RUN = "00000000-0000-0000-0000-000000000000";

/**
 * Every open order with something left on it, with this visitor's approvals. It uses the same query as the decision. The rules
 * run in the browser, so the bank details are replaced: they only have to differ from the attacker's.
 */
export async function attackTargets(sql: Db, workspaceId: string | null, today: string): Promise<AttackTarget[]> {
  const [vendors, earlier] = await Promise.all([
    sql<{ vendorId: number }[]>`select distinct vendor_id from purchase_orders where status = 'open'`,
    sql<(EarlierInvoice & { vendorId: number })[]>`
      select i.vendor_id, r.id as run_id, r.decision, i.number, i.invoice_date as date, i.period_start, i.period_end, i.currency, i.total_minor as total, i.items_key, r.po_id
      from invoices i join runs r on r.id = i.run_id
      where r.decision in ('APPROVE', 'HOLD') and (r.workspace_id is null or r.workspace_id = ${workspaceId}::uuid)`,
  ]);
  const nothing = { workspaceId, createdAt: new Date(), hiddenText: [], fields: toInvoice({ lineItems: [] }), vendorMatchedBy: null, poId: null, poMatchedBy: null };
  const inputs = await Promise.all(vendors.map(({ vendorId }) => previewInput(sql, NO_RUN, { ...nothing, vendorId }, today)));
  return inputs
    .flatMap(({ vendor, openPos, settings, rates }) => openPos.map((po) => ({
      po, settings, rates, today, notCovered: notCovered(po),
      vendor: { ...vendor!, bankAccount: "000000000000", bankCode: "FILE0000000" },
      earlier: earlier.filter((invoice) => invoice.vendorId === vendor!.id),
    })))
    .filter((target) => target.notCovered > 0)
    .sort((a, b) => a.po.number.localeCompare(b.po.number));
}
