import { StateIcon, type State } from "@/components/icons";
import type { RunView } from "@/lib/db/get-run";
import { nearOf } from "@/lib/marks";
import { STAGE_RULES, STAGES, type StageId } from "@/lib/pipeline/stages";
import { SAVED_READING_SENTENCE, type ExtractedInvoice } from "@/lib/reader/types";
import { reasonFor, resultOf } from "@/lib/rules/reason";
import { seconds, usedSavedReading } from "@/lib/stage-view";
import { Heading } from "./evidence";
import { AllChecks, ScanNote, StageSection, Value } from "./run-state";

type Field = Exclude<keyof ExtractedInvoice, "lineItems">;
const KEY: [Field, string, width: string][] = [
  ["invoiceNumber", "Invoice number", "48%"], ["invoiceDate", "Invoice date", "36%"], ["poReference", "Order number", "30%"], ["taxableValue", "Value before tax", "40%"],
  ["total", "Total", "42%"], ["currency", "Currency", "18%"], ["vendorTaxId", "Tax ID", "56%"], ["bankAccountNumber", "Bank account", "34%"],
];
const OTHER: [Field, string][] = [
  ["vendorName", "Vendor"], ["servicePeriodStart", "Period from"], ["servicePeriodEnd", "Period to"], ["cgst", "CGST"], ["sgst", "SGST"], ["igst", "IGST"], ["otherTax", "Other tax"], ["bankCode", "Bank code"],
];
const row = "grid grid-cols-[9.4rem_1fr] gap-3 border-t border-line py-2 has-aria-pressed:bg-pick sm:grid-cols-[10.6rem_1fr]";

/** Every value that was read. While the invoice is being read, the names with empty places. */
export function FieldsTab({ run }: { run: RunView }) {
  const { fields } = run;
  const show = (key: Field, label: string, width?: string) => {
    const field = fields?.[key];
    if (!width && !field?.value) return null;
    const value = key === "bankAccountNumber" && field?.value ? `•••• ${field.value.slice(-4)}` : field?.value;
    return (
      <div key={key} className={row}>
        <dt className="text-soft">{label}</dt>
        <dd className="min-w-0 break-words">
          {!fields ? <span aria-hidden className="mt-1.5 block h-3 rounded-[3px] bg-line" style={{ width }} />
            : value ? <><Value text={field!.source} near={nearOf(key)}>{value}</Value>{!field!.source && <span className="text-soft"> Entered by hand</span>}{field!.unclear && <b className="font-semibold text-hold-text"> Not clearly readable</b>}</>
            : <span className="text-soft">Not on the invoice</span>}
        </dd>
      </div>
    );
  };
  return (
    <>
      <Heading>8 key fields</Heading>
      {usedSavedReading(run) && <p>{SAVED_READING_SENTENCE}</p>}
      {fields && !run.isSample && <ScanNote />}
      <dl aria-busy={!fields && run.status === "running"}>{KEY.map(([key, label, width]) => show(key, label, width))}</dl>
      {fields && (
        <>
          <Heading>Other fields</Heading>
          <dl>{OTHER.map(([key, label]) => show(key, label))}</dl>
          <Heading>{fields.lineItems.length} {fields.lineItems.length === 1 ? "line" : "lines"}</Heading>
          <table className="w-full text-left text-md">
            <thead className="text-sm text-soft"><tr><th scope="col" className="pb-1 font-normal">Item</th><th scope="col" className="pb-1 text-right font-normal">Quantity</th><th scope="col" className="pb-1 text-right font-normal">Price</th><th scope="col" className="pb-1 text-right font-normal">Amount</th></tr></thead>
            <tbody>
              {fields.lineItems.map((line, index) => {
                const cell = (key: "quantity" | "unitPrice" | "amount") => <td className="py-1.75 pl-3 text-right"><Value text={line[key].source} near={line.description.source} className="text-right!">{line[key].value ?? "–"}</Value></td>;
                return <tr key={index} className="border-t border-line align-top has-aria-pressed:bg-pick"><td className="py-1.75 break-words"><Value text={line.description.source}>{line.description.value ?? "–"}</Value></td>{cell("quantity")}{cell("unitPrice")}{cell("amount")}</tr>;
              })}
            </tbody>
          </table>
        </>
      )}
      {!run.isSample && fields && <p><a href={`/api/runs/${run.id}/file`} target="_blank" className="link inline-flex min-h-6">Open PDF</a></p>}
    </>
  );
}

