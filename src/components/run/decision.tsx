import { setRole } from "@/app/actions";
import { StateIcon } from "@/components/icons";
import { RetryButton } from "@/components/retry-button";
import { Button } from "@/components/ui/button";
import { allowedAnswers, fieldsAsked, ROLE_NAMES } from "@/lib/db/answer";
import type { RunView } from "@/lib/db/get-run";
import { STAGE_RULES } from "@/lib/pipeline/stages";
import { KEY_FIELDS } from "@/lib/rules/facts";
import { formatMoney } from "@/lib/rules/money";
import { reasonFor } from "@/lib/rules/reason";
import type { Role } from "@/lib/rules/types";
import { isProblem } from "@/lib/stage-view";
import { AnswerArea, AnswerForm } from "./answer-form";
import { Evidence, Heading, Issue } from "./evidence";
import { OrderSum } from "./order-sum";

const ACCEPT: Record<string, string> = { "bank-details": "Confirm account", "hidden-text": "Accept hidden text", duplicate: "Not a duplicate" };

/** What was decided or has to be decided, what it is based on, and the two answers. */
export function DecisionTab({ run, role, canRetry }: { run: RunView; role: Role; canRetry: boolean }) {
  if (run.status === "failed" || run.stalled) {
    return (
      <>
        <Heading>{run.stalled ? "Processing stopped before it finished" : "Processing stopped"}</Heading>
        {run.sentence && <p>{run.sentence}</p>}
        {canRetry && <RetryButton runId={run.id} />}
      </>
    );
  }
  if (run.status === "running") return <p className="text-soft">No decision yet.</p>;
  if (run.decision === "APPROVE") return <Approved run={run} />;

  const { review } = run;
  const rejectedCopy = run.decision === "REJECT" && run.rule?.ruleId === "duplicate";
  const person = run.decision === "REJECT" && !run.rule ? run.events.findLast((event) => event.action === "Declined") : null;
  const ruleId = run.rule?.ruleId;
  if (!ruleId) {
    return person
      ? <><Heading>Rejected by the {person.actor}</Heading><Issue>{person.reason}</Issue><Others run={run} shown={[]} /></>
      : <><Heading>Rejected</Heading><p>{run.sentence?.replace(/^Rejected\. /, "")}</p></>;
  }

  // Hidden text and a changed bank account belong together, so both are shown before either is answered.
  const shown = ruleId === "hidden-text" && run.rules.some((rule) => rule.ruleId === "bank-details" && isProblem(rule)) ? ["bank-details", "hidden-text"] : [ruleId];
  const evidence = (
    <>
      {ruleId === "po-balance" ? <Balance run={run} /> : shown.map((id) => <Evidence key={id} ruleId={id} run={run} />)}
      <Others run={run} shown={shown} />
    </>
  );
  if (run.isSample) return <>{evidence}<p className="text-soft">Sample invoice, read only.</p></>;
  if (!review && !rejectedCopy) return evidence;

  const asked = review ? run.assignedRole! : "manager";
  if (role !== asked) {
    return (
      <>
        {evidence}
        <AnswerArea>
          <form action={setRole} className="flex flex-wrap items-center justify-between gap-3">
            <p>{review ? `Needs the ${ROLE_NAMES[asked]}.` : "Rejected as a duplicate. A Finance manager can reopen it if this was a separate delivery."}</p>
            <Button type="submit" size="decision" name="role" value={asked} className="max-sm:w-full sm:px-5">View as {ROLE_NAMES[asked]}</Button>
          </form>
        </AnswerArea>
      </>
    );
  }
  if (!review) {
    return (
      <AnswerForm url={`/api/runs/${run.id}/not-a-copy`} kinds={["accept"]} acceptLabel="Not a duplicate">
        {evidence}
        <p>Rejected as a duplicate. A Finance manager can reopen it if this was a separate delivery.</p>
      </AnswerForm>
    );
  }

  const { numbers } = review;
  const kinds = allowedAnswers(review.ruleId, review.result, numbers);
  const overLimit = ruleId === "po-balance" && Number(numbers.newTotal) > Number(numbers.limit);
  const extra = Number(numbers.limit) - Number(numbers.poValue);
  const bankHint = shown.includes("bank-details");
  return (
    <AnswerForm
      key={review.id}
      url={`/api/runs/${run.id}/answer`}
      reviewId={review.id}
      kinds={kinds}
      acceptLabel={ruleId === "po-balance" ? (overLimit ? "Approve over limit" : "Approve higher prices") : (ACCEPT[ruleId] ?? "Accept")}
      rule={overLimit ? (extra > 0 ? `more than ${formatMoney(extra, String(numbers.currency))} over needs a manager` : "any amount over needs a manager") : null}
      hint={bankHint ? "Who you spoke to, and when" : undefined}
      orders={run.orderChoices.map(({ id, number, score, for: pro, against, lines, currency }) => ({
        id, number, score, for: pro, against, items: lines.map((l) => `${l.quantity} × ${l.description} at ${formatMoney(l.unitPriceMinor, currency)}`).join(", "),
      }))}
      vendors={run.vendorChoices}
      fields={kinds.includes("correct") ? fieldsAsked(numbers).map((key) => ({ key, label: KEY_FIELDS[key], value: run.fields?.[key].value ?? "" })) : []}
    >
      {evidence}
      {kinds.length === 1 && <p>Can&apos;t be approved without the missing details. Reject it, or ask the vendor for a new invoice.</p>}
    </AnswerForm>
  );
}

