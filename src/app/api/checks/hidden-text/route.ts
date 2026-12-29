import { readFile } from "node:fs/promises";
import { inspectPdf } from "@/lib/pdf/inspect";

// Phase 0 check that this works on Vercel. Removed once the real pipeline replaces it.
export const dynamic = "force-dynamic";

export async function GET() {
  const started = performance.now();
  const { images, ...result } = await inspectPdf(await readFile("samples/hidden-text.pdf"), 5);
  return Response.json({
    ...result,
    imageBytes: images.map((image) => image.data.length),
    milliseconds: Math.round(performance.now() - started),
    region: process.env.VERCEL_REGION ?? "local",
  });
}
