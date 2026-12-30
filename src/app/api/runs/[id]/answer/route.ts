import { z } from "zod";
import { answerReview, answerSchema } from "@/lib/db/answer";
import { PublicError } from "@/lib/errors";
import { answerRoute } from "@/lib/server/answer-route";
import { db } from "@/lib/server/tools";

export const maxDuration = 60;
const bodySchema = answerSchema.extend({ reviewId: z.number().int() });

/** Answers the open question of a held invoice. */
export async function POST(request: Request, { params }: RouteContext<"/api/runs/[id]/answer">) {
  return answerRoute((await params).id, async (asker) => {
    const body = bodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) throw new PublicError(body.error.issues[0]?.path[0] === "reason" ? body.error.issues[0].message : "The answer is incomplete.");
    const { reviewId, ...answer } = body.data;
    return answerReview(db(), asker, reviewId, answer);
  });
}
