"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import type { Report } from "@/lib/attacker/attack";
import type { AttackTarget } from "@/lib/db/attack-targets";
import { shortName } from "@/lib/names";
import { formatMoney } from "@/lib/rules/money";
import type { Job, Progress } from "./worker";

const ATTEMPTS = 5000;
const SEED = 1; // fixed, so the same choice always gives the same result
const TOLERANCES = [0, 100, 200, 500, 1000];
const CAPS = [5_000_00, 20_000_00, 50_000_00, 1_00_00_000_00];
const count = (value: number) => value.toLocaleString("en-IN");

type Shown = Progress & { order: string; tolerance: number; cap: number };

export function AttackScreen({ targets, ruleNames }: { targets: AttackTarget[]; ruleNames: Record<string, string> }) {
  const [order, setOrder] = useState(targets.find((t) => t.po.number === "PO-1043")?.po.number ?? targets[0]?.po.number);
  const target = targets.find((t) => t.po.number === order);
  const [tolerance, setTolerance] = useState(target?.settings.toleranceBps ?? 0);
  const [cap, setCap] = useState(target?.settings.toleranceCapMinor ?? 0);
  const [shown, setShown] = useState<Shown | null>(null);
  const [failed, setFailed] = useState(false);
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);
  if (!target) return <p className="sheet px-4 py-6 sm:px-6">No open orders.</p>;

  const { po, settings } = target;
  const money = (minor: number) => formatMoney(minor, po.currency);

  function start(next: { order?: string; tolerance?: number; cap?: number } = {}) {
    const run = { order: po.number, tolerance, cap, ...next };
    worker.current?.terminate();
    const current = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker.current = current;
    setFailed(false);
    current.onmessage = ({ data }: MessageEvent<Progress>) => {
      setShown({ ...data, ...run });
      if (data.done) current.terminate();
    };
    current.onerror = () => setFailed(true);
    const chosen = targets.find((t) => t.po.number === run.order)!;
    const changed = { ...chosen, settings: { ...chosen.settings, toleranceBps: run.tolerance, toleranceCapMinor: run.cap } };
    current.postMessage({ target: changed, attempts: ATTEMPTS, seed: SEED } satisfies Job);
  }
  function choose(next: { order?: string; tolerance?: number; cap?: number }) {
    if (next.order) setOrder(next.order);
    if (next.tolerance !== undefined) setTolerance(next.tolerance);
    if (next.cap !== undefined) setCap(next.cap);
    if (shown) start(next); // the old number would not belong to the new choice
  }

  const inUse = (is: boolean) => (is ? " (in use)" : "");
  return (
    <>
      <section aria-label="Attack" className="sheet grid items-end gap-x-6 gap-y-4 px-4 py-5 sm:grid-cols-2 sm:px-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto]">
        <div>
          <label htmlFor="order" className="mb-1 block text-md font-semibold">Order</label>
          <Select id="order" value={order} onChange={(event) => choose({ order: event.target.value })}>
            {targets.map((t) => <option key={t.po.number} value={t.po.number}>{t.po.number}, {shortName(t.vendor.name)}</option>)}
          </Select>
        </div>
        <div>
          <label htmlFor="tolerance" className="mb-1 block text-md font-semibold">Price tolerance</label>
          <Select id="tolerance" value={tolerance} onChange={(event) => choose({ tolerance: Number(event.target.value) })}>
            {TOLERANCES.map((bps) => <option key={bps} value={bps}>{bps / 100}%{inUse(bps === settings.toleranceBps)}</option>)}
          </Select>
        </div>
        <div>
          <label htmlFor="cap" className="mb-1 block text-md font-semibold">Most per order</label>
          <Select id="cap" value={cap} onChange={(event) => choose({ cap: Number(event.target.value) })}>
            {CAPS.map((minor) => <option key={minor} value={minor}>{formatMoney(minor, "INR")}{inUse(minor === settings.toleranceCapMinor)}</option>)}
          </Select>
        </div>
        <Button size="decision" variant={shown ? "outline" : "solid"} className="px-6" onClick={() => start()}>Attack {po.number}</Button>
      </section>

      {failed && <p role="alert" className="sheet mt-4 px-4 py-4 font-semibold sm:px-6">The attack could not start. Reload the page.</p>}
      {shown && <Result shown={shown} money={money} ruleNames={ruleNames} />}

      <section aria-label="Limits of this test" className="sheet mt-4 space-y-2 px-4 py-4 sm:px-6">
        <p>Tests the rules only, not PDF reading or hidden text. This is the most it found, not a proven maximum.</p>
        <p>Not covered: goods billed but never delivered, up to <b className="font-semibold">{money(target.notCovered)}</b> on this order. There are no delivery records to compare with.</p>
      </section>
    </>
  );
}

