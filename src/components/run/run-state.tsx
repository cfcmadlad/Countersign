"use client";

import { createContext, use, useCallback, useEffect, useMemo, useState } from "react";
import { findPlace, type Place, type TextPiece } from "@/lib/pdf/find-text";
import type { StageId } from "@/lib/pipeline/stages";
import type { StageView } from "@/lib/stage-view";
import { StateIcon } from "../icons";

export type Tab = "decision" | "fields" | "checks" | "history";
type Source = { text: string; near: string | null };
type Shown = Source & { place: Place; button: HTMLElement };
type State = {
  tab: Tab; pick: (tab: Tab, stage?: StageId | null) => void; stage: StageId | null;
  /** The text of each page. Null until the invoice is open. A scan has pages without text. */
  pages: TextPiece[][] | null; setPages: (pages: TextPiece[][]) => void;
  shown: Shown | null; show: (shown: Shown | null) => void;
};
const RunContext = createContext<State | null>(null);
export const useRun = () => use(RunContext)!;

/** What the parts of an invoice's screen share: the open tab, the stage that was clicked and the value that is enlarged. */
export function RunState({ first, children }: { first: Tab; children: React.ReactNode }) {
  const [picked, setPicked] = useState<Tab | null>(null); // a tab the person opened stays open when the result arrives
  const [stage, setStage] = useState<StageId | null>(null);
  const [pages, setPages] = useState<TextPiece[][] | null>(null);
  const [shown, show] = useState<Shown | null>(null);
  const pick = useCallback((tab: Tab, stage: StageId | null = null) => {
    setPicked(tab);
    setStage(stage);
    show(null);
  }, []);

  useEffect(() => {
    if (!shown) return;
    const close = () => {
      show(null);
      if (document.activeElement === document.body) shown.button.focus();
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close();
    const onClick = (event: MouseEvent) => !(event.target as Element).closest("[data-value]") && setTimeout(close);
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, [shown]);

  const state = useMemo(() => ({ tab: picked ?? first, pick, stage, pages, setPages, shown, show }), [picked, first, pick, stage, pages, shown]);
  return <RunContext value={state}>{children}</RunContext>;
}

/** A value from the invoice. When its place is known, it is a link that enlarges that place. */
export function Value({ text, near = null, children, className = "" }: { text: string | null; near?: string | null; children: React.ReactNode; className?: string }) {
  const { pages, shown, show } = useRun();
  const place = useMemo(() => (pages && text ? findPlace(pages, text, near) : null), [pages, text, near]);
  if (!place || !text) return <span className={className}>{children}</span>;
  const active = shown?.text === text && shown.near === near;
  return (
    <button type="button" data-value aria-pressed={active} onClick={(event) => show(active ? null : { text, near, place, button: event.currentTarget })} className={`link min-h-6 min-w-6 text-left ${className}`}>
      {children}<span className="sr-only">, enlarge on the invoice</span>
    </button>
  );
}

/** Said once where the values are listed, when the invoice is a picture. */
export function ScanNote() {
  const { pages } = useRun();
  return pages?.every((pieces) => pieces.length === 0) ? <p className="text-sm text-soft">Scanned page, position not available.</p> : null;
}

const TABS: [Tab, string][] = [["decision", "Decision"], ["fields", "Extracted fields"], ["checks", "Checks"], ["history", "History"]];

export function Panel(contents: Record<Tab, React.ReactNode>) {
  const { tab, pick } = useRun();
  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const next = TABS[(TABS.findIndex(([id]) => id === tab) + step + TABS.length) % TABS.length]![0];
    pick(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  return (
    <section aria-label="Details" className="sheet flex min-w-0 flex-col md:min-h-[max(38.25rem,calc(100dvh-18rem))]">
      <div role="tablist" aria-label="Details" onKeyDown={onKeyDown} className="flex min-h-12 flex-wrap gap-x-3 border-b border-line px-4 max-sm:text-sm sm:gap-x-6 sm:px-6">
        {TABS.map(([id, name]) => (
          <button key={id} type="button" role="tab" id={`tab-${id}`} aria-controls={`panel-${id}`} aria-selected={id === tab} tabIndex={id === tab ? 0 : -1} onClick={() => pick(id)}
            className="-mb-px h-12 border-b-2 border-transparent text-soft aria-selected:border-ink aria-selected:font-semibold aria-selected:text-ink">{name}</button>
        ))}
      </div>
      {TABS.map(([id]) => (
        <div key={id} role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} hidden={id !== tab} className="flex flex-1 flex-col gap-3.5 px-4 pt-4 pb-5 sm:px-6 [[hidden]]:hidden">{contents[id]}</div>
      ))}
    </section>
  );
}

/** The nine stages. They keep their place and size from the first second to the result. */
export function StageStrip({ stages, summary }: { stages: StageView[]; summary: React.ReactNode }) {
  const { pick, tab, stage: focused } = useRun();
  return (
    <>
      <ol aria-label="Stages" className="mt-2.5 grid grid-cols-9">
        {stages.map(({ id, name, state, word, line }, index) => {
          const problem = state === "hold" || state === "rejected" || state === "stopped";
          return (
            <li key={id} data-stage={id} className={`relative md:h-26.5 md:pt-1 wide:h-21.5 ${index < 8 ? "before:absolute before:top-[17px] before:right-2 before:left-9 before:h-0.5 max-md:before:hidden" : ""} ${state === "todo" ? "before:bg-line" : "before:bg-control/50"}`}>
              <button type="button" onClick={() => pick(id === "read" ? "fields" : "checks", id === "read" ? null : id)} aria-current={tab === "checks" && focused === id ? "true" : undefined}
                className="group flex h-11 w-full flex-col items-start justify-center text-left text-sm leading-tight md:h-auto md:justify-start">
                <StateIcon of={state} className="size-6.5 md:size-7" />
                <span className={`mt-1.25 group-hover:underline group-aria-[current]:underline max-md:sr-only wide:whitespace-nowrap ${problem || state === "running" ? "font-semibold" : "text-soft"}`}>{name}</span>
                <span className="sr-only">, {word}{line && ", "}</span>
                <span className={`max-md:sr-only wide:whitespace-nowrap ${problem ? "font-semibold text-hold-text" : "text-soft"}`}>{line}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="min-h-6 text-sm leading-normal md:hidden">{summary}</p>
    </>
  );
}

/** One stage in the Checks tab. When a stage was clicked, only that one is shown. */
export function StageSection({ id, always, children }: { id: StageId; always: boolean; children: React.ReactNode }) {
  const { stage } = useRun();
  return (stage ? stage === id : always) ? <section>{children}</section> : null;
}
export function AllChecks() {
  const { stage, pick } = useRun();
  return stage ? <p><button type="button" className="link min-h-6" onClick={() => pick("checks")}>Show all checks</button></p> : null;
}
