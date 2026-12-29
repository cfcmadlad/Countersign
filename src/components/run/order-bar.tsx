import Link from "next/link";
import type { OrderUse } from "@/lib/db/get-run";
import { formatMoney } from "@/lib/rules/money";

const SHADES = ["bg-blue-800", "bg-blue-600", "bg-blue-400"];

/** How much of an order each approved invoice used, and what this one would add. */
export function OrderBar({ order, runId, pending, limit }: { order: OrderUse; runId: string; pending: number | null; limit: number | null }) {
  const parts = order.approved.map((invoice, index) => ({
    key: invoice.runId, name: `${invoice.number ?? "Invoice"}${invoice.runId === runId ? " (this one)" : ""}`, date: invoice.date, amount: invoice.amountMinor,
    link: invoice.runId === runId ? null : `/runs/${invoice.runId}`, tone: SHADES[index % SHADES.length]!,
  }));
  if (pending) parts.push({ key: "pending", name: "This invoice, not approved", date: null, amount: pending, link: null, tone: "bg-amber-500" });
  const used = parts.reduce((sum, part) => sum + part.amount, 0);
  const whole = Math.max(used, limit ?? 0, order.valueMinor);
  const percent = (amount: number) => `${(amount / whole) * 100}%`;
  const money = (minor: number) => formatMoney(minor, order.currency);
  return (
    <figure className="text-sm tabular-nums">
      <figcaption className="font-medium">{order.number}: {money(used)} of {money(order.valueMinor)}{limit !== null && `, limit ${money(limit)}`}</figcaption>
      <div className="relative mt-2 flex h-7 gap-0.5 overflow-hidden rounded-md bg-slate-200" aria-hidden>
        {parts.map((part) => <span key={part.key} className={part.tone} style={{ width: percent(part.amount) }} />)}
        <span className="absolute inset-y-0 w-0.5 bg-slate-900" style={{ left: `calc(${percent(order.valueMinor)} - 2px)` }} />
      </div>
      <ul className="mt-3 space-y-1.5">
        {parts.map((part) => (
          <li key={part.key} className="flex items-center gap-2">
            <span className={`size-3 shrink-0 rounded-sm ${part.tone}`} aria-hidden />
            {part.link ? <Link href={part.link} prefetch={false} className="text-blue-700 underline underline-offset-4">{part.name}</Link> : <span>{part.name}</span>}
            {part.date && <span className="text-slate-600">{part.date}</span>}
            <span className="ml-auto">{money(part.amount)}</span>
          </li>
        ))}
        <li className="flex items-center gap-2 text-slate-600"><span className="mx-[5px] h-3 w-0.5 bg-slate-900" aria-hidden />Value of the order<span className="ml-auto">{money(order.valueMinor)}</span></li>
      </ul>
    </figure>
  );
}
