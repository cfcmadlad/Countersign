// Sends every sample twice to the live link, each time as a new visitor, and compares the decision, the rule that decided and the
// person asked with the expected ones. Needs DATABASE_URL, to read the rule.
//   npm run check:samples                  about two minutes and 16 AI calls. Exit code 1 when a decision differs
import { existsSync } from "node:fs";
import { chromium } from "@playwright/test";
import { practiceSet } from "../evaluation/practice-set.ts";
import { connect } from "../src/lib/db/client.ts";
import { SAVED_READING } from "../src/lib/reader/types.ts";
import { SAMPLES } from "../src/lib/samples.ts";

const site = process.env.LIVE_URL ?? "https://invoice-desk-delta.vercel.app";
const WORDS = { APPROVE: "Approved", HOLD: "On hold", REJECT: "Rejected" };
const RULES: Record<string, string> = { "overrun.pdf": "po-balance", "copy.pdf": "duplicate", "fraud.pdf": "hidden-text", "poor-scan.pdf": "po-found" };
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const sql = connect(process.env.DATABASE_URL!, 2);
const jobs = [1, 2].flatMap((round) => SAMPLES.map((sample) => ({ ...sample, round })));
const browser = await chromium.launch({ channel: "msedge" });
let failed = false;

async function send({ file, title, round }: (typeof jobs)[number]) {
  const { decision: right, askedOf } = practiceSet.find((item) => `${item.file}.pdf` === file)!.expected;
  const expected = [WORDS[right], RULES[file] ?? "no rule", askedOf ?? "nobody"].join(", ");
  const context = await browser.newContext({ baseURL: site }); // no cookies, so a new visitor
  const page = await context.newPage();
  const start = performance.now();
  try {
    await page.goto("/");
    await page.getByRole("button", { name: title }).click();
    await page.waitForURL("**/runs/*");
    const band = page.locator("[data-band]");
    await band.getByText(/^(Approved|On hold|Rejected|Stopped)$/).waitFor({ timeout: 90_000 });
    const seconds = (performance.now() - start) / 1000;
    const word = await band.getByText(/^(Approved|On hold|Rejected|Stopped)$/).textContent();
    const [row] = await sql<{ model: string | null; role: string | null; rule: string | null }[]>`
      select r.model, r.assigned_role as role, coalesce(
        (select rule_id from reviews where run_id = r.id and answered_at is null limit 1),
        (select rule_id from rule_results where run_id = r.id and attempt = r.attempt and result = 'reject' order by position limit 1)) as rule
      from runs r where r.id = ${page.url().split("/").at(-1)!}`;
    const decision = [word, row!.rule ?? "no rule", row!.role ?? "nobody"].join(", ");
    const reason = await page.getByRole("heading", { level: 1 }).textContent();
    const times = (await band.getByText(/^(Reading|Checks) [\d.]+ s$/).allTextContents()).join(", ");
    failed ||= decision !== expected;
    console.log(`${decision === expected ? "ok    " : "DIFFERS"} ${title} (${round}): ${decision}${decision === expected ? "" : `, expected ${expected}`}. ${reason}.${row!.model === SAVED_READING ? " SAVED READING, the AI did not answer." : ""} ${times}. In the browser ${seconds.toFixed(1)} s`);
  } catch (error) {
    failed = true;
    console.log(`FAILED ${title} (${round}): ${error instanceof Error ? error.message.split("\n")[0] : error}`);
  }
  await context.close();
}

// Two at a time: the free AI plan allows 15 requests a minute.
await Promise.all([0, 1].map(async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) await send(job);
}));
await browser.close();
await sql.end();
process.exitCode = failed ? 1 : 0;
