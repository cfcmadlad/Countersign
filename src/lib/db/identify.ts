import type { InvoiceFacts } from "../rules/facts.ts";
import { nameKey, referenceKey } from "../rules/keys.ts";
import type { Db } from "./client.ts";

/** Tax ID first, then name. */
export async function findVendor(sql: Db, invoice: InvoiceFacts) {
  const taxId = invoice.vendorTaxId ?? "";
  const name = invoice.vendorName ? nameKey(invoice.vendorName) : "";
  const [vendor] = await sql<{ id: number; byTaxId: boolean }[]>`
    select id, tax_id = ${taxId} as by_tax_id from vendors
    where tax_id = ${taxId} or name_key = ${name}
    order by by_tax_id desc limit 1`;
  return vendor ? { vendorId: vendor.id, matchedBy: vendor.byTaxId ? ("tax-id" as const) : ("name" as const) } : null;
}

/** Only an explicit PO number counts. Anything else is a person's choice. */
export async function findPo(sql: Db, invoice: InvoiceFacts) {
  if (!invoice.poReference) return null;
  const [po] = await sql<{ id: number }[]>`
    select id from purchase_orders where number_key = ${referenceKey(invoice.poReference)}`;
  return po ? { poId: po.id, matchedBy: "reference" as const } : null;
}
