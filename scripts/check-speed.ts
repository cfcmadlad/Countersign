// Checks the speed limits in AGENTS.md and exits with code 1 when one is broken.
//   npm run check:speed                    pages, JavaScript and rules
//   npm run check:speed -- --lighthouse    also the page scores on a simulated phone, about a minute
//   npm run check:speed -- --runs          also our own time in the last five live runs. Needs DATABASE_URL
// The limit on database statements is a test, src/lib/pipeline/speed.db.test.ts, so that it also runs on GitHub.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import { gunzipSync } from "node:zlib";
import { connect } from "../src/lib/db/client.ts";
import { decide } from "../src/lib/rules/decide.ts";
import { base } from "../src/lib/rules/test-invoice.ts";

const site = process.env.LIVE_URL ?? "https://invoice-desk-delta.vercel.app";
const wants = (flag: string) => process.argv.includes(flag);
const middle = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]!;

let broken = false;
function report(what: string, value: number, limit: number, unit: string, atLeast = false) {
  const ok = atLeast ? value >= limit : value <= limit;
  broken ||= !ok;
  console.log(`${ok ? "ok    " : "BROKEN"} ${what}: ${Number(value.toFixed(2))} ${unit} (limit ${limit})`);
}

const home = await (await fetch(site)).text();
const samplePage = /\/runs\/[0-9a-f-]{36}/.exec(home)?.[0];
if (!samplePage) throw new Error("The home page lists no invoices.");
const pages = { home: "/", orders: "/orders", run: samplePage };

for (const [name, path] of Object.entries(pages)) {
  const first: number[] = [];
  const whole: number[] = [];
  for (let i = 0; i < 12; i++) {
    const start = performance.now();
    const response = await fetch(site + path, { cache: "no-store" });
    const firstByte = performance.now() - start;
    await response.arrayBuffer();
    if (!response.ok) throw new Error(`${path} answered ${response.status}.`);
    if (i < 2) continue; // these warm the server up
    first.push(firstByte);
    whole.push(performance.now() - start);
  }
  report(`${name}, first byte`, middle(first) / 1000, 0.2, "s");
  report(`${name}, whole reply`, middle(whole) / 1000, 0.4, "s");
}

// "noModule" scripts are only for very old browsers, so they are not counted.
const scripts = [...home.matchAll(/<script\b[^>]*>/g)].map(([tag]) => tag).filter((tag) => !/nomodule/i.test(tag)).flatMap((tag) => /src="([^"]+)"/.exec(tag)?.[1] ?? []);
const { request } = await import("node:https");
const compressedSize = (url: string) =>
  new Promise<number>((resolve, reject) => {
    request(url, { headers: { "accept-encoding": "gzip" } }, (response) => {
      const parts: Buffer[] = [];
      response.on("data", (part: Buffer) => parts.push(part)).on("end", () => {
        const body = Buffer.concat(parts);
        if (response.headers["content-encoding"] === "gzip") gunzipSync(body); // fails if the reply is incomplete
        resolve(body.length);
      });
    }).on("error", reject).end();
  });
const sizes = await Promise.all([...new Set(scripts)].map((src) => compressedSize(new URL(src, site).href)));
report("JavaScript on the home page, compressed", sizes.reduce((a, b) => a + b, 0) / 1024, 160, "KB");

const times = Array.from({ length: 1000 }, () => {
  const start = performance.now();
  decide(base);
  return performance.now() - start;
});
report("All rules on one invoice", middle(times), 1, "ms");

if (wants("--runs")) {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const sql = connect(process.env.DATABASE_URL!, 1);
  // Everything in the first attempt except the AI's own stage.
  const runs = await sql<{ ours: number; reading: number }[]>`
    select extract(epoch from sum(s.finished_at - s.started_at) filter (where stage <> 'read'))::float as ours,
           extract(epoch from sum(s.finished_at - s.started_at) filter (where stage = 'read'))::float as reading
    from run_stages s join runs r on r.id = s.run_id
    where r.workspace_id is not null and r.ai_calls > 0 and r.model is distinct from 'saved reading' and s.attempt = 1 and r.decision is not null
    group by r.id, r.created_at order by r.created_at desc limit 5`;
  await sql.end();
  console.log(`Last ${runs.length} live runs. Ours: ${runs.map((r) => r.ours.toFixed(2)).join(", ")} s. Reading: ${runs.map((r) => r.reading.toFixed(1)).join(", ")} s`);
  report("Our own time per run, middle", middle(runs.map((r) => r.ours)), 1.5, "s");
  report("Our own time per run, slowest", Math.max(...runs.map((r) => r.ours)), 2.5, "s");
}

if (wants("--lighthouse")) {
  const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
  const env = { ...process.env, ...(existsSync(edge) && { CHROME_PATH: edge }) };
  // One at a time, because parallel runs would slow each other down.
  for (const [name, path] of Object.entries(pages)) {
    const args = ["-y", "lighthouse@13", site + path, "--quiet", '--chrome-flags="--headless=new"', "--only-categories=performance", "--output=json"];
    const { stdout } = await promisify(execFile)("npx", args, { env, shell: true, maxBuffer: 50_000_000 });
    report(`Lighthouse, ${name}`, JSON.parse(stdout).categories.performance.score * 100, 90, "points", true);
  }
}
process.exitCode = broken ? 1 : 0;
