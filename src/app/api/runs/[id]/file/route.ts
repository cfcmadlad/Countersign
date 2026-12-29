import { getFilePath } from "@/lib/db/get-run";
import { db, loadFile } from "@/lib/server/tools";
import { currentWorkspace } from "@/lib/server/workspace";

/** The PDF of a run, only for the visitor who uploaded it. */
export async function GET(_request: Request, { params }: RouteContext<"/api/runs/[id]/file">) {
  const path = await getFilePath(db(), (await params).id, await currentWorkspace());
  if (!path) return new Response("Not found", { status: 404 });
  return new Response(await loadFile(path), {
    headers: { "Content-Type": "application/pdf", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" },
  });
}
