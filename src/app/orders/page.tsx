import Link from "next/link";
import { listOrders } from "@/lib/db/list-runs";
import { formatMoney } from "@/lib/rules/money";
import { db } from "@/lib/server/tools";
import { currentWorkspace } from "@/lib/server/workspace";

export const metadata = { title: "Orders | Countersign" };

export default async function OrdersPage() {
  const orders = await listOrders(db(), await currentWorkspace());
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">Purchase orders</h1>
      <p className="mt-1 text-slate-600">Only approved invoices use up an order. Values are before tax.</p>
      <ul className="mt-6 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white tabular-nums">
        {orders.map((order) => {
          const used = order.approved.reduce((sum, invoice) => sum + invoice.amountMinor, 0);
          const money = (minor: number) => formatMoney(minor, order.currency);
          return (
            <li key={order.id}>
              <details>
                <summary className="grid cursor-pointer list-none items-center gap-x-6 gap-y-2 px-5 py-4 hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700 sm:grid-cols-[7rem_1fr_16rem]">
                  <span className="font-medium text-blue-700">{order.number}</span>
                  <span className="min-w-0">{order.vendor.name}<span className="block text-sm text-slate-600">{order.status === "closed" ? "Closed" : "Open"}{order.recurring && ", monthly bill"}</span></span>
                  <span className="text-sm">
                    {money(used)} of {money(order.valueMinor)}
                    <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-slate-200" aria-hidden><span className="block h-full bg-blue-700" style={{ width: `${Math.min(100, (used / order.valueMinor) * 100)}%` }} /></span>
                  </span>
                </summary>
                <div className="grid gap-6 border-t border-slate-100 bg-slate-50 px-5 py-4 text-sm md:grid-cols-3">
                  <div>
                    <h2 className="font-medium">Ordered</h2>
                    <ul className="mt-1 space-y-1">{order.lines.map((line) => <li key={line.description}>{line.description}: {line.used} of {line.quantity} billed, at {money(line.unitPriceMinor)}</li>)}</ul>
                  </div>
                  <div>
                    <h2 className="font-medium">Approved invoices</h2>
                    {order.approved.length === 0 ? <p className="mt-1 text-slate-600">None yet</p> : (
                      <ul className="mt-1 space-y-1">{order.approved.map((invoice) => <li key={invoice.runId}><Link href={`/runs/${invoice.runId}`} prefetch={false} className="text-blue-700 underline underline-offset-4">{invoice.number}</Link>, {invoice.date}: {money(invoice.amountMinor)}</li>)}</ul>
                    )}
                  </div>
                  <div>
                    <h2 className="font-medium">Vendor on file</h2>
                    <p className="mt-1">Tax ID {order.vendor.taxId}</p><p>Phone {order.vendor.phone}</p><p>Account ••••{order.vendor.bankEnding}</p>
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