/** The order and what this invoice adds to it. */
function Balance({ run, approved = false }: { run: RunView; approved?: boolean }) {
  const rule = run.rules.find((r) => r.ruleId === "po-balance");
  if (!rule || !run.orderUse || typeof rule.numbers.thisInvoice !== "number") return rule ? <><Heading>{rule.name}</Heading><p>{rule.sentence}</p></> : null;
  const { thisInvoice, limit, newTotal, poValue } = rule.numbers;
  return (
    <>
      <OrderSum order={run.orderUse} runId={run.id} amount={thisInvoice} source={run.fields?.taxableValue.source ?? null} approved={approved} limit={typeof limit === "number" ? limit : null} />
      {isProblem(rule) && Number(newTotal) <= Number(poValue) && <p>{rule.sentence}</p>}
    </>
  );
}

/** The problems that are not explained above, one line each. */
function Others({ run, shown }: { run: RunView; shown: string[] }) {
  return run.rules.filter((rule) => isProblem(rule) && !shown.includes(rule.ruleId)).map((rule) => {
    const units = /The invoice bills (\S+) of "(.+?)", but (\S+) were ordered(?: and (\S+) are already)?/.exec(rule.sentence);
    const reason = reasonFor(rule, run.currency);
    if (rule.ruleId === "items-match" && units && /more units/.test(reason)) {
      const number = (text = "0") => Number(text.replace(/,/g, ""));
      const billed = Number((number(units[1]) + number(units[4])).toFixed(3));
      return <Issue key={rule.ruleId}>Also {units[2]}: {billed} billed, {units[3]} ordered.</Issue>;
    }
    return <Issue key={rule.ruleId}>Also: {reason}</Issue>;
  });
}

function Approved({ run }: { run: RunView }) {
  const passed = run.rules.filter((rule) => rule.result === "pass").length;
  const clean = (id: string) => run.rules.some((rule) => rule.ruleId === id && rule.result === "pass");
  const line = run.fields?.lineItems.length === 1 ? run.fields.lineItems[0] : null;
  const price = Number(line?.unitPrice.value?.replace(/,/g, ""));
  const items = line?.quantity.value && price && run.currency
    ? `${line.quantity.value} ${line.quantity.value === "1" ? "unit" : "units"} at ${formatMoney(Math.round(price * 100), run.currency)} match the order.`
    : `${run.fields?.lineItems.length ?? 0} lines match the order.`;
  const groups: [string, string[], string][] = [
    ["Amounts", STAGE_RULES.validate!, "Lines, tax and total add up."],
    ["Vendor", STAGE_RULES.vendor!, `Approved vendor.${/valid/.test(run.rules.find((r) => r.ruleId === "gstin")?.sentence ?? "") ? " GSTIN is valid." : ""}`],
    ["Order", STAGE_RULES.match!, clean("items-match") ? items : ""],
    ["Risk", STAGE_RULES.risk!, [clean("bank-details") && "Same bank account.", clean("duplicate") && "No duplicate.", clean("hidden-text") && "No hidden text."].filter(Boolean).join(" ")],
  ];
  return (
    <>
      <Balance run={run} approved />
      <h2 className="mt-1 flex items-center gap-2.5 text-lg leading-snug font-semibold">{passed} of {run.rules.length} checks passed</h2>
      <dl className="-mt-1">
        {groups.map(([name, ids, text]) => {
          const special = run.rules.filter((rule) => ids.includes(rule.ruleId) && (rule.result === "note" || rule.result === "accepted")).map((rule) => (rule.result === "accepted" ? `Accepted: ${reasonFor(rule, run.currency)}.` : rule.sentence));
          return <div key={name} className="grid grid-cols-[6.9rem_1fr] border-t border-line py-2"><dt className="font-semibold">{name}</dt><dd className="min-w-0 break-words text-soft">{[text, ...special].filter(Boolean).join(" ")}</dd></div>;
        })}
      </dl>
      {run.isSample && <p className="mt-auto text-soft">Sample invoice, read only.</p>}
    </>
  );
}

export const NoFile = () => <p className="flex items-center gap-3 p-6 text-soft"><StateIcon of="todo" className="size-5.5" />No PDF. This sample invoice was entered as data.</p>;
