import { RULES, wasAccepted } from "./rules.ts";
import type { Outcome, RuleInput, RuleResult } from "./types.ts";

/** Change this whenever a rule changes. Every run stores it. */
export const RULES_VERSION = "5";

const SEVERITY_ORDER = ["critical", "high", "medium"];

/** Runs every rule and returns one decision. Same input, same answer: nothing here reads a clock, a database or an AI. */
export function decide(input: RuleInput): Outcome {
  const results: RuleResult[] = RULES.map((rule) => {
    const finding = rule.check(input);
    const numbers = finding.numbers ?? {};
    const accepted = finding.result === "hold" && rule.canAccept && wasAccepted(input, rule.id, numbers);
    return {
      ruleId: rule.id,
      name: rule.name,
      severity: rule.severity,
      owner: finding.owner ?? rule.owner,
      result: accepted ? "accepted" : finding.result,
      sentence: finding.sentence,
      numbers,
      evidence: finding.evidence ?? null,
    };
  });
  const mostSerious = (result: RuleResult["result"]) =>
    results
      .filter((r) => r.result === result)
      .sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity))[0];

  const rejected = mostSerious("reject");
  if (rejected) return { decision: "REJECT", sentence: `Rejected. ${rejected.sentence}`, results, question: null };

  // A check that could not run is never treated as a pass.
  const held = mostSerious("hold") ?? mostSerious("skipped");
  if (held) return { decision: "HOLD", sentence: `Held. ${held.sentence}`, results, question: held };

  const exceptions = results.filter((r) => r.result === "accepted").length;
  const balance = results.find((r) => r.ruleId === "po-balance")!;
  const how = exceptions ? `${exceptions === 1 ? "One exception was" : `${exceptions} exceptions were`} accepted by a person.` : "All checks passed.";
  return { decision: "APPROVE", sentence: `Approved, ready to pay. ${how} ${balance.sentence}`, results, question: null };
}
