import Link from "next/link";
import { notFound } from "next/navigation";
import { LiveUpdates } from "@/components/live-updates";
import { RetryButton } from "@/components/retry-button";
import { Status } from "@/components/status";
import { getRun, type RunView } from "@/lib/db/get-run";
import { STAGE_RULES, STAGES, type StageId } from "@/lib/pipeline/stages";
import type { ExtractedInvoice } from "@/lib/reader/types";
import { db } from "@/lib/server/tools";
import { currentWorkspace } from "@/lib/server/workspace";

const FIELDS: [keyof Omit<ExtractedInvoice, "lineItems">, string][] = [
  ["vendorName", "Vendor"], ["vendorTaxId", "Tax ID"], ["invoiceNumber", "Invoice number"], ["invoiceDate", "Invoice date"],
  ["servicePeriodStart", "Period from"], ["servicePeriodEnd", "Period to"], ["poReference", "Order number"], ["currency", "Currency"],
  ["taxableValue", "Value before tax"], ["cgst", "CGST"], ["sgst", "SGST"], ["igst", "IGST"], ["otherTax", "Other tax"], ["total", "Total"],
  ["bankAccountNumber", "Bank account"], ["bankCode", "Bank code"],
];

export default async function RunPage({ params }: PageProps<"/runs/[id]">) {
  const run = await getRun(db(), (await params).id, await currentWorkspace());
  if (!run) notFound();
  const stage = (id: StageId) => run.stages.find((s) => s.stage === id);
  const live = run.status === "running" || (stage("decide")?.status === "done" && !stage("act")?.finishedAt);
  const started = stage("receive")?.startedAt;
  const decided = stage("decide")?.finishedAt;
  const received = stage("receive")?.status === "done";
  const canRetry = run.status === "failed" && received && stage("inspect")?.status === "done";

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      {live && <LiveUpdates runId={run.id} />}
      <section aria-live="polite" className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center gap-3">
          <Status of={run.status === "failed" ? "failed" : (run.decision ?? "running")} badge />
          <span className="text-sm text-slate-600">{run.fileName}</span>
          {started && decided && (
            <span className="text-sm tabular-nums text-slate-600">Decided in {((decided.getTime() - started.getTime()) / 1000).toFixed(1)} s</span>
          )}
        </div>
        <h1 className="mt-3 text-xl font-semibold leading-snug sm:text-2xl">{run.sentence ?? "Checking this invoice…"}</h1>
        {run.assignedRole && (
          <p className="mt-2 text-slate-700">Waiting for the {run.assignedRole === "manager" ? "finance manager" : "AP clerk"} to answer.</p>
        )}
        {canRetry && <RetryButton runId={run.id} />}
        {run.status === "failed" && !canRetry && (
          <Link href="/" className="mt-4 inline-block rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800">Upload another file</Link>
        )}
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section aria-label="Invoice document">
          {run.isSample || !received ? (
            <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-slate-600">{run.isSample ? "Sample history, no document" : "The document is not stored yet"}</div>
          ) : (
            <iframe src={`/api/runs/${run.id}/file#toolbar=0&navpanes=0&view=FitH`} title="The uploaded invoice" className="h-[70vh] w-full rounded-xl border border-slate-200 bg-white lg:h-[calc(100vh-8rem)]" />
          )}
        </section>
        <section aria-label="Steps" className="rounded-xl border border-slate-200 bg-white">
          <ol className="divide-y divide-slate-200">
            {STAGES.map(({ id, name }, index) => (
              <StageRow key={id} number={index + 1} name={name} id={id} run={run} />
            ))}
          </ol>
        </section>
      </div>
    </main>
  );
}

function StageRow({ number, name, id, run }: { number: number; name: string; id: StageId; run: RunView }) {
  const stage = run.stages.find((s) => s.stage === id);
  const rules = run.rules.filter((rule) => STAGE_RULES[id]?.includes(rule.ruleId));
  const seconds = stage?.finishedAt && (stage.finishedAt.getTime() - stage.startedAt.getTime()) / 1000;
  const fields = id === "read" && stage?.status !== "running" ? run.fields : null;
  const status = stage ? (stage.status === "skipped" ? "skipped" : stage.status) : run.isSample && rules.length ? "done" : "waiting";
  const heading = (
    <>
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium"><span className="mr-2 tabular-nums text-slate-500">{number}</span>{name}</span>
        <span className="flex items-center gap-3">
          {typeof seconds === "number" && <span className="text-sm tabular-nums text-slate-600">{seconds < 0.1 ? "<0.1" : seconds.toFixed(1)} s</span>}
          <Status of={status} />
        </span>
      </div>
      {stage?.summary && <p className="mt-1 pl-5 text-sm text-slate-700">{stage.summary}</p>}
    </>
  );
  if (!rules.length && !fields) return <li className="px-5 py-3.5">{heading}</li>;
  return (
    <li>
      <details>
        <summary className="cursor-pointer list-none px-5 py-3.5 hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700">
          {heading}
          <span className="mt-1 block pl-5 text-sm font-medium text-blue-700">{fields ? "Show what was read" : `Show ${rules.length} checks`}</span>
        </summary>
        <div className="border-t border-slate-100 bg-slate-50 px-5 py-4 text-sm">
          {fields ? <FieldTable fields={fields} /> : (
            <ul className="space-y-3">
              {rules.map((rule) => (
                <li key={rule.ruleId}>
                  <div className="flex items-center justify-between gap-3"><span className="font-medium">{rule.name}</span><Status of={rule.result} /></div>
                  <p className="text-slate-700">{rule.sentence}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>
    </li>
  );
}

function FieldTable({ fields }: { fields: ExtractedInvoice }) {
  return (
    <table className="w-full tabular-nums">
      <thead className="text-left text-slate-600"><tr><th className="pb-2 font-medium">Field</th><th className="pb-2 font-medium">Read as</th><th className="pb-2 font-medium">On the page</th></tr></thead>
      <tbody>
        {FIELDS.filter(([key]) => fields[key].value !== null).map(([key, label]) => (
          <tr key={key} className="border-t border-slate-200 align-top">
            <td className="py-1.5 pr-3 text-slate-600">{label}</td>
            <td className="py-1.5 pr-3">{fields[key].value}{fields[key].unclear && <span className="ml-2 font-medium text-amber-900">Unclear</span>}</td>
            <td className="py-1.5 text-slate-600">{fields[key].source}</td>
          </tr>
        ))}
        {fields.lineItems.map((line, i) => (
          <tr key={i} className="border-t border-slate-200 align-top">
            <td className="py-1.5 pr-3 text-slate-600">Item {i + 1}</td>
            <td className="py-1.5" colSpan={2}>{line.description.value}: {line.quantity.value ?? "?"} × {line.unitPrice.value ?? "?"} = {line.amount.value ?? "?"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
