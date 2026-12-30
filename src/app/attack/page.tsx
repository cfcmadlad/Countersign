import { attackTargets } from "@/lib/db/attack-targets";
import { RULES } from "@/lib/rules/rules";
import { currentWorkspace } from "@/lib/server/workspace";
import { db, today } from "@/lib/server/tools";
import { AttackScreen } from "./attack-screen";

export const metadata = { title: "Rob this company | Countersign" };

export default async function AttackPage() {
  const targets = await attackTargets(db(), await currentWorkspace(), today());
  return (
    <main className="page pt-5 pb-10">
      <h1 className="text-3xl leading-tight font-semibold tracking-tight">Rob this company</h1>
      <p className="mt-1 mb-4 text-soft">Sends 5,000 dishonest invoices for one order through the same 16 rules, in this browser. Nothing is saved.</p>
      <AttackScreen targets={targets} ruleNames={Object.fromEntries(RULES.map((rule) => [rule.id, rule.name]))} />
    </main>
  );
}
