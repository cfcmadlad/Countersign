import type { Metadata } from "next";
import { IBM_Plex_Sans } from "next/font/google";
import Link from "next/link";
import { NavLink } from "@/components/nav-link";
import { ROLE_NAMES } from "@/lib/db/answer";
import type { Role } from "@/lib/rules/types";
import { currentRole } from "@/lib/server/role";
import { setRole } from "./actions";
import "./globals.css";

export const metadata: Metadata = { title: "Countersign", description: "Invoice checks against purchase orders" };

// Downloaded when the app is built and served by us. "latin-ext" has the rupee sign.
const plex = IBM_Plex_Sans({ subsets: ["latin", "latin-ext"], weight: ["400", "500", "600"], variable: "--font-plex", display: "swap" });

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const role = await currentRole();
  return (
    <html lang="en" className={plex.variable}>
      <body className="min-h-dvh bg-ground text-ink antialiased">
        <header className="relative z-20 h-14 border-b border-line bg-surface">
          <div className="page flex h-full items-center gap-4">
            <Link href="/" prefetch={false} className="mr-2 flex min-h-11 items-center text-lg font-semibold tracking-tight">Countersign</Link>
            <div className="hidden flex-1 items-center justify-between wide:flex"><HeaderItems role={role} /></div>
            <details className="ml-auto wide:hidden">
              <summary className="flex min-h-11 items-center px-2">Menu</summary>
              <div className="absolute inset-x-0 top-14 space-y-3 border-b border-line bg-surface px-4 py-4 sm:px-6"><HeaderItems role={role} /></div>
            </details>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}

function HeaderItems({ role: current }: { role: Role }) {
  return (
    <>
      <nav aria-label="Main" className="flex flex-wrap gap-1 max-wide:-mx-3">
        <NavLink href="/">Invoices</NavLink>
        <NavLink href="/orders">Orders</NavLink>
        <NavLink href="/attack" prefetch={false}>Rob this company</NavLink>
      </nav>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <form action={setRole} className="flex flex-wrap items-center gap-x-2.5">
          <span className="text-soft">Viewing as</span>
          <span className="relative flex before:absolute before:inset-x-0 before:inset-y-0.5 before:rounded-lg before:bg-ground">
            {(["clerk", "manager"] as const).map((role) => (
              <button key={role} name="role" value={role} aria-pressed={role === current} className="group relative flex h-11 items-center px-0.75 text-soft">
                <span className="rounded-md px-3 py-1.25 group-aria-pressed:bg-surface group-aria-pressed:font-semibold group-aria-pressed:text-ink group-aria-pressed:shadow-role">{ROLE_NAMES[role]}</span>
              </button>
            ))}
          </span>
        </form>
        <form action="/api/fresh" method="post"><button className="h-11 hover:underline" title="Clears your invoices from this view">Reset</button></form>
      </div>
    </>
  );
}
