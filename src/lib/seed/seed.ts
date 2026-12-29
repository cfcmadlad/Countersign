import type { Db } from "../db/client.ts";
import { decideRun } from "../db/decide-run.ts";
import { saveInvoice } from "../db/save-invoice.ts";
import { nameKey, referenceKey } from "../rules/keys.ts";
import { fxRates, pastInvoices, purchaseOrders, settings, vendors } from "./data.ts";
import { toExtracted } from "./invoice.ts";

/** Fills an empty database. The past runs go through the real rules, so no decision is typed in by hand. */
export async function seed(sql: Db) {
  const [existing] = await sql`select 1 from settings limit 1`;
  if (existing) throw new Error("The database already has data. Nothing was changed.");

  await sql.begin(async (tx) => {
    await tx`insert into settings ${tx(settings)}`;
    await tx`insert into fx_rates ${tx(fxRates)}`;
    const vendorRows = await tx<{ id: number; name: string }[]>`
      insert into vendors ${tx(Object.values(vendors).map((v) => ({ ...v, nameKey: nameKey(v.name) })))} returning id, name`;
    const vendorId = (name: string) => vendorRows.find((row) => row.name === name)!.id;

    const poRows = await tx<{ id: number; number: string }[]>`
      insert into purchase_orders ${tx(
        purchaseOrders.map((po) => ({
          number: po.number,
          numberKey: referenceKey(po.number),
          vendorId: vendorId(vendors[po.vendor].name),
          currency: po.currency,
          valueMinor: po.lines.reduce((sum, [, quantity, price]) => sum + quantity * price * 100, 0),
          status: po.status ?? "open",
          recurring: po.recurring ?? false,
          gstRateBps: vendors[po.vendor].country === "IN" ? 1800 : 0,
          startDate: po.startDate,
          endDate: "2027-03-31",
        })),
      )} returning id, number`;
    await tx`insert into po_lines ${tx(
      purchaseOrders.flatMap((po) =>
        po.lines.map(([description, quantity, price, gstRate], index) => ({
          poId: poRows.find((row) => row.number === po.number)!.id,
          lineNo: index + 1, description, quantity, unitPriceMinor: price * 100, gstRateBps: gstRate === undefined ? null : gstRate * 100,
        })),
      ),
    )}`;
  });

  // One at a time and oldest first, because each decision depends on the ones before it.
  for (const invoice of pastInvoices) {
    const [run] = await sql<{ id: string }[]>`
      insert into runs (file_name, file_hash, created_at)
      values (${`${invoice.number.replace(/[^\w-]/g, "-")}.pdf`}, ${`sample:${invoice.vendor}:${invoice.number}`}, ${`${invoice.date}T10:00:00Z`})
      returning id`;
    await saveInvoice(sql, run!.id, toExtracted(invoice));
    await decideRun(sql, run!.id, invoice.date);
    await sql`update runs set finished_at = created_at where id = ${run!.id}`;
  }
}
