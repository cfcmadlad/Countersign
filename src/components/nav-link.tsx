"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** A link in the header. The current page is marked, and the phone menu closes. */
export function NavLink({ href, prefetch, children }: { href: string; prefetch?: false; children: React.ReactNode }) {
  const path = usePathname();
  const current = href === "/" ? path === "/" || path.startsWith("/runs") : path.startsWith(href);
  return (
    <Link href={href} prefetch={prefetch} aria-current={current ? "page" : undefined} onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")} className="group flex min-h-11 items-center text-soft">
      <span className="rounded-md px-3 py-1.25 group-hover:bg-ground group-aria-[current]:bg-ground group-aria-[current]:font-semibold group-aria-[current]:text-ink">{children}</span>
    </Link>
  );
}
