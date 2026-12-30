import Link from "next/link";
import { listOrders } from "@/lib/db/list-runs";
import { shortName } from "@/lib/names";
import { formatMoney } from "@/lib/rules/money";
import { db } from "@/lib/server/tools";
import { currentWorkspace } from "@/lib/server/workspace";

export const metadata = { title: "Orders | Countersign" };

export default async function OrdersPage() {
  const orders = await listOrders(db(), await currentWorkspace());
  return (
    <main className="page pt-5 pb-10">
      <h1 className="text-3xl leading-tight font-semibold tracking-tight">Orders</h1>
      <p className="mt-1 mb-4 text-soft">Billed amounts are approved invoices, before tax. <Link href="/attack" prefetch={false} className="link inline-block min-h-6">Rule stress test</Link></p>
      <ul className="sheet overflow-hidden">
        {orders.map((order) => {
          const used = order.approved.reduce((sum, invoice) => sum + invoice.amountMinor, 0);
          const money = (minor: number) => formatMoney(minor, order.currency);
          return (
            <li key={order.id} className="border-t border-line first:border-t-0">
              <details>
                <summary className="grid items-center gap-x-6 gap-y-1.5 px-4.5 py-3 -outline-offset-3 hover:bg-ground/50 sm:grid-cols-[6.5rem_minmax(0,1fr)_18rem]">
                  <span className="link font-semibold">{order.number}</span>
                  <span className="min-w-0">{shortName(order.vendor.name)}<span className="block text-sm text-soft">{order.status === "closed" ? "Closed" : "Open"}{order.recurring && ", monthly"}</span></span>
                  <span className="text-md">
                    {money(used)} of {money(order.valueMinor)}
                    <span className="mt-1.5 block h-2.5 overflow-hidden rounded-xs bg-line" aria-hidden><span className="block h-full bg-soft" style={{ width: `${Math.min(100, (used / order.valueMinor) * 100)}%` }} /></span>
                  </span>
                </summary>
                <div className="grid gap-x-8 gap-y-5 border-t border-line px-4.5 pt-3 pb-5 text-md md:grid-cols-3">
                  <div>
                    <h2 className="font-semibold">Ordered</h2>
                    <ul className="mt-1 space-y-1">{order.lines.map((line) => <li key={line.description}>{line.description}: {line.used} of {line.quantity} billed, at {money(line.unitPriceMinor)}</li>)}</ul>
                  </div>
                  <div>
                    <h2 className="font-semibold">Approved invoices</h2>
                    {order.approved.length === 0 ? <p className="mt-1 text-soft">None</p> : (
                      <ul className="mt-1 space-y-1">{order.approved.map((invoice) => <li key={invoice.runId}><Link href={`/runs/${invoice.runId}`} prefetch={false} className="link inline-block min-h-6">{invoice.number}</Link>, {invoice.date}: {money(invoice.amountMinor)}</li>)}</ul>
                    )}
                  </div>
                  <div>
                    <h2 className="font-semibold">Vendor on file</h2>
                    <p className="mt-1">Tax ID {order.vendor.taxId}</p><p>Phone {order.vendor.phone}</p><p>Account •••• {order.vendor.bankEnding}</p>
                  </div>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
