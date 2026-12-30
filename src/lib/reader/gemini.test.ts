import { afterEach, describe, expect, it, vi } from "vitest";
import { geminiReader } from "./gemini.ts";

// What the AI sends: only the fields it found.
const invoice = { invoiceNumber: { value: "A-1", source: "A-1", unclear: true }, lineItems: [{ description: "Part", quantity: "2" }] };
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

  it("fills in the fields the AI left out", async () => {
    answerWith(reply(JSON.stringify(invoice)));
    const { invoice: full } = await read(pages);
    const missing = { value: null, source: null, page: null, unclear: false };
    expect(full).toMatchObject({ invoiceNumber: { value: "A-1", source: "A-1", page: 1, unclear: true }, total: missing, bankCode: missing });
    expect(full.lineItems).toEqual([{
      description: { value: "Part", source: "Part", page: 1, unclear: false }, quantity: { value: "2", source: "2", page: 1, unclear: false }, unitPrice: missing, amount: missing,
    }]);
    expect(Object.keys(full)).toHaveLength(17);
  });

  it("retries after a rate limit and after a badly formed answer", async () => {
    answerWith(reply("", 429), reply("not json"), reply(JSON.stringify(invoice)));
    await expect(read(pages)).resolves.toMatchObject({ attempts: 3 });
  });

  it("stops with a clear reason after the last attempt", async () => {
    answerWith(reply("", 429), reply("", 429), reply("", 429));
    await expect(read(pages)).rejects.toMatchObject({ reason: "rate-limited" });
  });

  it("tries again soon when the service is busy, although it asks for 30 seconds", async () => {
    answerWith(new Response("busy", { status: 503, headers: { "retry-after": "30" } }), reply(JSON.stringify(invoice)));
    const start = performance.now();
    await expect(read(pages)).resolves.toMatchObject({ attempts: 2 });
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it("waits as long as the service says when a limit is reached, and tells which attempt is next", async () => {
    const limited = (seconds: number) => Response.json({ error: { details: [{ retryDelay: `${seconds}s` }] } }, { status: 429 });
    const told: string[] = [];
    answerWith(limited(0.2), new Response("<html>busy</html>", { status: 429, headers: { "retry-after": "0.1" } }), reply(JSON.stringify(invoice)));
    const start = performance.now();
    await read(pages, async (attempt, most) => told.push(`${attempt} of ${most}`));
    expect(performance.now() - start).toBeGreaterThan(290); // the test's own waits are 0
    expect(told).toEqual(["2 of 3", "3 of 3"]);

    const fetch = answerWith(limited(3600));
    await expect(read(pages)).rejects.toThrow("AI limit reached. Try again in 60 min.");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("an answer that is cut off is tried again", async () => {
    answerWith(new Response('{"status": "comp'), reply(JSON.stringify(invoice)));
    await expect(read(pages)).resolves.toMatchObject({ attempts: 2 });
  });

  it("does not retry a refused request", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetch = answerWith(reply("", 400));
    await expect(read(pages)).rejects.toMatchObject({ reason: "refused" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
