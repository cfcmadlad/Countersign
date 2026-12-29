import type { Numbers } from "../rules/types.ts";
import type { Db } from "./client.ts";

/**
 * A finance manager says that a rejected invoice is not a copy. This clears the duplicate check against that
 * one earlier invoice only, and reopens the run. The caller then runs decideRun, which makes every check again.
 */
export async function clearRejectedCopy(sql: Db, runId: string, manager: string, reason: string) {
  await sql.begin(async (tx) => {
    const [found] = await tx<{ attempt: number; sentence: string; numbers: Numbers }[]>`
      select r.attempt, d.sentence, d.numbers from runs r
      join rule_results d on d.run_id = r.id and d.attempt = r.attempt and d.rule_id = 'duplicate' and d.result = 'reject'
      where r.id = ${runId} and r.status = 'done' for update of r`;
    if (!found) throw new Error("Only an invoice rejected as a copy can be reopened.");
    await tx`insert into reviews ${tx({
      runId, attempt: found.attempt, ruleId: "duplicate", assignedRole: "manager", question: found.sentence,
      numbers: tx.json(found.numbers), answer: "accept", reason, answeredBy: manager, answeredAt: new Date(),
    })}`;
    await tx`update runs set status = 'running', finished_at = null where id = ${runId}`;
    await tx`insert into audit_events ${tx({
      runId, actor: manager, action: `Not a copy of ${found.numbers.earlierInvoice ?? "the earlier invoice"}`, reason,
    })}`;
  });
}
