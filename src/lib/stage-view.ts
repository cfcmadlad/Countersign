import type { State } from "../components/icons.tsx";
import type { RunView } from "./db/get-run.ts";
import { SAVED_READING } from "./reader/types.ts";
import { STAGE_RULES, STAGES, type StageId } from "./pipeline/stages.ts";
import { tagFor } from "./rules/reason.ts";

export type StageView = { id: StageId; name: string; state: State; /** The state in words, for screen readers. */ word: string; /** One short line under the name. */ line: string };
type Run = Pick<RunView, "status" | "decision" | "isSample" | "assignedRole" | "stages" | "rules" | "currency" | "pageCount">;

const WORDS: Partial<Record<State, string>> = { hold: "On hold", rejected: "Rejected", done: "Done", running: "Running", stopped: "Stopped", todo: "Not started" };
export const seconds = (ms: number) => (ms < 100 ? "< 0.1 s" : `${(ms / 1000).toFixed(1)} s`);
export const isProblem = ({ result }: { result: string }) => result === "hold" || result === "reject";

/** Whether the AI did not answer, and the saved reading of this sample was used. */
export const usedSavedReading = ({ stages }: Pick<RunView, "stages">) => (stages.find((s) => s.stage === "read")?.outputs as { model?: string } | null)?.model === SAVED_READING;

/** The nine stages as the strip shows them. There are always nine, so nothing moves when a result arrives. */
export function stageViews(run: Run): StageView[] {
  return STAGES.map(({ id, name }) => {
    const show = (state: State, line = "", word = WORDS[state]!): StageView => ({ id, name, state, word, line });
    const stage = run.stages.find((s) => s.stage === id);
    const rules = run.rules.filter((rule) => STAGE_RULES[id]?.includes(rule.ruleId));
    const working = run.status === "running";

    if (stage?.status === "failed") return show("stopped", "Stopped");
    if (stage?.status === "running") return show("running", id === "read" && run.pageCount ? `${run.pageCount} ${run.pageCount === 1 ? "page" : "pages"}` : "");
    if (!working && rules.length) {
      const problems = rules.filter(isProblem);
      if (problems.length === 0) {
        const passed = rules.filter((rule) => rule.result !== "skipped").length;
        return show("done", `${passed} of ${rules.length}`);
      }
      const line = problems.length === 1 ? tagFor(problems[0]!, run.currency) : `${problems.length} problems`;
      return show(problems.some((rule) => rule.result === "reject") ? "rejected" : "hold", line);
    }
    if (!stage && !(run.isSample && (id === "decide" || id === "act"))) return working || run.status === "failed" ? show("todo") : show("todo", "Not needed", "Not needed");
    const [decided, recorded] = { APPROVE: ["Approve", "Ready to pay"], HOLD: ["Hold", run.assignedRole === "manager" ? "Manager" : "AP clerk"], REJECT: ["Reject", "Closed"] }[run.decision ?? "HOLD"];
    if (id === "decide" && !working) return show("done", decided);
    if (id === "act" && !working) return show("done", recorded);
    // An exact copy of an approved file ends here, before anything is read.
    if (id === "receive" && run.status === "done" && run.decision === "REJECT" && run.stages.length === 1) return show("rejected", "Same file");
    if (id === "inspect" && run.rules.some((rule) => rule.ruleId === "hidden-text" && isProblem(rule))) return show("done", "Hidden text");
    if (id === "read" && usedSavedReading(run)) return show("done", "Saved reading");
    return show("done", stage?.finishedAt ? seconds(stage.finishedAt.getTime() - stage.startedAt.getTime()) : "");
  });
}