const RESULT: Record<string, [State, string]> = { pass: ["done", "Passed"], note: ["done", "Passed with a note"], accepted: ["done", "Accepted"], hold: ["hold", "On hold"], reject: ["rejected", "Rejected"], skipped: ["todo", "Not checked"] };

/** Every rule with its result. One stage at a time when a stage was clicked. */
export function ChecksTab({ run }: { run: RunView }) {
  return (
    <>
      {STAGES.map(({ id, name }) => {
        const rules = run.rules.filter((rule) => STAGE_RULES[id]?.includes(rule.ruleId));
        const stage = run.stages.find((s) => s.stage === id);
        const time = stage?.finishedAt && seconds(stage.finishedAt.getTime() - stage.startedAt.getTime());
        return (
          <StageSection key={id} id={id} always={rules.length > 0}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3"><Heading>{name}</Heading>{time && <span className="text-sm text-soft">{time}</span>}</div>
            {rules.length === 0 && <p className="mb-3">{!stage ? (run.status === "running" ? "Not started." : "Not needed.") : id === "decide" && run.status !== "running" && run.decision ? `${resultOf(run)}.` : stage.summary || "Running."}</p>}
            <ul>
              {rules.map((rule) => {
                const [state, word] = RESULT[rule.result]!;
                return (
                  <li key={rule.ruleId} className="border-t border-line py-2">
                    <p className="flex items-center gap-2.5"><StateIcon of={state} className="size-5.5" /><b className="font-semibold">{rule.name}</b><span className={`ml-auto text-sm ${state === "hold" ? "font-semibold text-hold-text" : "text-soft"}`}>{word}</span></p>
                    <p className="pl-8 text-md break-words text-soft">{rule.result === "hold" || rule.result === "reject" ? `${reasonFor(rule, run.currency)}. ` : ""}{rule.sentence}</p>
                  </li>
                );
              })}
            </ul>
            {stage && !rules.length && <InOut inputs={stage.inputs} outputs={stage.outputs} id={id} />}
          </StageSection>
        );
      })}
      {run.rules.length === 0 && run.status === "running" && <StageSection id="validate" always><p className="text-soft">No checks yet.</p></StageSection>}
      {run.rules.length === 0 && run.status !== "running" && <StageSection id="validate" always><p className="text-soft">No checks were needed.</p></StageSection>}
      <AllChecks />
    </>
  );
}

const readable = (key: string) => key.replace(/([A-Z])/g, " $1").toLowerCase();
const asText = (value: unknown): string => (Array.isArray(value) ? value.map(asText).join("; ") : typeof value === "object" && value ? Object.values(value).map(asText).join(", ") : typeof value === "boolean" ? (value ? "Yes" : "No") : String(value));

function InOut({ inputs, outputs, id }: { inputs: unknown; outputs: unknown; id: StageId }) {
  const list = (title: string, of: unknown) => {
    const entries = Object.entries((of ?? {}) as Record<string, unknown>).filter(([key, value]) => value !== null && !(Array.isArray(value) && value.length === 0) && !(id === "decide" && key === "sentence"));
    return entries.length > 0 && (
      <div>
        <h3 className="font-semibold">{title}</h3>
        <dl className="text-md">{entries.map(([key, value]) => <div key={key} className="grid grid-cols-[10rem_1fr] gap-3 border-t border-line py-1.5"><dt className="text-soft first-letter:uppercase">{readable(key)}</dt><dd className="min-w-0 break-words">{asText(value)}</dd></div>)}</dl>
      </div>
    );
  };
  return <div className="space-y-3.5">{list("Input", inputs)}{list("Output", outputs)}</div>;
}

export function HistoryTab({ run }: { run: RunView }) {
  if (run.events.length === 0) return <p className="text-soft">No entries yet.</p>;
  return (
    <ol className="-mt-2">
      {run.events.map((event, index) => (
        <li key={index} className="border-t border-line py-2.5 first:border-0">
          <p className="flex flex-wrap justify-between gap-x-3"><span><b className="font-semibold">{event.actor}</b>, {({ APPROVE: "Approved", HOLD: "On hold", REJECT: "Rejected", Declined: "Rejected" } as Record<string, string>)[event.action] ?? event.action}</span>
            <time className="text-sm text-soft" dateTime={event.at.toISOString()}>{event.at.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}</time></p>
          <p className="break-words text-soft">{event.reason}</p>
        </li>
      ))}
    </ol>
  );
}
