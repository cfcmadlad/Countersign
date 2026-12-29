import { afterEach, describe, expect, it, vi } from "vitest";
import { geminiReader } from "./gemini.ts";
import { invoiceSchema } from "./types.ts";

const empty = { value: null, source: null, page: null, unclear: false };
const invoice = Object.fromEntries(
  Object.keys(invoiceSchema.shape).map((key) => [key, key === "lineItems" ? [] : empty]),
);
const pages = [{ page: 1, mimeType: "image/jpeg" as const, data: Buffer.from("x") }];
const read = geminiReader({ apiKey: "test", model: "test-model", waitsMs: [0, 0] });

const reply = (text: string, status = 200) =>
  Response.json(
    {
      status: "completed",
      steps: [{ type: "thought" }, { type: "model_output", content: [{ type: "text", text }] }],
      usage: { total_input_tokens: 10, total_output_tokens: 5 },
    },
    { status },
  );

function answerWith(...replies: Response[]) {
  const fetch = vi.fn<typeof globalThis.fetch>();
  replies.forEach((r) => fetch.mockResolvedValueOnce(r));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

afterEach(() => vi.unstubAllGlobals());

describe("geminiReader", () => {
  it("makes one call in the normal case", async () => {
    const fetch = answerWith(reply(JSON.stringify(invoice)));
    await expect(read(pages)).resolves.toMatchObject({ attempts: 1, inputTokens: 10, outputTokens: 5 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("retries after a rate limit and after a badly formed answer", async () => {
    answerWith(reply("", 429), reply("not json"), reply(JSON.stringify(invoice)));
    await expect(read(pages)).resolves.toMatchObject({ attempts: 3 });
  });

  it("stops with a clear reason after three attempts", async () => {
    answerWith(reply("", 429), reply("", 429), reply("", 429));
    await expect(read(pages)).rejects.toMatchObject({ reason: "rate-limited" });
  });

  it("does not retry a refused request", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetch = answerWith(reply("", 400));
    await expect(read(pages)).rejects.toMatchObject({ reason: "refused" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
