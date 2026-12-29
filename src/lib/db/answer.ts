import { z } from "zod";
import { PublicError } from "../errors.ts";
import type { ExtractedInvoice } from "../reader/types.ts";
import { KEY_FIELDS, toFacts } from "../rules/facts.ts";
import { RULES } from "../rules/rules.ts";
import type { Numbers, Role } from "../rules/types.ts";
import type { Db, Transaction } from "./client.ts";
import { saveFields } from "./save-invoice.ts";

export const ROLE_NAMES = { clerk: "AP clerk", manager: "Finance manager" } satisfies Record<Role, string>;

type KeyField = keyof typeof KEY_FIELDS;

/** The details a clerk may type in. A misread bank account is left out, because only a manager may accept another account. */
export const CORRECTABLE = (Object.keys(KEY_FIELDS) as KeyField[]).filter((key) => key !== "bankAccountNumber");

export const answerSchema = z.object({
  reason: z.string().trim().min(3, "Please write a short reason.").max(500, "Please keep the reason under 500 characters."),
  answer: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("accept") }),
    z.object({ kind: z.literal("decline") }),
    z.object({ kind: z.literal("choose"), id: z.number().int() }),
    z.object({ kind: z.literal("correct"), values: z.partialRecord(z.enum(CORRECTABLE), z.string().trim().max(100)) }),
  ]),
});
export type Answer = z.infer<typeof answerSchema>;

/** Which answers a question allows. A missing fact can be supplied but never accepted, and a check that could not run cannot be waved through. */
export function allowedAnswers(ruleId: string, result: string, numbers: Numbers): Answer["answer"]["kind"][] {
  const rule = RULES.find((r) => r.id === ruleId);
  const kinds: Answer["answer"]["kind"][] = [];
  if (result === "hold") {
    if (rule?.canAccept) kinds.push("accept");
    if (ruleId === "vendor" || ruleId === "po-found") kinds.push("choose");
    if (fieldsAsked(numbers).length) kinds.push("correct");
  }
  return [...kinds, "decline"];
}

/** The fields a "missing" or "unclear" question is about. */
export function fieldsAsked(numbers: Numbers): KeyField[] {
  const labels = String(numbers.missing ?? numbers.unclear ?? "").split(", ");
  return CORRECTABLE.filter((key) => labels.includes(KEY_FIELDS[key]));
}

type Asker = { runId: string; workspaceId: string; role: Role };

/**
 * Saves a person's answer. Declining ends the run as rejected. Any other answer returns the attempt number to
 * continue with, and the caller runs the pipeline, which makes every check again.
 */
export async function answerReview(sql: Db, { runId, workspaceId, role }: Asker, reviewId: number, { answer, reason }: Answer): Promise<number | null> {
  return sql.begin(async (tx) => {
    // The run is locked, so two answers sent at once cannot both count.
    const [run] = await tx<{ attempt: number; vendorId: number | null }[]>`
      select attempt, vendor_id from runs where id = ${runId} and workspace_id = ${workspaceId} and status = 'waiting' for update`;
    const [review] = await tx<{ ruleId: string; assignedRole: Role; numbers: Numbers; result: string }[]>`
      select v.rule_id, v.assigned_role, v.numbers, d.result from reviews v
      join rule_results d on d.run_id = v.run_id and d.attempt = v.attempt and d.rule_id = v.rule_id
      where v.id = ${reviewId} and v.run_id = ${runId} and v.answered_at is null`;
    if (!run || !review) throw new PublicError("This question was already answered. Reload the page to see where it stands.");
    if (review.assignedRole !== role) throw new PublicError(`Only the ${ROLE_NAMES[review.assignedRole]} can answer this question.`);
    if (!allowedAnswers(review.ruleId, review.result, review.numbers).includes(answer.kind)) throw new PublicError("This question cannot be answered that way.");

    let action = "Declined";
    if (answer.kind === "accept") action = `Accepted: ${RULES.find((r) => r.id === review.ruleId)!.name}`;
    if (answer.kind === "choose") action = await choose(tx, runId, review.ruleId, answer.id, run.vendorId);
    if (answer.kind === "correct") action = await correct(tx, runId, fieldsAsked(review.numbers), answer.values);

    const actor = ROLE_NAMES[role];
    await tx`
      update reviews set answer = ${answer.kind}, given = ${tx.json(answer)}, reason = ${reason}, answered_by = ${actor}, answered_at = now()
      where id = ${reviewId}`;
    await tx`insert into audit_events ${tx({ runId, actor, action, reason })}`;
    if (answer.kind === "decline") {
      await reject(tx, runId, `Rejected. The ${role === "manager" ? "finance manager" : "AP clerk"} declined it: ${reason}`);
      return null;
    }
    return reopen(tx, runId);
  });
}

/**
 * A finance manager says that a rejected invoice is not a copy. This clears the duplicate check against that
 * one earlier invoice only, and reopens the run. The caller then makes every check again.
 */
