// Runs one group of test invoices through the real pipeline and the real AI, on the local test database.
//   npm run evaluate practice | real-tuning | photos | friend | fatura
// Practice and real-tuning are for improving the reading. Every other group is run after the rules and AI instructions are frozen and committed. Each run is kept.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { faturaSet } from "../evaluation/fatura-set.ts";
import { practiceSet } from "../evaluation/practice-set.ts";
import { printSet, type Expected } from "../evaluation/print-set.ts";
import { emptyDatabaseWithHistory, testDatabase } from "../src/lib/db/test-database.ts";
import { inspectPdf } from "../src/lib/pdf/inspect.ts";
import { receive } from "../src/lib/pipeline/receive.ts";
import { runPipeline } from "../src/lib/pipeline/run.ts";
import { geminiReader } from "../src/lib/reader/gemini.ts";
import type { ExtractedField, ExtractedInvoice } from "../src/lib/reader/types.ts";
import { toExtracted } from "../src/lib/seed/invoice.ts";
import type { PrintedInvoice } from "./draw-invoice.ts";
import type { SampleInvoice } from "./draw-sample.ts";

type Values = Record<string, string | null>;
type Item = { file: string; path: string; expected?: Expected; fields?: Values };

const { GEMINI_API_KEY: apiKey, GEMINI_MODEL: model } = process.env;
if (!apiKey || !model) throw new Error("Set GEMINI_API_KEY and GEMINI_MODEL in .env.local.");
const group = process.argv[2] ?? "";
const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();

/** Every field in one flat list. An invoice's items become "line 1 quantity" and so on. */
function flatten(invoice: ExtractedInvoice): Values {
  const { lineItems, ...rest } = invoice;
  const lines = lineItems.flatMap((line, i) => Object.entries(line).map(([key, field]) => [`line ${i + 1} ${key}`, field] as [string, ExtractedField]));
  const values = Object.fromEntries([...Object.entries(rest), ...lines].map(([key, field]) => [key, field.value]));
  return { ...values, items: String(lineItems.length) };
}

function printedValues({ bankAccount, ...invoice }: PrintedInvoice | SampleInvoice): Values {
  const values = flatten(toExtracted({ ...invoice, po: invoice.po ?? "" }));
  return { ...values, poReference: invoice.po, ...(bankAccount && { bankAccountNumber: bankAccount }) };
}

const ours = (folder: string, set: { file: string; invoice: PrintedInvoice | SampleInvoice; expected: Expected }[], rename = (file: string) => file): Item[] =>
  set.map(({ file, invoice, expected }) => ({ file: rename(file), path: `${folder}/${rename(file)}.pdf`, expected, fields: printedValues(invoice) }));

const groups: Record<string, () => Item[]> = {
  practice: () => ours("public/samples", practiceSet),
  photos: () => ours("evaluation/photos", printSet, (file) => file.replace("print", "photo")),
  // The friend's answers stay sealed until after this run, so there is nothing to compare with yet.
  friend: () => [1, 2, 3, 4, 5, 6].map((n) => ({ file: `friend-${n}`, path: `evaluation/friend/friend-${n}.pdf` })),
  fatura: () => faturaSet.map(({ file, fields }) => ({ file, path: `evaluation/fatura/${file}.pdf`, fields })),
};
/** The answers typed from the pictures of the real invoices. Their only tax is Portuguese VAT, which is our "other tax". */
type RealAnswer = {
  invoiceNumber: string; date: string; supplierTaxId: string; currency: string; netAmount: number; vat: number; total: number;
  lines: { description: string; quantity: number | null; unitPrice: number | null; amount: number }[];
};
async function realInvoices(): Promise<Item[]> {
  const answers = JSON.parse(await readFile("evaluation/real-tuning/answers.json", "utf8")) as Record<string, RealAnswer>;
  const text = (n: number | null) => n?.toFixed(2) ?? null;
  return Object.entries(answers).map(([file, a]) => ({
    file, path: `evaluation/real-tuning/${file}`,
    fields: {
      invoiceNumber: a.invoiceNumber, invoiceDate: a.date, vendorTaxId: a.supplierTaxId, currency: a.currency,
      taxableValue: text(a.netAmount), otherTax: text(a.vat), total: text(a.total), items: String(a.lines.length),
      ...Object.fromEntries(a.lines.flatMap((line, i) => [
        [`line ${i + 1} description`, line.description], [`line ${i + 1} quantity`, text(line.quantity)],
        [`line ${i + 1} unitPrice`, text(line.unitPrice)], [`line ${i + 1} amount`, text(line.amount)],
      ])),
    },
  }));
}
const readingOnly = group === "fatura" || group === "real-tuning";
const items = group === "real-tuning" ? await realInvoices() : groups[group]?.();
if (!items) throw new Error(`Choose a group: ${[...Object.keys(groups), "real-tuning"].join(", ")}.`);
if (group !== "practice" && group !== "real-tuning" && git("status", "--porcelain", "src")) throw new Error("Commit the frozen rules and AI instructions first.");

