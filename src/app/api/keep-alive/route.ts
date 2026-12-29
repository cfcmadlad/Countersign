import { db } from "@/lib/server/tools";

/** Called once a day by Vercel, because a free Supabase project pauses after about a week without use. */
export async function GET() {
  await db()`select 1`;
  return new Response("ok");
}
