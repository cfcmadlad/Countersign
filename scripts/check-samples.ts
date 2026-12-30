// Sends every sample twice to the live link, each time as a new visitor, and compares the decisions with the expected ones.
//   npm run check:samples                  about two minutes and 16 AI calls. Exit code 1 when a decision differs
import { chromium } from "@playwright/test";
import { practiceSet } from "../evaluation/practice-set.ts";
import { SAMPLES } from "../src/lib/samples.ts";

const site = process.env.LIVE_URL ?? "https://invoice-desk-delta.vercel.app";
const WORDS = { APPROVE: "Approved", HOLD: "On hold", REJECT: "Rejected" };
const jobs = [1, 2].flatMap((round) => SAMPLES.map((sample) => ({ ...sample, round })));
const browser = await chromium.launch({ channel: "msedge" });
let failed = false;

async function send({ file, title, round }: (typeof jobs)[number]) {
  const expected = WORDS[practiceSet.find((item) => `${item.file}.pdf` === file)!.expected.decision];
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
    const decision = await band.getByText(/^(Approved|On hold|Rejected|Stopped)$/).textContent();
    const reason = await page.getByRole("heading", { level: 1 }).textContent();
    const times = (await band.getByText(/^(Reading|Checks) [\d.]+ s$/).allTextContents()).join(", ");
    failed ||= decision !== expected;
    console.log(`${decision === expected ? "ok    " : "DIFFERS"} ${title} (${round}): ${decision}. ${reason}. ${times}. In the browser ${seconds.toFixed(1)} s`);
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
process.exitCode = failed ? 1 : 0;