export async function clearRejectedCopy(sql: Db, { runId, workspaceId, role }: Asker, reason: string): Promise<number> {
  return sql.begin(async (tx) => {
    if (role !== "manager") throw new PublicError("Only the Finance manager can reopen a rejected copy.");
    const [found] = await tx<{ attempt: number; sentence: string; numbers: Numbers }[]>`
      select r.attempt, d.sentence, d.numbers from runs r
      join rule_results d on d.run_id = r.id and d.attempt = r.attempt and d.rule_id = 'duplicate' and d.result = 'reject'
      where r.id = ${runId} and r.workspace_id = ${workspaceId} and r.status = 'done' and r.decision = 'REJECT' for update of r`;
    if (!found) throw new PublicError("Only an invoice rejected as a copy can be reopened.");
    const actor = ROLE_NAMES[role];
    await tx`insert into reviews ${tx({
      runId, attempt: found.attempt, ruleId: "duplicate", assignedRole: role, question: found.sentence,
      numbers: tx.json(found.numbers), answer: "accept", reason, answeredBy: actor, answeredAt: new Date(),
    })}`;
    await tx`insert into audit_events ${tx({ runId, actor, action: `Not a copy of ${found.numbers.earlierInvoice ?? "the earlier invoice"}`, reason })}`;
    return reopen(tx, runId);
  });
}

/** Links the vendor or order a person picked. An order must be open and belong to the vendor. */
async function choose(tx: Transaction, runId: string, ruleId: string, id: number, vendorId: number | null) {
  if (ruleId === "vendor") {
    const [vendor] = await tx<{ name: string }[]>`select name from vendors where id = ${id}`;
    if (!vendor) throw new PublicError("Choose a vendor from the list.");
    await tx`update runs set vendor_id = ${id}, vendor_matched_by = 'person' where id = ${runId}`;
    await tx`update invoices set vendor_id = ${id} where run_id = ${runId}`;
    return `Chose ${vendor.name}`;
  }
  const [order] = await tx<{ number: string }[]>`select number from purchase_orders where id = ${id} and vendor_id = ${vendorId} and status = 'open'`;
  if (!order) throw new PublicError("Choose an order from the list.");
  await tx`update runs set po_id = ${id}, po_matched_by = 'person' where id = ${runId}`;
  return `Chose ${order.number}`;
}

/** Stores what a person typed for the fields that were asked about, and nothing else. */
async function correct(tx: Transaction, runId: string, asked: KeyField[], values: Partial<Record<KeyField, string>>) {
  const [saved] = await tx<{ fields: ExtractedInvoice }[]>`select fields from invoices where run_id = ${runId}`;
  const fields = { ...saved!.fields };
  const changes: string[] = [];
  for (const key of asked) {
    const typed = values[key];
    const before = fields[key].value;
    if (typed && typed !== before) changes.push(`${KEY_FIELDS[key]} ${typed} (was ${before ?? "empty"})`);
    fields[key] = { ...fields[key], value: typed || before, unclear: false };
  }
  // Every asked field was compared with the page, including a bank account that nobody may change here.
  fields.bankAccountNumber = { ...fields.bankAccountNumber, unclear: false };

  const facts = toFacts(fields);
  const read = {
    invoiceNumber: facts.number, invoiceDate: facts.date, currency: facts.currency, taxableValue: facts.taxable, total: facts.total,
    vendorTaxId: facts.vendorTaxId, poReference: facts.poReference,
  };
  const unusable = asked.filter((key) => key in read && read[key as keyof typeof read] === null);
  if (unusable.length) {
    throw new PublicError(`Please check: ${unusable.map((key) => KEY_FIELDS[key]).join(", ")}. Dates look like 2026-12-28, amounts like 236000.00, currencies like INR.`);
  }
  await saveFields(tx, runId, fields);
  return changes.length ? `Typed in ${changes.join(", ")}` : "Confirmed what was read";
}

async function lastStageAttempt(tx: Transaction, runId: string) {
  const [last] = await tx<{ attempt: number }[]>`select coalesce(max(attempt), 0) as attempt from run_stages where run_id = ${runId}`;
  return last!.attempt;
}

async function reopen(tx: Transaction, runId: string) {
  await tx`update runs set status = 'running', assigned_role = null, finished_at = null where id = ${runId}`;
  return (await lastStageAttempt(tx, runId)) + 1;
}

async function reject(tx: Transaction, runId: string, sentence: string) {
  await tx`update runs set status = 'done', decision = 'REJECT', sentence = ${sentence}, assigned_role = null, finished_at = now() where id = ${runId}`;
  const attempt = (await lastStageAttempt(tx, runId)) + 1;
  const stage = { runId, attempt, status: "done", startedAt: new Date(), finishedAt: new Date(), inputs: tx.json({ answeredBy: "A person" }) };
  await tx`insert into run_stages ${tx([
    { ...stage, stage: "decide", summary: sentence },
    { ...stage, stage: "act", summary: "Closed. Nothing will be paid." },
  ])}`;
}
