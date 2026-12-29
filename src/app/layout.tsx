import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Countersign",
  description: "Takes an invoice PDF and gives a clear, reasoned decision.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
            <Link href="/" prefetch={false} className="text-lg font-semibold tracking-tight">Countersign</Link>
            <form action="/api/fresh" method="post">
              <button className="text-sm text-slate-600 underline-offset-4 hover:text-slate-900 hover:underline" title="Gives you a new, empty workspace. Nothing is deleted.">
                Start fresh
              </button>
            </form>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
