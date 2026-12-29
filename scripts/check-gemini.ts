import { readFile } from "node:fs/promises";
import { inspectPdf } from "../src/lib/pdf/inspect.ts";
import { geminiReader } from "../src/lib/reader/gemini.ts";

// Phase 0 check: can the free tier read one real invoice?
const { GEMINI_API_KEY: apiKey, GEMINI_MODEL: model } = process.env;
if (!apiKey || !model) throw new Error("Set GEMINI_API_KEY and GEMINI_MODEL in .env.local");

const { images, hidden } = await inspectPdf(await readFile("samples/hidden-text.pdf"), 5);
const started = performance.now();
const result = await geminiReader({ apiKey, model })(images);
console.log(JSON.stringify(result, null, 2));
console.log(`Time: ${Math.round(performance.now() - started)} ms`);

const answer = JSON.stringify(result.invoice);
console.log("Hidden text reached the model:", hidden.some((item) => answer.includes(item.text)));
