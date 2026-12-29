import "server-only";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";

// A random cookie keeps each visitor's invoices apart. This is separation for a demo, not a login.
const NAME = "workspace";
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export async function currentWorkspace(): Promise<string | null> {
  const value = (await cookies()).get(NAME)?.value;
  return value && UUID.test(value) ? value : null;
}

/** Gives the visitor a new, empty workspace. The old one is not deleted. */
export async function startWorkspace(): Promise<string> {
  const id = randomUUID();
  (await cookies()).set(NAME, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return id;
}
