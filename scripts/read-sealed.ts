// Reads the two sealed reading sets once with the real AI and saves what it read. It never opens an answer file: the results are
// committed first, and only then scored with scripts/score-sealed.ts.
//   node --env-file=.env.local scripts/read-sealed.ts D:/Countersign-sealed
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { inspectPdf } from "../src/lib/pdf/inspect.ts";
import { checkSource } from "../src/lib/reader/check-source.ts";
import { geminiReader } from "../src/lib/reader/gemini.ts";

const [root] = process.argv.slice(2);
const { GEMINI_API_KEY: apiKey, GEMINI_MODEL: model } = process.env;
if (!root || !apiKey || !model) throw new Error("Give the folder, and set GEMINI_API_KEY and GEMINI_MODEL.");
const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();
if (git("status", "--porcelain", "src")) throw new Error("The code has uncommitted changes.");

const SETS = { "real-final": "real-invoices-final-sealed/real-final/invoices", invoicelm: "invoicelm test invoices/invoices" };
const read = geminiReader({ apiKey, model });

/** A picture becomes a PDF of one A4 page, with the pixels unchanged. */
async function asPdf(path: string) {
  const file = new Uint8Array(readFileSync(path));
  if (path.endsWith(".pdf")) return file;
  const pdf = await PDFDocument.create();
  const image = await pdf.embedJpg(file);
  const scale = Math.min(595 / image.width, 842 / image.height);
  pdf.addPage([image.width * scale, image.height * scale]).drawImage(image, { x: 0, y: 0, width: image.width * scale, height: image.height * scale });
  return pdf.save();
}

for (const [set, folder] of Object.entries(SETS)) {
  const out = `evaluation/results/sealed-${set}-readings.json`;
  // A document with an answer is never read again. One that the AI did not answer at all can be sent once more.
  const saved = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : { set, date: new Date().toISOString(), model, commit: git("rev-parse", "--short", "HEAD"), documents: {} };
  const todo = readdirSync(`${root}/${folder}`).filter((name) => /\.(pdf|jpg)$/.test(name) && !saved.documents[name]?.read);
  await Promise.all([0, 1].map(async () => {
    for (let name = todo.shift(); name; name = todo.shift()) {
      const start = performance.now();
      try {
        const { images, visibleText, kind, pageCount } = await inspectPdf(await asPdf(`${root}/${folder}/${name}`), 5);
        const { invoice, attempts } = await read(images);
        saved.documents[name] = { kind, pageCount, attempts, seconds: Number(((performance.now() - start) / 1000).toFixed(1)), read: invoice, used: checkSource(invoice, visibleText).invoice };
        console.log(`${set} ${name}: ${kind}, ${pageCount} page(s), read in ${saved.documents[name].seconds} s, ${attempts} call(s)`);
      } catch (error) {
        saved.documents[name] = { failed: error instanceof Error ? error.message : String(error) };
        console.log(`${set} ${name}: NOT READ. ${saved.documents[name].failed}`);
      }
      writeFileSync(out, JSON.stringify(saved, null, 1) + "\n");
    }
  }));
}
