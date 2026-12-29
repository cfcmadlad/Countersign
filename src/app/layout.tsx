import type { Metadata } from "next";
import Link from "next/link";
import { ROLE_NAMES } from "@/lib/db/answer";
import { currentRole } from "@/lib/server/role";
import { setRole } from "./actions";
import "./globals.css";

export const metadata: Metadata = {
  title: "Countersign",
  description: "Takes an invoice PDF and gives a clear, reasoned decision.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const current = await currentRole();
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex min-h-14 max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2 text-sm sm:px-6">
            <Link href="/" prefetch={false} className="text-lg font-semibold tracking-tight">Countersign</Link>
            <nav aria-label="Main" className="flex gap-4 text-slate-700">
              <Link href="/" prefetch={false} className="underline-offset-4 hover:underline">Invoices</Link>
              <Link href="/orders" prefetch={false} className="underline-offset-4 hover:underline">Orders</Link>
            </nav>
            <div className="ml-auto flex flex-wrap items-center gap-x-6 gap-y-2">
              <form action={setRole} className="flex items-center gap-2" title="For the demo only. This is not a login and protects nothing.">
                <span className="text-slate-600">Demo role</span>
                <span className="flex rounded-lg bg-slate-100 p-0.5">
                  {(["clerk", "manager"] as const).map((role) => (
                    <button key={role} name="role" value={role} aria-pressed={role === current} className="rounded-md px-3 py-1 font-medium text-slate-600 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-white aria-pressed:text-slate-900 aria-pressed:shadow-sm">
                      {ROLE_NAMES[role]}
                    </button>
                  ))}
                </span>
              </form>
              <form action="/api/fresh" method="post">
                <button className="text-slate-600 underline-offset-4 hover:text-slate-900 hover:underline" title="Gives you a new, empty workspace. Nothing is deleted.">Start fresh</button>
              </form>
            </div>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
