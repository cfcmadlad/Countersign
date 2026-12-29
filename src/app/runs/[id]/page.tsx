import Link from "next/link";
import { notFound } from "next/navigation";
import { LiveUpdates } from "@/components/live-updates";
import { RetryButton } from "@/components/retry-button";
import { DocumentView } from "@/components/run/document-view";
import { ReviewPanel } from "@/components/run/review-panel";
import { SourceProvider } from "@/components/run/source";
import { Stages } from "@/components/run/stages";
import { Status } from "@/components/status";
import { buttonVariants } from "@/components/ui/button";
import { ROLE_NAMES } from "@/lib/db/answer";
import { getRun } from "@/lib/db/get-run";
import { resultOf } from "@/lib/rules/reason";
import { currentRole } from "@/lib/server/role";
import { db } from "@/lib/server/tools";
import { currentWorkspace } from "@/lib/server/workspace";

export default async function RunPage({ params }: PageProps<"/runs/[id]">) {
  const [run, role] = await Promise.all([getRun(db(), (await params).id, await currentWorkspace()), currentRole()]);
  if (!run) notFound();
  const stage = (id: string) => run.stages.find((s) => s.stage === id);
  const working = run.status === "running";
  const live = working || (stage("decide")?.status === "done" && !stage("act")?.finishedAt);
  const received = stage("receive")?.status === "done";
  const canRetry = run.stalled || (run.status === "failed" && received && stage("inspect")?.status === "done");

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      {live && <LiveUpdates runId={run.id} />}
      <SourceProvider>
        <section aria-live="polite" className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-600">
            <Status of={run.status === "failed" ? "failed" : working ? "running" : run.decision!} badge />
            <span>{run.fields?.invoiceNumber.value ? `Invoice ${run.fields.invoiceNumber.value}` : run.fileName}</span>
            {run.vendorName && <span>{run.vendorName}</span>}
            {run.isSample && <span className="rounded bg-slate-100 px-2 py-0.5">Sample history</span>}
            {!working && run.workingMs > 0 && <span className="tabular-nums">Checked in {(run.workingMs / 1000).toFixed(1)} s</span>}
          </div>
          <h1 className="mt-3 text-xl font-semibold leading-snug sm:text-2xl">
            {run.stalled ? "This run was interrupted." : working ? (run.decision ? "Checking everything again…" : "Checking this invoice…") : resultOf(run)}
          </h1>
          {!working && run.sentence && <p className="mt-2 text-slate-700">{run.sentence.replace(/^(Held|Rejected)\. /, "")}</p>}
          {run.assignedRole && <p className="mt-2 text-slate-700">Waiting for the {ROLE_NAMES[run.assignedRole]}.</p>}
          {canRetry && <RetryButton runId={run.id} />}
          {run.status === "failed" && !canRetry && <Link href="/" className={`mt-4 ${buttonVariants()}`}>Upload another file</Link>}
        </section>

        <ReviewPanel run={run} role={role} />

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
          <section aria-label="Invoice document" className="min-w-0 lg:sticky lg:top-4">
            {run.isSample || !received ? (
              <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-slate-600">{run.isSample ? "Sample history, no document" : "The document is not stored yet"}</div>
            ) : (
              <DocumentView url={`/api/runs/${run.id}/file`} />
            )}
          </section>
          <div className="min-w-0 space-y-6">
            <section aria-label="Steps" className="rounded-xl border border-slate-200 bg-white"><Stages run={run} /></section>
            {run.events.length > 0 && (
              <section aria-label="History" className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="font-semibold">Who did what, when and why</h2>
                <ol className="mt-3 space-y-3 text-sm">
                  {run.events.map((event, index) => (
                    <li key={index} className="border-l-2 border-slate-200 pl-3">
                      <p><span className="font-medium">{event.actor}</span>: {{ APPROVE: "Approved", HOLD: "Put on hold", REJECT: "Rejected" }[event.action] ?? event.action}</p>
                      <p className="text-slate-700">{event.reason === run.sentence ? resultOf(run) : event.reason}</p>
                      <p className="tabular-nums text-slate-600">{event.at.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "medium" })}</p>
                    </li>
                  ))}
                </ol>
                <p className="mt-4 text-xs text-slate-600">Entries can be added, but never changed or deleted.</p>
              </section>
            )}
          </div>
        </div>
      </SourceProvider>
    </main>
  );
}
