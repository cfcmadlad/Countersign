import { notFound } from "next/navigation";
import { CopyButton } from "@/components/copy-button";
import { StateIcon, type State } from "@/components/icons";
import { Keep } from "@/components/keep";
import { LiveUpdates } from "@/components/live-updates";
import { ReadingClock } from "@/components/run/clock";
import { DecisionTab, NoFile } from "@/components/run/decision";
import { ChecksTab, FieldsTab, HistoryTab } from "@/components/run/details";
import { Panel, RunState, StageStrip } from "@/components/run/run-state";
import { Viewer } from "@/components/run/viewer";
import { getRun, type RunView } from "@/lib/db/get-run";
import { draftEmail } from "@/lib/email-draft";
import { marksFor } from "@/lib/marks";
import { shortName } from "@/lib/names";
import { toFacts } from "@/lib/rules/facts";
import { formatMoney } from "@/lib/rules/money";
import { resultOf } from "@/lib/rules/reason";
import { currentRole } from "@/lib/server/role";
import { db } from "@/lib/server/tools";
import { currentWorkspace } from "@/lib/server/workspace";
import { stageViews, usedSavedReading, type StageView } from "@/lib/stage-view";

export default async function InvoicePage({ params }: PageProps<"/runs/[id]">) {
  const [run, role] = await Promise.all([getRun(db(), (await params).id, await currentWorkspace()), currentRole()]);
  if (!run) notFound();
  const stage = (id: string) => run.stages.find((s) => s.stage === id);
  const working = run.status === "running" && !run.stalled;
  const live = run.status === "running" || (stage("decide")?.status === "done" && !stage("act")?.finishedAt);
  const received = stage("receive")?.status === "done";
  const reading = stage("read");
  const [state, word, headline] = headlineOf(run, working);
  const stages = stageViews(run);

  const facts = run.fields && toFacts(run.fields);
  const total = facts?.total && facts.currency ? `${formatMoney(facts.total, facts.currency)}${facts.taxable !== null && facts.taxable < facts.total ? (facts.currency === "INR" ? " with GST" : " with tax") : ""}` : null;
  const pages = run.pageCount && `${run.pageCount} ${run.pageCount === 1 ? "page" : "pages"}`;
  const name = run.fields?.invoiceNumber.value ?? run.fileName;
  const vendor = run.vendorName ? shortName(run.vendorName) : run.fields?.vendorName.value;
  const meta = [word, name, ...(run.fields ? [vendor, total] : [pages, reading?.status === "running" && reading.summary])].filter(Boolean);
  const { review } = run;
  const email = review && run.vendorEmail && !run.isSample
    ? draftEmail({ ruleId: review.ruleId, sentence: review.question, numbers: review.numbers, invoiceNumber: run.fields?.invoiceNumber.value ?? null, vendorEmail: run.vendorEmail, companyName: run.companyName })
    : null;

  return (
    <RunState first={working && !run.fields ? "fields" : "decision"}>
      {live && <LiveUpdates runId={run.id} />}
      <main>
        <header data-band className="border-b border-line bg-surface md:h-53 wide:h-48">
          <div className="page pt-4 max-md:pb-2">
            <div className="flex items-start gap-3 md:h-17.5 md:items-center md:gap-4.5">
              <StateIcon of={state} className="size-11 max-md:mt-0.5 md:size-14" />
              <div className="min-w-0 flex-1">
                <h1 className="text-2xl leading-[1.15] font-semibold tracking-[-.015em] max-md:min-h-15 md:truncate md:text-4xl md:leading-[1.1]"><Keep>{headline}</Keep></h1>
                <p className="mt-1.25 flex flex-wrap gap-x-5 text-md leading-tight text-soft md:flex-nowrap md:whitespace-nowrap">
                  {meta.map((part, index) => <span key={index} className={index === 0 ? "font-semibold text-ink" : index === 2 ? "truncate" : ""}>{part}</span>)}
                </p>
              </div>
              <div className="text-right text-sm leading-normal whitespace-nowrap text-soft max-sm:hidden">
                {working && reading?.status === "running" ? <ReadingClock startedAt={reading.startedAt.getTime()} now={run.now.getTime()} usualMs={run.usualReadingMs} /> : (
                  <>
                    {run.readingMs > 0 && !usedSavedReading(run) && <p>Reading <b className="font-semibold text-ink">{(run.readingMs / 1000).toFixed(1)} s</b></p>}
                    {!working && run.readingMs > 0 && <p>Checks <b className="font-semibold text-ink">{(run.checksMs / 1000).toFixed(1)} s</b></p>}
                  </>
                )}
              </div>
            </div>
            <StageStrip stages={stages} summary={summaryOf(stages, run)} />
            <p role="status" className="sr-only">{working ? `${stages.find((s) => s.state === "running")?.name ?? "Processing"}, running` : `${word}. ${headline}`}</p>
          </div>
        </header>
        <div className="page mt-5 grid items-start gap-6 pb-6 md:grid-cols-[minmax(0,600fr)_minmax(0,704fr)] md:pb-5">
          <div className="min-w-0 space-y-4">
            <Panel
              decision={<DecisionTab run={run} role={role} canRetry={run.stalled || (run.status === "failed" && received)} />}
              fields={<FieldsTab run={run} />}
              checks={<ChecksTab run={run} />}
              history={<HistoryTab run={run} />}
            />
            {email && (
              <details className="sheet px-4 sm:px-6">
                <summary className="link flex min-h-12 items-center">Email to vendor</summary>
                <pre className="mb-3 font-sans whitespace-pre-wrap">{email}</pre>
                <div className="pb-5"><CopyButton text={email} /></div>
              </details>
            )}
          </div>
          {run.isSample || !received ? <section aria-label="Invoice" className="sheet">{run.isSample ? <NoFile /> : <p className="p-6 text-soft">Saving the invoice</p>}</section> : <Viewer runId={run.id} marks={working ? [] : marksFor(run.fields, run.rules)} />}
        </div>
      </main>
    </RunState>
  );
}

function headlineOf(run: RunView, working: boolean): [State, string, string] {
  if (run.stalled) return ["stopped", "Stopped", "Processing stopped before it finished"];
  if (run.status === "failed") return ["stopped", "Stopped", "Processing stopped"];
  if (working) return ["running", "Processing", run.decision ? "Rechecking" : run.fields ? "Checking the invoice" : "Reading the invoice"];
  if (run.decision === "APPROVE") return ["approved", "Approved", "Approved for payment"];
  // The sample history waits for nobody.
  return run.decision === "REJECT" ? ["rejected", "Rejected", resultOf(run)] : [run.isSample ? "held" : "hold", "On hold", resultOf(run)];
}

/** On a phone the stages are icons only, so this line names the one that matters. */
function summaryOf(stages: StageView[], run: RunView) {
  const found = stages.filter((stage) => stage.state === "hold" || stage.state === "rejected" || stage.state === "stopped");
  const problems = found.map((stage) => stage.name);
  const running = stages.find((stage) => stage.state === "running");
  if (running) return <><b className="font-semibold">{running.name}</b> running</>;
  if (!problems.length) return `${stages.filter((stage) => stage.state === "done").length} of 9 stages done`;
  return <><b className="font-semibold">{problems.join(", ")}</b>{run.status === "waiting" ? (problems.length === 1 ? " needs an answer" : " need an answer") : `: ${found[0]!.line}`}</>;
}
export const metadata = { title: "Invoice | Countersign" };