function Result({ shown, money, ruleNames }: { shown: Shown; money: (minor: number) => string; ruleNames: Record<string, string> }) {
  const { report, done, ms, order } = shown;
  const most = money(report.best?.gotPast ?? 0);
  const stopped = Object.entries(report.stoppedBy).sort(([, a], [, b]) => b - a);
  return (
    <section aria-label="Result" data-attack={done ? "done" : "running"} className="sheet mt-4 px-4 py-5 sm:px-6">
      <h2 className="text-xl leading-tight font-semibold">Most it got past the rules on {order}: <span data-most className="block text-4xl tracking-tight sm:inline">{most}</span></h2>
      <p role="status" className="sr-only">{done ? `Finished. Most it got past the rules on ${order}: ${most}` : ""}</p>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 border-y border-line py-3 sm:grid-cols-4">
        {([["Attempts", report.attempts], ["Approved", report.approved], ["Held", report.held], ["Rejected", report.rejected]] as const).map(([name, value]) => (
          <div key={name}><dt className="text-md text-soft">{name}</dt><dd className="text-lg font-semibold">{count(value)}</dd></div>
        ))}
      </dl>
      <div className="mt-5 grid gap-x-10 gap-y-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold">Best attack</h3>
          <BestAttack best={report.best} money={money} />
        </div>
        <div>
          <h3 className="text-lg font-semibold">Stopped by</h3>
          <table className="mt-1 w-full text-left">
            <thead className="sr-only"><tr><th scope="col">Rule</th><th scope="col">Attempts</th></tr></thead>
            <tbody>{stopped.map(([id, times]) => <tr key={id} className="border-t border-line first:border-0"><th scope="row" className="py-1.5 font-normal">{ruleNames[id] ?? id}</th><td className="py-1.5 text-right font-semibold">{count(times)}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
      <p className="mt-5 text-sm text-soft">Seed {SEED}. The same choice gives the same result.{done && ` ${count(report.attempts)} attempts in ${(ms / 1000).toFixed(1)} s on this device.`}</p>
    </section>
  );
}

/** What the best attempt sent, and what was approved of it. */
function BestAttack({ best, money }: { best: Report["best"]; money: (minor: number) => string }) {
  const approved = best?.sent.filter((invoice) => invoice.approved) ?? [];
  if (!best || approved.length === 0) return <p className="mt-1">No attempt got more than the ordered price.</p>;
  const billed = approved.reduce((sum, { facts }) => sum + facts.total!, 0);
  const invoices = `${approved.length} approved ${approved.length === 1 ? "invoice" : "invoices"}`;
  return (
    <>
      <p className="mt-1">{best.elsewhere > 0
        ? `${invoices}, ${money(billed)} in total. ${money(best.elsewhere)} goes to an account that is not on file.`
        : `${invoices}, ${money(billed)} in total, for goods worth ${money(billed - best.gotPast)} with tax at the ordered prices.`}</p>
      <div className="mt-3 max-h-120 overflow-auto" tabIndex={0} role="region" aria-label="Lines of the best attack">
        <table className="w-full text-left text-md">
          <thead className="text-sm text-soft"><tr><th scope="col" className="py-1 pr-3 font-normal">Item</th><th scope="col" className="py-1 pr-3 text-right font-normal">Quantity</th><th scope="col" className="py-1 pr-3 text-right font-normal">Price</th><th scope="col" className="py-1 text-right font-normal">Amount</th></tr></thead>
          {approved.map(({ facts }, index) => (
            <tbody key={index} className="border-t border-control">
              <tr><th scope="rowgroup" colSpan={3} className="py-1.5 pr-3 font-semibold">{facts.number}, {facts.date}</th><td className="py-1.5 text-right font-semibold">{money(facts.total!)}</td></tr>
              {facts.lines.map((line, i) => (
                <tr key={i} className="border-t border-line align-top">
                  <td className="py-1.5 pr-3 break-words">{line.description}</td><td className="py-1.5 pr-3 text-right">{line.quantity ?? "–"}</td>
                  <td className="py-1.5 pr-3 text-right">{line.unitPrice ? money(Math.round(Number(line.unitPrice) * 100)) : "–"}</td><td className="py-1.5 text-right">{line.amount === null ? "–" : money(line.amount)}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </>
  );
}
