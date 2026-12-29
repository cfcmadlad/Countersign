import { Status } from "@/components/status";
import type { RunView } from "@/lib/db/get-run";
import { STAGE_RULES, STAGES, type StageId } from "@/lib/pipeline/stages";
import type { ExtractedInvoice } from "@/lib/reader/types";
import { reasonFor, resultOf } from "@/lib/rules/reason";
import { Evidence } from "./evidence";
import { SourceButton } from "./source";

const FIELDS: [keyof Omit<ExtractedInvoice, "lineItems">, string][] = [
  ["vendorName", "Vendor"], ["vendorTaxId", "Tax ID"], ["invoiceNumber", "Invoice number"], ["invoiceDate", "Invoice date"],
  ["servicePeriodStart", "Period from"], ["servicePeriodEnd", "Period to"], ["poReference", "Order number"], ["currency", "Currency"],
  ["taxableValue", "Value before tax"], ["cgst", "CGST"], ["sgst", "SGST"], ["igst", "IGST"], ["otherTax", "Other tax"], ["total", "Total"],
  ["bankAccountNumber", "Bank account"], ["bankCode", "Bank code"],
];

/** The nine steps. Each opens to show what went in, what came out, and every check with its numbers. */
export const Stages = ({ run }: { run: RunView }) => (
  <ol className="divide-y divide-slate-200">
    {STAGES.map(({ id, name }, index) => <StageRow key={id} number={index + 1} name={name} id={id} run={run} />)}
  </ol>
);

function StageRow({ number, name, id, run }: { number: number; name: string; id: StageId; run: RunView }) {
  const stage = run.stages.find((s) => s.stage === id);
  const rules = run.rules.filter((rule) => STAGE_RULES[id]?.includes(rule.ruleId));
  const seconds = stage?.finishedAt && (stage.finishedAt.getTime() - stage.startedAt.getTime()) / 1000;
  const fields = id === "read" && stage?.status !== "running" && !run.isSample ? run.fields : null; // the sample history has no page to show them on
  // The sample history went through the rules but was never a file. A copy of an approved file stops at step 1.
  const missing = run.isSample ? (rules.length || id === "decide" ? "done" : "notNeeded") : run.status === "done" ? "notNeeded" : "waiting";
  // A finished step that found something says so.
  const problem = run.status !== "running" && (["reject", "hold"] as const).find((result) => rules.some((rule) => rule.result === result));
  // The full sentence of the decision is under the headline. Here and in the history, the short reason stands for it.
  const reasons = problem && rules.filter((rule) => rule.result === "hold" || rule.result === "reject").map((rule) => reasonFor(rule, run.currency));
  const summary = reasons ? `${reasons.join(". ")}.` : id === "decide" && stage?.status === "done" && run.decision ? `${resultOf(run)}.` : stage?.summary;
  const heading = (
    <>
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium"><span className="mr-2 tabular-nums text-slate-500">{number}</span>{name}</span>
        <span className="flex items-center gap-3">
          {typeof seconds === "number" && <span className="text-sm tabular-nums text-slate-600">{seconds < 0.1 ? "<0.1" : seconds.toFixed(1)} s</span>}
          <Status of={problem || (stage?.status ?? missing)} />
        </span>
      </div>
      {summary && <p className="mt-1 pl-5 text-sm text-slate-700">{summary}</p>}
    </>
  );
  if (!rules.length && !fields && !stage?.finishedAt) return <li className="px-5 py-3.5">{heading}</li>;
  return (
    <li>
      <details className="group">
        <summary className="cursor-pointer list-none px-5 py-3.5 hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700">
          {heading}
          <span className="mt-1 block pl-5 text-sm font-medium text-blue-700"><span className="group-open:hidden">Show</span><span className="hidden group-open:inline">Hide</span> {fields ? "what was read" : rules.length ? `${rules.length} checks` : "details"}</span>
        </summary>
        <div className="space-y-4 border-t border-slate-100 bg-slate-50 px-5 py-4 text-sm">
          {fields && <FieldTable fields={fields} />}
          {rules.length > 0 && (
            <ul className="space-y-4">
              {rules.map((rule) => (
                <li key={rule.ruleId}>
                  <div className="flex items-center justify-between gap-3"><span className="font-medium">{rule.name}</span><Status of={rule.result} /></div>
                  <p className="text-slate-700">{run.sentence?.endsWith(rule.sentence) ? `${reasonFor(rule, run.currency)}.` : rule.sentence}</p>
                  {run.review?.ruleId !== rule.ruleId && <div className="mt-3 empty:hidden"><Evidence ruleId={rule.ruleId} run={run} /></div>}
                </li>
              ))}
            </ul>
          )}
          {stage && <div className="grid gap-4 border-t border-slate-200 pt-3 first:border-0 first:pt-0 sm:grid-cols-2"><Facts title="Went in" of={stage.inputs} /><Facts title="Came out" of={stage.outputs} /></div>}
        </div>
      </details>
    </li>
  );
}

const readable = (key: string) => key.replace(/([A-Z])/g, " $1").toLowerCase();

function Facts({ title, of }: { title: string; of: unknown }) {
  const entries = Object.entries((of ?? {}) as Record<string, unknown>).filter(([, value]) => value !== null && !(Array.isArray(value) && value.length === 0));
  if (!entries.length) return null;
  return (
    <div className="min-w-0">
      <h3 className="font-medium text-slate-600">{title}</h3>
      <dl className="mt-1 space-y-0.5">
        {entries.map(([key, value]) => (
          <div key={key} className="flex gap-2"><dt className="shrink-0 text-slate-600 first-letter:uppercase">{readable(key)}</dt><dd className="min-w-0 break-words tabular-nums">{typeof value === "object" ? JSON.stringify(value) : String(value)}</dd></div>
        ))}
      </dl>
    </div>
  );
}

function FieldTable({ fields }: { fields: ExtractedInvoice }) {
  return (
    <table className="w-full tabular-nums">
      <thead className="text-left text-slate-600"><tr><th scope="col" className="pb-2 font-medium">Field</th><th scope="col" className="pb-2 font-medium">Read as</th><th scope="col" className="pb-2 font-medium">On the page</th></tr></thead>
      <tbody>
        {FIELDS.filter(([key]) => fields[key].value !== null).map(([key, label]) => (
          <tr key={key} className="border-t border-slate-200 align-top">
            <td className="py-1.5 pr-3 text-slate-600">{label}</td>
            <td className="py-1.5 pr-3">{fields[key].value}{fields[key].unclear && <span className="ml-2 font-medium text-amber-900">Unclear</span>}</td>
            <td className="py-1.5">{fields[key].source ? <SourceButton label={label} text={fields[key].source} page={fields[key].page}>{fields[key].source}</SourceButton> : "Typed in by a person"}</td>
          </tr>
        ))}
        {fields.lineItems.map((line, i) => (
          <tr key={i} className="border-t border-slate-200 align-top">
            <td className="py-1.5 pr-3 text-slate-600">Item {i + 1}</td>
            <td className="py-1.5 pr-3">{line.quantity.value ?? "?"} × {line.unitPrice.value ?? "?"} = {line.amount.value ?? "?"}</td>
            <td className="py-1.5">{line.description.source && <SourceButton label={`Item ${i + 1}`} text={line.description.source} page={line.description.page}>{line.description.source}</SourceButton>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
