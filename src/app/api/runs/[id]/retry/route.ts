import { after } from "next/server";
import { claimRetry, runPipeline } from "@/lib/pipeline/run";
import { isRunId } from "@/lib/db/get-run";
import { db, pipelineTools } from "@/lib/server/tools";
import { currentWorkspace } from "@/lib/server/workspace";

export const maxDuration = 180;

export async function POST(_request: Request, { params }: RouteContext<"/api/runs/[id]/retry">) {
  const { id } = await params;
  const workspace = await currentWorkspace();
  const attempt = workspace && isRunId(id) ? await claimRetry(db(), id, workspace) : null;
  if (!attempt) return Response.json({ error: "Processing cannot be started again now." }, { status: 409 });
  after(() => runPipeline(pipelineTools(), id, attempt));
  return Response.json({ id });
}
