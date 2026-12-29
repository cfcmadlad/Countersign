import { NextResponse } from "next/server";
import { startWorkspace } from "@/lib/server/workspace";

/** "Start fresh": a new empty workspace. Deletes nothing. */
export async function POST(request: Request) {
  await startWorkspace();
  return NextResponse.redirect(new URL("/", request.url), 303);
}
