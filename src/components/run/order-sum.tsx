import type { OrderUse } from "@/lib/db/get-run";
import { formatMoney } from "@/lib/rules/money";
import { Value } from "./run-state";

type Props = {
  order: OrderUse; runId: string;
  /** What this invoice adds, before tax. */
  amount: number; source: string | null;
  /** Approved invoices are already part of the order. */
  approved: boolean; limit: number | null;
};

/** What was billed on an order, as a sum and as a bar. */
export function OrderSum({ order, runId, amount, source, approved, limit }: Props) {
  const money = (minor: number) => formatMoney(minor, order.currency);
  const others = order.approved.filter((invoice) => invoice.runId !== runId);
  const before = others.reduce((sum, invoice) => sum + invoice.amountMinor, 0);
  const reach = before + amount;
  const over = reach - order.valueMinor;
  const row = "-mx-2.5 flex items-center justify-between gap-3 rounded px-2.5 py-0.75 has-aria-pressed:bg-pick";
  const swatch = (look: string) => <span aria-hidden className={`size-3 shrink-0 rounded-xs border border-control ${look}`} />;
  return (
    <>
      <h2 className="text-lg leading-snug font-semibold">{order.number}, billed before {order.currency === "INR" ? "GST" : "tax"}</h2>
      <dl>
        {others.length > 0 && <div className={row}><dt className="flex items-center gap-2.5 text-soft">{swatch("bg-soft")}{others.length} approved {others.length === 1 ? "invoice" : "invoices"}</dt><dd>{money(before)}</dd></div>}
        <div className={row}><dt className="flex items-center gap-2.5">{swatch(others.length ? "bg-control/50" : "bg-soft")}This invoice</dt><dd><Value text={source} near="Taxable value">{money(amount)}</Value></dd></div>
        <div className="mt-1 flex justify-between gap-3 border-t border-control pt-1.75 pb-0.75">
          {approved ? <><dt className="text-soft">Order value</dt><dd>{money(order.valueMinor)}</dd></> : <><dt>Would reach</dt><dd>{money(reach)}</dd></>}
        </div>
        {approved
          ? <div className="flex justify-between gap-3 py-0.75"><dt className="text-soft">{over > 0 ? "Over the order" : "Left on the order"}</dt><dd>{money(Math.abs(over))}</dd></div>
          : <div className="flex justify-between gap-3 py-0.75"><dt className="text-soft">Order value</dt><dd>{money(order.valueMinor)}</dd></div>}
        {!approved && over > 0 && <div data-over className="flex justify-between gap-3 py-0.75 text-xl leading-snug font-semibold text-hold-text"><dt>Over the order</dt><dd>{money(over)}</dd></div>}
      </dl>
      {!approved && over > 0 ? <EndOfBar value={order.valueMinor} reach={reach} limit={limit} money={money} /> : (
        <div role="img" aria-label={`${money(reach)} of ${money(order.valueMinor)} billed on ${order.number}`} className="flex h-6.5 overflow-hidden rounded-[3px] bg-line max-md:hidden">
          <span className="bg-soft" style={{ width: `${(before / Math.max(reach, order.valueMinor)) * 100}%` }} />
          <span className={others.length ? "border-l-2 border-surface bg-control/50" : "bg-soft"} style={{ width: `${(amount / Math.max(reach, order.valueMinor)) * 100}%` }} />
        </div>
      )}
    </>
  );
}

/** Only the end of the bar, enlarged, because a small excess can't be seen on the whole order. */
function EndOfBar({ value, reach, limit, money }: { value: number; reach: number; limit: number | null; money: (minor: number) => string }) {
  const end = Math.max(reach, limit ?? 0);
  const over = end - value;
  const place = (amount: number) => ((amount - (value - over)) / (2.5 * over)) * 100; // from order − over to order + 1.5 × over
  const [order, reached, most] = [place(value), place(reach), limit === null || limit <= value ? null : place(limit)];
  const text = "absolute text-sm leading-tight whitespace-nowrap";
  return (
    <div role="img" aria-label={`Order ${money(value)}, ${most === null ? "" : `limit ${money(limit!)}, `}${money(reach)} with this invoice`} className="relative h-17.5 max-md:hidden">
      <b className={`${text} top-0 font-semibold text-hold-text`} style={{ right: `${100 - Math.max(reached, 45)}%` }}>{money(reach)} with this</b>
      <span className="absolute inset-x-0 top-6.25 h-4.5 rounded-[3px] bg-line" />
      <span className="absolute left-0 top-6.25 h-4.5 rounded-l-[3px] border border-control bg-control/50" style={{ width: `${order}%` }} />
      <span className="absolute top-6.25 h-4.5 border-[1.5px] border-amber-edge bg-amber" style={{ left: `${order}%`, width: `${reached - order}%` }} />
      <span className="absolute top-4.75 h-7.5 w-0.5 -translate-x-1/2 bg-ink" style={{ left: `${order}%` }} />
      {most !== null && <span className="absolute top-4.75 h-7.5 -translate-x-1/2 border-l-2 border-dashed border-ink" style={{ left: `${most}%` }} />}
      <span className={`${text} top-12.5`} style={{ right: `${100 - order}%` }}>Order {money(value)}</span>
      {most !== null && <span className={`${text} top-12.5`} style={most > 65 ? { right: 0 } : { left: `calc(${most}% - 0.5rem)` }}>Limit {money(limit!)}</span>}
    </div>
  );
}
