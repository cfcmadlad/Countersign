import Link from "next/link";
import { setRole } from "@/app/actions";
import { StateIcon, type State } from "@/components/icons";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { UploadForm } from "@/components/upload-form";
import { ROLE_NAMES } from "@/lib/db/answer";
import { FILTERS, getSummary, listRuns, type Filter, type RunRow } from "@/lib/db/list-runs";
import { shortName } from "@/lib/names";
import { formatMoney } from "@/lib/rules/money";
import { currentRole } from "@/lib/server/role";
import { db } from "@/lib/server/tools";
import { currentWorkspace } from "@/lib/server/workspace";

const MOST_WAITING = 5;

export default async function Invoices({ searchParams }: PageProps<"/">) {
  const query = await searchParams;
  const search = typeof query.search === "string" ? query.search.trim().slice(0, 60) : "";
  const filter = (typeof query.show === "string" && query.show in FILTERS ? query.show : "all") as Filter;
  const page = Math.min(1000, Math.max(1, Math.floor(Number(query.page)) || 1));
  const viewer = { workspaceId: await currentWorkspace(), role: await currentRole() };
  const [summary, waiting, others] = await Promise.all([
    getSummary(db(), viewer),
    listRuns(db(), viewer, { mine: "only", size: query.waiting === "all" ? 200 : MOST_WAITING }),
    listRuns(db(), viewer, { search, filter, page, mine: filter === "all" && !search ? "left out" : undefined }),
  ]);

  const link = (changes: { show?: Filter; page?: number }) => {
    const next = new URLSearchParams();
    const show = changes.show ?? filter;
    if (show !== "all") next.set("show", show);
    if (search) next.set("search", search);
    if (changes.page && changes.page > 1) next.set("page", String(changes.page));
    return `/?${next}#invoices`;
  };
  const amounts = (key: Exclude<keyof (typeof summary.amounts)[number], "currency">) => summary.amounts.filter((a) => a[key] > 0).map((a) => formatMoney(a[key], a.currency)).join(" + ");
  const count = summary.waitingForMe;
  const otherRole = viewer.role === "clerk" ? "manager" : "clerk";
  const figures: Record<Filter, [number, string]> = {
    all: [summary.all, "Every invoice"], HOLD: [summary.held, amounts("heldMinor")], APPROVE: [summary.approved, amounts("approvedMinor")], REJECT: [summary.rejected, amounts("rejectedMinor")],
  };

  return (
    <main className="page pb-10">
      <p className="mt-4 leading-snug">Checks an invoice against its order and earlier invoices, then approves, holds or rejects it.</p>
      <UploadForm strong={count === 0} />

      <section aria-labelledby="waiting">
        <div className="mt-5.5 mb-2.5 flex flex-wrap items-baseline gap-x-3.5">
          <h2 id="waiting" className="text-3xl leading-tight font-semibold tracking-tight">{count === 0 ? `Nothing waiting for the ${ROLE_NAMES[viewer.role]}` : `${count} ${count === 1 ? "invoice needs" : "invoices need"} my review`}</h2>
          {count > 0 && <p className="text-soft">{amounts("mineMinor")} on hold</p>}
          {summary.waitingForOther > 0 && (
            <form action={setRole}><button name="role" value={otherRole} className="link min-h-6">{summary.waitingForOther} waiting for the {ROLE_NAMES[otherRole]}</button></form>
          )}
        </div>
        {count > 0 && (
          <div data-waiting className="overflow-hidden rounded-lg border border-hold-line bg-hold-wash">
            <InvoiceTable rows={waiting.rows} mine />
            {count > waiting.rows.length && <p className="border-t border-hold-line px-4.5 py-2"><Link href="/?waiting=all" prefetch={false} scroll={false} className="link inline-flex min-h-6 font-semibold">Show all {count}</Link></p>}
          </div>
        )}
      </section>

      <section id="invoices" aria-label="Invoices" className="scroll-mt-4">
        <div className="mt-5 mb-2.5 flex flex-wrap items-center gap-x-4 gap-y-3">
          <nav aria-label="Filter" className="-ml-px flex flex-wrap gap-x-2 gap-y-1 max-sm:grid max-sm:w-full max-sm:grid-cols-2">
            {(Object.keys(FILTERS) as Filter[]).map((key) => (
              <Link key={key} href={link({ show: key })} prefetch={false} scroll={false} aria-current={key === filter ? "true" : undefined}
                className="flex min-h-14.5 flex-col justify-center rounded-lg border border-transparent px-4 text-sm leading-tight text-soft hover:border-control aria-[current]:border-ink aria-[current]:bg-surface">
                <b className="text-base leading-tight font-semibold text-ink">{FILTERS[key]} {figures[key][0]}</b>{figures[key][1]}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-2 max-md:w-full">
            {summary.medianMs !== null && <p className="text-sm text-soft">Typical time <b className="font-semibold text-ink">{(summary.medianMs / 1000).toFixed(1)} s</b></p>}
            <form action="/#invoices" role="search" className="max-md:w-full">
              {filter !== "all" && <input type="hidden" name="show" value={filter} />}
              <Input type="search" name="search" defaultValue={search} aria-label="Search by invoice, vendor or order" placeholder="Search" className="text-md md:w-57.5" />
            </form>
          </div>
        </div>
        <div data-others className="sheet overflow-hidden">
          {others.rows.length > 0 ? <InvoiceTable rows={others.rows} /> : (
            <div className="px-6 py-12 text-center">
              <p>{search ? `Nothing matches “${search}”.` : "No invoices."}</p>
              {(search || filter !== "all") && <Link href="/#invoices" prefetch={false} scroll={false} className="link mt-2 inline-flex min-h-6">Show all invoices</Link>}
            </div>
          )}
        </div>
        {others.pages > 1 && (
          <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-3 text-sm">
            {page > 1 ? <Link href={link({ page: page - 1 })} prefetch={false} scroll={false} className={buttonVariants()}>Newer</Link> : <span />}
            <span className="text-soft">Page {page} of {others.pages}</span>
            {page < others.pages ? <Link href={link({ page: page + 1 })} prefetch={false} scroll={false} className={buttonVariants()}>Older</Link> : <span />}
          </nav>
        )}
      </section>
    </main>
  );
}

const COLUMNS: [name: string, width: string][] = [
  ["Status", "w-[11%] md:max-lg:w-[14%]"], ["Result", "w-[28%] md:max-lg:w-[34%]"], ["Vendor", "w-[21%] md:max-lg:w-[24%]"], ["Invoice", "w-[14.5%] md:max-lg:w-[16%]"],
  ["Order", "w-[8.5%] max-lg:hidden"], ["Amount", "w-[10%] md:max-lg:w-[12%]"], ["Received", "w-[7%] max-lg:hidden"],
];

/** A table, and one card per invoice when the window is narrow. The roles keep it a table for screen readers in both. */
function InvoiceTable({ rows, mine = false }: { rows: RunRow[]; mine?: boolean }) {
  return (
    <table role="table" className="w-full table-fixed border-collapse max-md:block">
      <thead role="rowgroup" className="max-md:sr-only">
        <tr role="row">{COLUMNS.map(([name, width]) => <th key={name} role="columnheader" scope="col" className={`h-0 p-0 ${width}`}><span className="sr-only">{name}</span></th>)}</tr>
      </thead>
      <tbody role="rowgroup" className="max-md:block">{rows.map((run) => <InvoiceRow key={run.id} run={run} mine={mine} />)}</tbody>
    </table>
  );
}

function stateOf(run: RunRow, mine: boolean): [State, string] {
  if (run.status === "running") return ["running", "Processing"];
  if (run.status === "failed") return ["stopped", "Stopped"];
  return run.decision === "APPROVE" ? ["done", "Approved"] : run.decision === "REJECT" ? ["rejected", "Rejected"] : [mine ? "hold" : "held", "On hold"];
}

function InvoiceRow({ run, mine }: { run: RunRow; mine: boolean }) {
  const [state, word] = stateOf(run, mine);
  const plain = run.result === "All checks passed";
  const open = (text: string, look: string) => <Link href={`/runs/${run.id}`} prefetch={false} className={`after:absolute after:inset-0 md:inline-block md:min-h-6 ${look}`}>{text}</Link>;
  const cell = `truncate px-2.5 text-md first:pl-4.5 last:pr-4.5 md:max-lg:nth-[6]:pr-4.5 max-md:block max-md:p-0 max-md:whitespace-normal ${mine ? "h-14.5 md:text-base" : "h-11.5"} max-md:h-auto`;
  const quiet = mine ? "" : "text-soft";
  return (
    <tr role="row" className={`relative border-t first:border-t-0 max-md:grid max-md:grid-cols-[1fr_auto] max-md:gap-x-3 max-md:gap-y-1 max-md:px-4 max-md:py-3.5 ${mine ? "border-hold-line/60" : "border-line hover:bg-ground/50"}`}>
      <td role="cell" className={cell}><span className="flex items-center gap-2.5"><StateIcon of={state} className="size-5.5" /><span className={mine ? "font-semibold text-hold-text" : "text-soft"}>{word}</span></span></td>
      <td role="cell" className={`${cell} max-md:order-3 max-md:col-span-2`}>
        {run.isSample && <span className="hidden text-soft md:max-lg:inline">Sample. </span>}
        {plain ? <span className="text-soft">{run.result}</span> : open(run.result, mine ? "font-semibold text-blue md:text-reason" : "font-medium underline decoration-control decoration-1 underline-offset-3")}
      </td>
      <td role="cell" className={`${cell} max-md:order-4 max-md:col-span-2`}>{run.vendor ? shortName(run.vendor) : "–"}</td>
      <td role="cell" className={`${cell} max-md:order-5 ${quiet}`}>{plain ? open(run.number ?? run.fileName, "underline decoration-control/60 decoration-1 underline-offset-3") : (run.number ?? run.fileName)}</td>
      <td role="cell" className={`${cell} max-md:order-6 max-md:text-right md:max-lg:hidden ${quiet}`}>{run.orderNumber ?? "–"}</td>
      <td role="cell" className={`${cell} text-right max-md:order-2 ${mine ? "font-semibold" : ""}`}>{run.totalMinor !== null && run.currency ? formatMoney(run.totalMinor, run.currency) : "–"}</td>
      <td role="cell" className={`${cell} text-right max-md:order-7 max-md:col-span-2 max-md:text-left md:max-lg:hidden ${quiet}`}>{run.isSample ? "Sample" : run.createdAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" })}</td>
    </tr>
  );
}