// Letter case, spaces and the commas in an amount do not matter: 1,80,000.00 equals 180000. Everything else must be exact.
const tidy = (text: string | null) =>
  text && /^(0|[1-9][\d,]*)(\.\d+)?$/.test(text) ? String(Number(text.replaceAll(",", ""))) : (text?.replaceAll(/\s+/g, " ").trim().toLowerCase() ?? null);
const same = (a: string | null, b: string | null) => tidy(a) === tidy(b);

const gemini = geminiReader({ apiKey, model });
const readings: Record<string, ExtractedInvoice> = {}; // what the AI returned, before any check of ours
const sql = testDatabase();
if (!readingOnly) await emptyDatabaseWithHistory(sql);

async function runOne({ file, path, expected, fields }: Item) {
  const read: typeof gemini = async (pages) => {
    const result = await gemini(pages);
    readings[`${file}.pdf`] = result.invoice;
    return result;
  };
  const pdf = new Uint8Array(await readFile(path));
  let values: Values;
  let outcome: { decision: string | null; askedOf: string | null; sentence: string | null; seconds: number } | undefined;
  if (readingOnly) {
    values = flatten((await read((await inspectPdf(pdf, 5)).images)).invoice);
  } else {
    // Every invoice starts in a workspace of its own, with only the sample history.
    const { runId } = await receive(sql, async () => {}, randomUUID(), `${file}.pdf`, pdf);
    await runPipeline({ sql, read, loadFile: async () => pdf, today: () => new Date().toISOString().slice(0, 10) }, runId, 1);
    const [run] = await sql<{ decision: string | null; askedOf: string | null; sentence: string | null; seconds: number; fields: ExtractedInvoice | null }[]>`
      select r.decision, r.assigned_role as asked_of, r.sentence, i.fields,
             (select extract(epoch from max(finished_at) - min(started_at))::float from run_stages where run_id = r.id) as seconds
      from runs r left join invoices i on i.run_id = r.id where r.id = ${runId}`;
    const { fields: saved, ...rest } = run!;
    values = saved ? flatten(saved) : {};
    outcome = rest;
  }
  const wrong = Object.entries(fields ?? {}).filter(([key, value]) => !same(value, values[key] ?? null)).map(([key, value]) => ({ key, printed: value, read: values[key] ?? null }));
  const compared = Object.keys(fields ?? {}).length;
  const right = !outcome || !expected ? null : outcome.decision === expected.decision && outcome.askedOf === expected.askedOf;
  console.log(`${file}: ${outcome ? `${outcome.decision}${outcome.askedOf ? ` (${outcome.askedOf})` : ""} in ${outcome.seconds.toFixed(1)} s, ${right === null ? "not compared" : right ? "as expected" : `EXPECTED ${expected!.decision}`}; ` : ""}${compared - wrong.length} of ${compared} fields right`);
  wrong.forEach((w) => console.log(`   ${w.key}: printed ${w.printed}, read ${w.read}`));
  return { file, expected, outcome, asExpected: right, compared, wrong, values };
}

const results = [];
for (const item of items) results.push(await runOne(item)); // one at a time, because the free AI plan has a limit per minute
await sql.end();

let name = `evaluation/results/${group}`;
for (let i = 2; existsSync(`${name}.json`); i++) name = `evaluation/results/${group}-${i}`;
await writeFile(`${name}.json`, JSON.stringify({ group, date: new Date().toISOString(), model, commit: git("rev-parse", "--short", "HEAD"), results }, null, 2) + "\n");
console.log(`Saved to ${name}.json`);
// The tests replay these readings, so that a change to the rules is checked against every sample without the AI.
if (group === "practice") await writeFile("evaluation/sample-readings.json", JSON.stringify(readings, null, 1) + "\n");
