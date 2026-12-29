import "server-only";
import { cookies } from "next/headers";
import type { Role } from "../rules/types.ts";

export const ROLE_COOKIE = "role";

/** The demo role chosen in the header. Anyone can switch it: it shows who does what, and protects nothing. */
export const currentRole = async (): Promise<Role> => ((await cookies()).get(ROLE_COOKIE)?.value === "manager" ? "manager" : "clerk");
