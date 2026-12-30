import { expect, test } from "vitest";
import { STAGE_RULES, STAGES } from "./pipeline/stages.ts";
import { stageViews } from "./stage-view.ts";

const at = new Date("2026-12-30T10:00:00Z");
const stage = (id: string, status = "done", ms = 600) => ({ stage: id, attempt: 1, status, summary: "", startedAt: at, finishedAt: status === "running" ? null : new Date(at.getTime() + ms), inputs: null, outputs: null });
const rules = (held: Record<string, object> = {}) => Object.values(STAGE_RULES).flat().map((ruleId) => ({ ruleId, name: ruleId, result: "pass", sentence: "", numbers: {}, evidence: null, ...held[ruleId] }));
const view = (run: object) => stageViews({ status: "done", decision: "APPROVE", isSample: false, assignedRole: null, stages: STAGES.map((s) => stage(s.id)), rules: rules(), currency: "INR", pageCount: 1, ...run } as never);
const lines = (run: object) => view(run).map((s) => `${s.state} ${s.line}`.trim());

test("approved", () => {
  expect(lines({})).toEqual(["done 0.6 s", "done 0.6 s", "done 0.6 s", "done 5 of 5", "done 2 of 2", "done 5 of 5", "done 4 of 4", "done Approve", "done Ready to pay"]);
});
test("a saved reading is named in place of a reading time", () => {
  const stages = STAGES.map((s) => ({ ...stage(s.id), outputs: s.id === "read" ? { model: "saved reading" } : null }));
  expect(lines({ stages })[2]).toBe("done Saved reading");
});
test("on hold: the stage with the problem says which", () => {
  const held = { "po-balance": { result: "hold", numbers: { currency: "INR", newTotal: 1010000_00, limit: 1005000_00, poValue: 1000000_00 } } };
  expect(lines({ status: "waiting", decision: "HOLD", assignedRole: "manager", rules: rules(held) }).slice(6)).toEqual(["hold ₹10,000 over", "done Hold", "done Manager"]);
  const two = { "hidden-text": { result: "hold" }, "bank-details": { result: "hold" } };
  expect(lines({ status: "waiting", decision: "HOLD", rules: rules(two) })).toMatchObject({ 1: "done Hidden text", 6: "hold 2 problems" });
});
test("while it reads there are nine stages, and no result before there is one", () => {
  expect(lines({ status: "running", decision: null, rules: [], stages: [stage("receive", "done", 50), stage("inspect"), stage("read", "running")], pageCount: 2 }))
    .toEqual(["done < 0.1 s", "done 0.6 s", "running 2 pages", ...Array(6).fill("todo")]);
});
test("an exact copy stops at the first stage, a failure where it happened", () => {
  expect(lines({ decision: "REJECT", rules: [], stages: [stage("receive")] })).toEqual(["rejected Same file", ...Array(8).fill("todo Not needed")]);
  expect(lines({ status: "failed", decision: null, rules: [], stages: [stage("receive"), stage("inspect"), stage("read", "failed")] })).toMatchObject({ 2: "stopped Stopped", 3: "todo" });
});
