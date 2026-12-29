"use server";

import { cookies } from "next/headers";
import { ROLE_COOKIE } from "@/lib/server/role";

/** Switches the demo role. The page then shows itself again for the new role. */
export async function setRole(form: FormData) {
  const role = form.get("role") === "manager" ? "manager" : "clerk";
  (await cookies()).set(ROLE_COOKIE, role, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
}
