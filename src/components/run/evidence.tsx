import Link from "next/link";
import { Table, TableCell, TableHead, TableRow } from "@/components/ui/table";
import type { RunView } from "@/lib/db/get-run";
import type { ExtractedInvoice } from "@/lib/reader/types";
import type { DuplicateMatch } from "@/lib/rules/duplicates";
import { toFacts } from "@/lib/rules/facts";
import { formatMoney } from "@/lib/rules/money";
import { OrderBar } from "./order-bar";
import { SourceButton } from "./source";

export const hasEvidence = (ruleId: string, run: RunView) =>
  (ruleId === "po-balance" && run.orderUse !== null) || (ruleId === "duplicate" && run.earlier !== null) || ruleId === "bank-details" || ruleId === "hidden-text";

/** What a person should look at for one rule, or nothing if its sentence says it all. */
export function Evidence({ ruleId, run }: { ruleId: string; run: RunView }) {
  const rule = run.rules.find((r) => r.ruleId === ruleId);
  if (!rule) return null;
  const { numbers } = rule;
  if (ruleId === "po-balance" && run.orderUse) {
    const pending = run.status === "waiting" && typeof numbers.thisInvoice === "number" ? numbers.thisInvoice : null;
    return <OrderBar order={run.orderUse} runId={run.id} pending={pending} limit={typeof numbers.limit === "number" ? numbers.limit : null} />;
  }
  if (ruleId === "duplicate" && run.earlier && run.fields) return <SideBySide earlier={run.earlier} fields={run.fields} same={(rule.evidence as DuplicateMatch).same} />;
  if (ruleId === "bank-details" && numbers.accountOnFile) {
    return (
      <Table className="max-w-lg">
        <thead><TableRow><TableHead /><TableHead>On file</TableHead><TableHead>On this invoice</TableHead></TableRow></thead>
        <tbody>
          <Compared label="Account" left={String(numbers.accountOnFile)} right={String(numbers.accountOnInvoice ?? "Not shown")} />
          <Compared label="Bank code" left={String(numbers.codeOnFile)} right={String(numbers.codeOnInvoice ?? "Not shown")} />
        </tbody>
      </Table>
    );
  }
  if (ruleId === "hidden-text" && typeof numbers.hiddenText === "string") {
    return (
      <figure className="text-sm">
        <figcaption className="font-medium">Text that a person cannot see on the page ({String(numbers.how)})</figcaption>
        <blockquote className="mt-2 rounded-lg border-l-4 border-amber-500 bg-amber-50 px-4 py-3 font-mono">
          {numbers.hiddenText.split(" / ").map((text) => <p key={text}><SourceButton label="The hidden text" text={text} page={null}>{text}</SourceButton></p>)}
        </blockquote>
      </figure>
    );
  }
  return null;
}

function Compared({ label, left, right, same = left === right }: { label: string; left: string; right: string; same?: boolean }) {
  return (
    <TableRow>
      <TableHead scope="row" className="h-auto py-2.5 align-top">{label}</TableHead>
      <TableCell>{left}</TableCell>
      <TableCell className={same ? "" : "bg-amber-100 font-medium"}>{right}{!same && <span className="ml-2 text-amber-900">Different</span>}</TableCell>
    </TableRow>
  );
}

function SideBySide({ earlier, fields, same }: { earlier: NonNullable<RunView["earlier"]>; fields: ExtractedInvoice; same: DuplicateMatch["same"] }) {
  const items = (invoice: ExtractedInvoice) => invoice.lineItems.map((l) => `${l.quantity.value ?? "?"} × ${l.description.value ?? "?"}`).join(", ") || "None";
  const period = (invoice: ExtractedInvoice) => (invoice.servicePeriodStart.value ? `${invoice.servicePeriodStart.value} to ${invoice.servicePeriodEnd.value ?? "?"}` : null);
  const totalText = (invoice: ExtractedInvoice) => {
    const { total, currency } = toFacts(invoice);
    return total !== null && currency ? formatMoney(total, currency) : invoice.total.value;
  };
  const rows: [string, (invoice: ExtractedInvoice) => string | null, boolean?][] = [
    ["Invoice number", (i) => i.invoiceNumber.value], ["Date", (i) => i.invoiceDate.value], ["Items", items, same.items],
    ["Total", totalText, same.total], ["Service period", period], ["Bank account", (i) => i.bankAccountNumber.value && `••••${i.bankAccountNumber.value.slice(-4)}`],
  ];
  return (
    <Table>
      <thead>
        <TableRow>
          <TableHead />
          <TableHead><Link href={`/runs/${earlier.runId}`} prefetch={false} className="text-blue-700 underline underline-offset-4">Earlier invoice</Link>, {earlier.decision === "APPROVE" ? "approved" : "on hold"}</TableHead>
          <TableHead>This invoice</TableHead>
        </TableRow>
      </thead>
      <tbody>
        {rows.filter(([, value]) => value(fields) || value(earlier.fields)).map(([label, value, alike]) => (
          <Compared key={label} label={label} left={value(earlier.fields) ?? "Not shown"} right={value(fields) ?? "Not shown"} same={alike} />
        ))}
      </tbody>
    </Table>
  );
}
