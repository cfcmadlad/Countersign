// Loaded into the local copy of the app by scripts/local/app.ts. Two outside services are replaced: file storage keeps
// the files in memory, and the AI answers with a saved reading of the same sample. Nothing leaves this computer.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";

const readings = JSON.parse(readFileSync("evaluation/sample-readings.json", "utf8"));
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const names = new Map(readdirSync("public/samples").map((name) => [hash(readFileSync(`public/samples/${name}`)), name]));
const files = new Map();
let latest = "normal.pdf";
const real = globalThis.fetch;

/** Back into the short form in which the AI answers. */
function answerFor({ lineItems, ...fields }) {
  const plain = (line) => Object.fromEntries(Object.entries(line).flatMap(([key, { value }]) => (value === null ? [] : [[key, value]])));
  return { ...Object.fromEntries(Object.entries(fields).filter(([, field]) => field.value !== null)), lineItems: lineItems.map(plain) };
}

globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  const file = /\/storage\/v1\/object\/(?:authenticated\/)?invoices\/([^?]+)/.exec(url)?.[1];
  if (file) {
    const method = init?.method ?? "GET";
    if (method === "GET") return files.has(file) ? new Response(files.get(file)) : new Response("{}", { status: 404 });
    let { body } = init;
    if (body instanceof FormData) body = [...body.values()].find((part) => part instanceof Blob);
    const bytes = new Uint8Array(await new Response(body).arrayBuffer());
    files.set(file, bytes);
    latest = names.get(hash(bytes)) ?? "normal.pdf";
    return Response.json({ Key: file });
  }
  if (url.startsWith("https://generativelanguage.googleapis.com/")) {
    if (process.env.AI_BUSY) return new Response("{}", { status: 503 }); // to see what a sample does then
    const sample = latest;
    await new Promise((done) => setTimeout(done, Number(process.env.READING_MS ?? 3000))); // time to look at the reading screen
    return Response.json({
      status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: JSON.stringify(answerFor(readings[sample])) }] }],
      usage: { total_input_tokens: 0, total_output_tokens: 0 },
    });
  }
  return real(input, init);
};
