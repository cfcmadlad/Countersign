import Link from "next/link";
import type { RunView } from "@/lib/db/get-run";
import { nearOf } from "@/lib/marks";
import type { ExtractedInvoice } from "@/lib/reader/types";
import type { DuplicateMatch } from "@/lib/rules/duplicates";
import { toFacts } from "@/lib/rules/facts";
import { formatMoney } from "@/lib/rules/money";
import { Value } from "./run-state";

export const Heading = ({ children }: { children: React.ReactNode }) => <h2 className="text-lg leading-snug font-semibold">{children}</h2>;
export const Issue = ({ children }: { children: React.ReactNode }) => <p className="rounded-md bg-ground px-3.5 py-2.25 text-md">{children}</p>;

type Column = { name: string; onFile: string; onInvoice: string; source?: string | null; near?: string | null };

/** Two values that should be the same. Only the one that differs is marked. */
export function Compared({ first = "On file", columns }: { first?: string; columns: Column[] }) {
  return (
    <table className="w-full table-fixed text-left">
      <thead><tr className="text-md text-soft"><td className="w-[25%]" />{columns.map((c) => <th key={c.name} scope="col" className="py-1 font-normal">{c.name}</th>)}</tr></thead>
      <tbody className="font-semibold max-sm:text-sm sm:text-lg">
        <tr className="border-t border-line"><th scope="row" className="py-1.75 text-md font-normal text-soft">{first}</th>{columns.map((c) => <td key={c.name} className="py-1.75 pr-2 break-words">{c.onFile}</td>)}</tr>
        <tr className="border-t border-line has-aria-pressed:bg-pick">
          <th scope="row" className="py-1.75 text-md font-normal text-soft">This invoice</th>
          {columns.map((c) => (
            <td key={c.name} className="py-1.75 pr-2 break-words">
              <span className={c.onFile === c.onInvoice ? "" : "-mx-1.75 inline-block rounded-[3px] bg-amber/45 px-1.75"}>
                <Value text={c.source ?? null} near={c.near}>{c.onInvoice}</Value>
                {c.onFile !== c.onInvoice && <span className="sr-only">, different</span>}
              </span>
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}

/** What a person has to see for one problem. */
export function Evidence({ ruleId, run }: { ruleId: string; run: RunView }) {
  const rule = run.rules.find((r) => r.ruleId === ruleId);
  if (!rule) return null;
  const { numbers, sentence } = rule;
  const fields = run.fields;
  const text = (value: unknown) => String(value ?? "Not shown");

  switch (ruleId) {
    case "bank-details":
      return (
        <>
          <Heading>{numbers.accountOnInvoice && numbers.accountOnInvoice !== numbers.accountOnFile || /bank account/i.test(sentence) ? "The account on this invoice is not the one on file" : "The bank code on this invoice is not the one on file"}</Heading>
          <Compared columns={[
            { name: "Account", onFile: text(numbers.accountOnFile), onInvoice: text(numbers.accountOnInvoice), source: fields?.bankAccountNumber.source },
            { name: "Bank code", onFile: text(numbers.codeOnFile), onInvoice: text(numbers.codeOnInvoice), source: fields?.bankCode.source },
          ]} />
          {run.vendorPhone && <Issue>Call <b className="font-semibold">{run.vendorPhone}</b>, the number on file.</Issue>}
        </>
      );
    case "hidden-text":
      return (
        <>
          <Heading>Hidden text in the PDF</Heading>
          <blockquote className="space-y-1 rounded-[3px] bg-amber/45 px-3.5 py-2.5 break-words">{String(numbers.hiddenText).split(" / ").map((line) => <p key={line}>“{line}”</p>)}</blockquote>
        </>
      );
    case "duplicate":
      return run.earlier && fields ? <SideBySide earlier={run.earlier} fields={fields} same={(rule.evidence as DuplicateMatch).same} /> : <Plain rule={rule} />;
    case "vendor":
      if ("nameOnInvoice" in numbers) {
        return (
          <><Heading>The name on this invoice does not belong to its tax ID</Heading><Compared columns={[
            { name: "Name", onFile: text(numbers.nameOnFile), onInvoice: text(numbers.nameOnInvoice), source: fields?.vendorName.source },
            { name: "Tax ID", onFile: text(numbers.taxId), onInvoice: text(numbers.taxId), source: fields?.vendorTaxId.source },
          ]} /></>
        );
      }
      return "taxIdOnFile" in numbers && "taxIdOnInvoice" in numbers ? (
        <><Heading>The tax ID on this invoice is not the one on file</Heading><Compared columns={[{ name: "Tax ID", onFile: text(numbers.taxIdOnFile), onInvoice: text(numbers.taxIdOnInvoice), source: fields?.vendorTaxId.source }]} /></>
      ) : <Plain rule={rule} />;
    case "currency":
      return <><Heading>The invoice and the order use different currencies</Heading><Compared first="Order" columns={[{ name: "Currency", onFile: text(numbers.po), onInvoice: text(numbers.invoice), source: fields?.currency.source }]} /></>;
    case "total-arithmetic":
      return typeof numbers.expected === "number" && run.currency ? (
        <><Heading>The total does not add up</Heading><Compared first="Value and tax" columns={[{ name: "Total", onFile: formatMoney(numbers.expected, run.currency), onInvoice: formatMoney(Number(numbers.total), run.currency), source: fields?.total.source, near: nearOf("total") }]} /></>
      ) : <Plain rule={rule} />;
    default:
      return <Plain rule={rule} />;
  }
}

const HEADINGS: Record<string, string> = {
  "required-fields": "Details are missing", "unclear-fields": "Check these values against the invoice", dates: "The dates do not fit", "line-arithmetic": "The lines do not add up",
  "total-arithmetic": "The total does not add up", vendor: "The vendor is not on file", gstin: "The GSTIN is not valid", "po-found": "The order is not certain", "po-open": "The order is closed",
  "items-match": "The items differ from the order", "gst-charged": "The tax differs from what was expected",
};
const Plain = ({ rule }: { rule: RunView["rules"][number] }) => <><Heading>{HEADINGS[rule.ruleId] ?? rule.name}</Heading><p>{rule.sentence}</p></>;

function SideBySide({ earlier, fields, same }: { earlier: NonNullable<RunView["earlier"]>; fields: ExtractedInvoice; same: DuplicateMatch["same"] }) {
  const items = (invoice: ExtractedInvoice) => invoice.lineItems.map((l) => `${l.quantity.value ?? "–"} × ${l.description.value ?? "–"}`).join(", ") || "None";
  const period = (invoice: ExtractedInvoice) => (invoice.servicePeriodStart.value ? `${invoice.servicePeriodStart.value} to ${invoice.servicePeriodEnd.value ?? "–"}` : null);
  const totalText = (invoice: ExtractedInvoice) => {
    const { total, currency } = toFacts(invoice);
    return total !== null && currency ? formatMoney(total, currency) : invoice.total.value;
  };
  const rows: [string, (invoice: ExtractedInvoice) => string | null, boolean | undefined, string | null][] = [
    ["Number", (i) => i.invoiceNumber.value, undefined, fields.invoiceNumber.source], ["Date", (i) => i.invoiceDate.value, undefined, fields.invoiceDate.source], ["Items", items, same.items, null],
    ["Total", totalText, same.total, fields.total.source], ["Period", period, undefined, fields.servicePeriodStart.source], ["Account", (i) => i.bankAccountNumber.value && `•••• ${i.bankAccountNumber.value.slice(-4)}`, undefined, fields.bankAccountNumber.source],
  ];
  return (
    <>
      <Heading>{earlier.fields.invoiceNumber.value ?? "The earlier invoice"} and this invoice</Heading>
      <table className="w-full table-fixed text-left">
        <thead>
          <tr className="text-md text-soft">
            <td className="w-[23%] sm:w-[19%]" />
            <th scope="col" className="py-1 pr-3 font-normal"><Link href={`/runs/${earlier.runId}`} prefetch={false} className="link inline-block min-h-6">{earlier.fields.invoiceNumber.value ?? "Earlier invoice"}</Link>, {earlier.decision === "APPROVE" ? "approved" : "on hold"}</th>
            <th scope="col" className="py-1 font-normal">This invoice</th>
          </tr>
        </thead>
        <tbody className="max-sm:text-md">
          {rows.filter(([, value]) => value(fields) || value(earlier.fields)).map(([label, value, alike, source]) => {
            const [before, now] = [value(earlier.fields) ?? "Not shown", value(fields) ?? "Not shown"];
            const differs = !(alike ?? before === now);
            return (
              <tr key={label} className="border-t border-line align-top has-aria-pressed:bg-pick">
                <th scope="row" className="py-1.75 text-md font-normal text-soft">{label}</th>
                <td className="py-1.75 pr-3 break-words">{before}</td>
                <td className="py-1.75 break-words"><Value text={source} near={label === "Total" ? nearOf("total") : null}>{now}</Value>{differs && <span className="text-soft"> (differs)</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
