"use client";

import { createContext, use, useState } from "react";
import { cn } from "cn";

type Source = { label: string; text: string | null; page: number | null };
const SourceContext = createContext<{ shown: Source | null; show: (source: Source) => void }>({ shown: null, show: () => {} });

/** Lets a field in the list point at a place in the document. */
export function SourceProvider({ children }: { children: React.ReactNode }) {
  const [shown, show] = useState<Source | null>(null);
  return <SourceContext value={{ shown, show }}>{children}</SourceContext>;
}

export const useShownSource = () => use(SourceContext).shown;

/** A value that shows where it came from when clicked. */
export function SourceButton({ children, className, ...source }: Source & { children: React.ReactNode; className?: string }) {
  const { shown, show } = use(SourceContext);
  const active = shown?.label === source.label && shown.text === source.text;
  return (
    <button
      type="button"
      aria-pressed={active}
      title="Show where this is in the document"
      onClick={() => show({ ...source })}
      className={cn("rounded text-left text-blue-700 underline decoration-blue-300 underline-offset-4 outline-none hover:decoration-blue-700 focus-visible:ring-3 focus-visible:ring-ring/50", active && "bg-yellow-200 text-slate-900", className)}
    >
      {children}
    </button>
  );
}
