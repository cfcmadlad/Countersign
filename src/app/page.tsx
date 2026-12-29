import Link from "next/link";
import { Status } from "@/components/status";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableCell, TableHead, TableRow } from "@/components/ui/table";
import { UploadForm } from "@/components/upload-form";
import { ROLE_NAMES } from "@/lib/db/answer";
import { FILTERS, getSummary, listRuns, type Filter, type RunRow } from "@/lib/db/list-runs";
import { formatMoney } from "@/lib/rules/money";
import { currentRole } from "@/lib/server/role";
import { db } from "@/lib/server/tools";
import { currentWorkspace } from "@/lib/server/workspace";

export default async function Dashboard({ searchParams }: PageProps<"/">) {
  const query = await searchParams;
  const search = typeof query.search === "string" ? query.search.trim().slice(0, 60) : "";
  const filter = (typeof query.show === "string" && query.show in FILTERS ? query.show : "all") as Filter;
  const page = Math.min(1000, Math.max(1, Math.floor(Number(query.page)) || 1));
  const viewer = { workspaceId: await currentWorkspace(), role: await currentRole() };
  const [summary, runs] = await Promise.all([getSummary(db(), viewer), listRuns(db(), viewer, { search, filter, page })]);

  const link = (changes: { show?: Filter; page?: number }) => {
    const next = new URLSearchParams();
    const show = changes.show ?? filter;
    if (show !== "all") next.set("show", show);
    if (search) next.set("search", search);
    if (changes.page && changes.page > 1) next.set("page", String(changes.page));
    return `/?${next}#invoices`;
  };
  const amounts = (key: "approvedMinor" | "heldMinor" | "rejectedMinor") => summary.amounts.filter((a) => a[key] > 0).map((a) => formatMoney(a[key], a.currency)).join(" + ") || "Nothing yet";

  return (
    <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">Check an invoice</h1>
      <p className="mt-1 text-slate-600">AI reads. Rules decide. People handle the exceptions.</p>
      <UploadForm />

      <section aria-label="Numbers" className="mt-5">
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 lg:grid-cols-5">
          <Figure label="Waiting for me" value={summary.waitingForMe} note={`As ${ROLE_NAMES[viewer.role]}`} strong={summary.waitingForMe > 0} />
          <Figure label="Approved" value={summary.approved} note={amounts("approvedMinor")} />
          <Figure label="On hold" value={summary.held} note={amounts("heldMinor")} />
          <Figure label="Rejected" value={summary.rejected} note={amounts("rejectedMinor")} />
          <Figure label="Typical time" value={summary.medianMs === null ? "–" : `${(summary.medianMs / 1000).toFixed(1)} s`} note={summary.timedRuns ? `Median of your ${summary.timedRuns} ${summary.timedRuns === 1 ? "invoice" : "invoices"}` : "After your first invoice"} />
        </dl>
        <p className="mt-1.5 text-xs text-slate-600">Includes the sample history, except the time and “Waiting for me”.</p>
      </section>

      <section id="invoices" aria-label="Invoices" className="mt-5 scroll-mt-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <nav aria-label="Filter" className="flex flex-wrap gap-1">
            {(Object.keys(FILTERS) as Filter[]).map((key) => (
              <Link key={key} href={link({ show: key })} prefetch={false} scroll={false} aria-current={key === filter ? "true" : undefined}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-200 aria-[current]:bg-blue-700 aria-[current]:text-white">{FILTERS[key]}</Link>
            ))}
          </nav>
          <form action="/#invoices" role="search" className="flex w-full gap-2 sm:w-auto">
            {filter !== "all" && <input type="hidden" name="show" value={filter} />}
            <Input type="search" name="search" defaultValue={search} aria-label="Search by invoice, vendor or order" placeholder="Invoice, vendor or order" className="sm:w-64" />
            <Button type="submit" variant="outline">Search</Button>
          </form>
        </div>
        <div className="mt-3 rounded-xl border border-slate-200 bg-white">
          {runs.rows.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="font-medium">{search ? `Nothing matches “${search}”.` : filter === "waiting" ? "Nothing is waiting for you." : "No invoices here yet."}</p>
              {(search || filter !== "all") && <Link href="/#invoices" scroll={false} className="mt-2 inline-block text-sm text-blue-700 underline underline-offset-4">Show all invoices</Link>}
            </div>
          ) : (
            <Table className="max-sm:block">
              <thead className="max-sm:hidden"><TableRow><TableHead>Invoice</TableHead><TableHead>Vendor</TableHead><TableHead>Order</TableHead><TableHead className="text-right">Total</TableHead><TableHead>Status</TableHead><TableHead>Result</TableHead><TableHead>Received</TableHead></TableRow></thead>
              <tbody className="max-sm:block">{runs.rows.map((run) => <InvoiceRow key={run.id} run={run} />)}</tbody>
            </Table>
          )}
        </div>
        {runs.pages > 1 && (
          <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm tabular-nums">
            {page > 1 ? <Link href={link({ page: page - 1 })} prefetch={false} scroll={false} className={buttonVariants({ variant: "outline", size: "sm" })}>Newer</Link> : <span />}
            <span className="text-slate-600">Page {page} of {runs.pages}, {runs.matches} invoices</span>
            {page < runs.pages ? <Link href={link({ page: page + 1 })} prefetch={false} scroll={false} className={buttonVariants({ variant: "outline", size: "sm" })}>Older</Link> : <span />}
          </nav>
        )}
      </section>
    </main>
  );
}

function Figure({ label, value, note, strong = false }: { label: string; value: number | string; note: string; strong?: boolean }) {
  return (
    <div className="bg-white px-4 py-3 max-lg:last:col-span-2">
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className={`mt-1 text-2xl font-semibold tabular-nums ${strong ? "text-blue-700" : ""}`}>{value}</dd>
      <dd className="text-sm tabular-nums text-slate-600">{note}</dd>
    </div>
  );
}

/** A table row. On a phone, the same cells form a card: number and total, vendor and order, status and result. */
function InvoiceRow({ run }: { run: RunRow }) {
  return (
    <TableRow className="hover:bg-slate-50 max-sm:grid max-sm:grid-cols-[1fr_auto] max-sm:px-1 max-sm:py-2.5 max-sm:[&>td]:py-0.5">
      <TableCell>
        <Link href={`/runs/${run.id}`} prefetch={false} className="font-medium text-blue-700 underline-offset-4 hover:underline">{run.number ?? run.fileName}</Link>
        {run.isSample && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">Sample</span>}
      </TableCell>
      <TableCell className="max-sm:order-3">{run.vendor ?? "Not known"}</TableCell>
      <TableCell className="whitespace-nowrap max-sm:order-4 max-sm:text-right">{run.orderNumber ?? "Not known"}</TableCell>
      <TableCell className="text-right whitespace-nowrap max-sm:order-2 max-sm:font-medium">{run.totalMinor !== null && run.currency ? formatMoney(run.totalMinor, run.currency) : "–"}</TableCell>
      <TableCell className="whitespace-nowrap max-sm:order-5">
        <Status of={run.status === "failed" ? "failed" : run.status === "running" ? "running" : run.decision!} />
        {run.assignedRole && <span className="block text-slate-600">{ROLE_NAMES[run.assignedRole]}</span>}
      </TableCell>
      <TableCell className="max-sm:order-7 max-sm:col-span-2">{run.result}</TableCell>
      <TableCell className="whitespace-nowrap text-slate-600 max-sm:order-6 max-sm:text-right">{run.createdAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" })}</TableCell>
    </TableRow>
  );
}
