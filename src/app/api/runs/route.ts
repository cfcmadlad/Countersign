import { after } from "next/server";
import { messageFor, PublicError } from "@/lib/errors";
import { receive } from "@/lib/pipeline/receive";
import { runPipeline } from "@/lib/pipeline/run";
import { db, pipelineTools, storeFile } from "@/lib/server/tools";
import { currentWorkspace, startWorkspace } from "@/lib/server/workspace";

export const maxDuration = 180; // the AI may need five tries

export async function POST(request: Request) {
  try {
    const file = (await request.formData()).get("file");
    if (!(file instanceof File)) throw new PublicError("Choose a PDF file first.");
    const workspace = (await currentWorkspace()) ?? (await startWorkspace());
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { runId, finished } = await receive(db(), storeFile, workspace, file.name, bytes);
    // The page opens at once and follows the run while the work continues here.
    if (!finished) after(() => runPipeline(pipelineTools(), runId, 1, bytes));
    return Response.json({ id: runId });
  } catch (error) {
    if (!(error instanceof PublicError)) console.error("Upload failed", error);
    return Response.json({ error: messageFor(error) }, { status: error instanceof PublicError ? 400 : 500 });
  }
}
