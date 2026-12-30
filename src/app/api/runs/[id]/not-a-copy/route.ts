import { answerSchema, clearRejectedCopy } from "@/lib/db/answer";
import { PublicError } from "@/lib/errors";
import { answerRoute } from "@/lib/server/answer-route";
import { db } from "@/lib/server/tools";

export const maxDuration = 60;
const bodySchema = answerSchema.pick({ reason: true });

/** A manager reopens an invoice that was rejected as a copy. */
export async function POST(request: Request, { params }: RouteContext<"/api/runs/[id]/not-a-copy">) {
  return answerRoute((await params).id, async (asker) => {
    const body = bodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) throw new PublicError("Enter a reason of at least 3 characters.");
    return clearRejectedCopy(db(), asker, body.data.reason);
  });
}
