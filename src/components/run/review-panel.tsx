import { setRole } from "@/app/actions";
import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { allowedAnswers, fieldsAsked, ROLE_NAMES } from "@/lib/db/answer";
import type { RunView } from "@/lib/db/get-run";
import { draftEmail } from "@/lib/email-draft";
import { KEY_FIELDS } from "@/lib/rules/facts";
import { formatMoney } from "@/lib/rules/money";
import type { Role } from "@/lib/rules/types";
import { AnswerForm } from "./answer-form";
import { Evidence, hasEvidence } from "./evidence";

const ACCEPT_LABELS: Record<string, string> = {
  "bank-details": "I called the vendor. Use this account",
  duplicate: "It is not a copy. Continue",
  "po-balance": "Accept the overrun",
  "unclear-fields": "I compared it. Continue",
};

/** The question, the evidence and the ways to answer it. */
export function ReviewPanel({ run, role }: { run: RunView; role: Role }) {
  const { review } = run;
  // A manager can reopen an invoice that was rejected as a copy. An exact copy of an approved file has no such rule result.
  const rejectedCopy = run.status === "done" && run.decision === "REJECT" && run.rules.some((r) => r.ruleId === "duplicate" && r.result === "reject");
  if (!review && !rejectedCopy) return null;
  const ruleId = review?.ruleId ?? "duplicate";
  // Nobody can answer the sample history, so without evidence there would be nothing here.
  if (run.isSample && !hasEvidence(ruleId, run)) return null;
  const asked = review ? run.assignedRole! : "manager";
  const others = run.rules.filter((r) => r.ruleId !== ruleId && r.result === "hold");
  const email = review && run.vendorEmail
    ? draftEmail({ ruleId, sentence: review.question, numbers: review.numbers, invoiceNumber: run.fields?.invoiceNumber.value ?? null, vendorEmail: run.vendorEmail, companyName: run.companyName })
    : null;

  return (
    <section aria-label="Review" className="mt-6 rounded-xl border border-amber-300 bg-white p-6">
      <h2 className="text-lg font-semibold">{review ? `Question for the ${ROLE_NAMES[asked]}` : "Is it really a copy?"}</h2>
      {!review && <p className="mt-1 text-slate-700">Compare the two. If this is a separate delivery, a Finance manager can reopen it. That clears only this comparison, and every other check runs again.</p>}
      <div className="mt-5 empty:hidden"><Evidence ruleId={ruleId} run={run} /></div>
      {/* Hidden text and a changed bank account are one story, so both are shown before either is answered. */}
      {ruleId === "hidden-text" && others.some((r) => r.ruleId === "bank-details") && <div className="mt-5 empty:hidden"><Evidence ruleId="bank-details" run={run} /></div>}

      <div className="mt-6 border-t border-slate-200 pt-5">
        {run.isSample ? (
          <p className="text-slate-700">This is shared sample history, so it cannot be answered. Upload an invoice to try it yourself.</p>
        ) : role !== asked ? (
          <form action={setRole} className="flex flex-wrap items-center gap-3">
            <p>Only the {ROLE_NAMES[asked]} can answer this.</p>
            <Button type="submit" variant="outline" name="role" value={asked}>Switch to {ROLE_NAMES[asked]} (demo)</Button>
          </form>
        ) : review ? (
          <Answer run={run} review={review} />
        ) : (
          <AnswerForm url={`/api/runs/${run.id}/not-a-copy`} kinds={["accept"]} mainLabel="It is not a copy. Reopen" />
        )}
      </div>

      {others.length > 0 && (
        <div className="mt-6 border-t border-slate-200 pt-5 text-sm">
          <h3 className="font-medium">Also found, and asked about next if it still applies</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-700">{others.map((r) => <li key={r.ruleId}>{r.sentence}</li>)}</ul>
        </div>
      )}
      {email && !run.isSample && (
        <details className="mt-6 border-t border-slate-200 pt-5 text-sm">
          <summary className="cursor-pointer font-medium text-blue-700">Draft email to the vendor</summary>
          <p className="mt-2 text-slate-600">Copy it into your own mail. Countersign never sends anything.</p>
          <pre className="my-3 rounded-lg bg-slate-50 p-4 font-sans whitespace-pre-wrap">{email}</pre>
          <CopyButton text={email} />
        </details>
      )}
    </section>
  );
}

function Answer({ run, review }: { run: RunView; review: NonNullable<RunView["review"]> }) {
  const kinds = allowedAnswers(review.ruleId, review.result, review.numbers);
  const mainLabel = kinds.includes("correct") ? "Save and continue" : kinds.includes("choose") ? "Use this and continue" : (ACCEPT_LABELS[review.ruleId] ?? "Accept and continue");
  return (
    <>
      {kinds.length === 1 && <p className="mb-4 text-slate-700">This cannot be accepted, because a needed fact is missing. It can only be declined, or sent again with the fact in it.</p>}
      <AnswerForm
        key={review.id}
        url={`/api/runs/${run.id}/answer`}
        reviewId={review.id}
        kinds={kinds}
        mainLabel={mainLabel}
        orders={run.orderChoices.map(({ id, number, score, for: pro, against, lines, currency }) => ({
          id, number, score, for: pro, against, items: lines.map((l) => `${l.quantity} × ${l.description} at ${formatMoney(l.unitPriceMinor, currency)}`).join(", "),
        }))}
        vendors={run.vendorChoices}
        fields={kinds.includes("correct") ? fieldsAsked(review.numbers).map((key) => ({ key, label: KEY_FIELDS[key], value: run.fields?.[key].value ?? "" })) : []}
      />
    </>
  );
}
