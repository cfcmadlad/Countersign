import "server-only";
import { after } from "next/server";
import { messageFor, PublicError } from "../errors.ts";
import { isRunId } from "../db/get-run.ts";
import { runPipeline } from "../pipeline/run.ts";
import type { Role } from "../rules/types.ts";
import { currentRole } from "./role.ts";
import { pipelineTools } from "./tools.ts";
import { currentWorkspace } from "./workspace.ts";

type Asker = { runId: string; workspaceId: string; role: Role };

/** Saves a person's answer, then continues the run after replying. Used by every route where a person answers. */
export async function answerRoute(runId: string, save: (asker: Asker) => Promise<number | null>) {
  try {
    const workspaceId = await currentWorkspace();
    if (!workspaceId || !isRunId(runId)) throw new PublicError("This invoice cannot be answered from here.");
    const attempt = await save({ runId, workspaceId, role: await currentRole() });
    if (attempt) after(() => runPipeline(pipelineTools(), runId, attempt));
    return Response.json({ id: runId });
  } catch (error) {
    if (!(error instanceof PublicError)) console.error(`Answer for ${runId} failed`, error);
    return Response.json({ error: messageFor(error) }, { status: error instanceof PublicError ? 400 : 500 });
  }
}
