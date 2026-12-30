"use client";

import { useEffect, useState } from "react";

/** Seconds since the reading started, counted in the browser from the server's clock. Not announced to screen readers. */
export function ReadingClock({ startedAt, now, usualMs }: { startedAt: number; now: number; usualMs: number | null }) {
  const [elapsed, setElapsed] = useState(now - startedAt);
  useEffect(() => {
    const start = performance.now() - (now - startedAt);
    const timer = setInterval(() => setElapsed(performance.now() - start), 250);
    return () => clearInterval(timer);
  }, [startedAt, now]);
  const usual = usualMs && Math.max(1, Math.round(usualMs / 1000));
  return (
    <>
      <p data-clock>Reading <b className="font-semibold text-ink">{Math.max(0, Math.floor(elapsed / 1000))} s</b></p>
      {usual && usualMs && <p>{elapsed > usualMs * 2 ? "Taking longer than usual" : `Usually about ${usual} s`}</p>}
    </>
  );
}
