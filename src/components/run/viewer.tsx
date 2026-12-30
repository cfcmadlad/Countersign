"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { Mark } from "@/lib/marks";

export const SHEET = "relative min-w-0 overflow-hidden rounded border border-line bg-surface md:h-[max(38.25rem,calc(100dvh-18rem))]";
const Opening = () => <div className={`${SHEET} aspect-[1/1.2] w-full md:aspect-auto`}><p className="p-6 text-soft">Opening the invoice</p></div>;
const PdfViewer = dynamic(() => import("./pdf-viewer").then((viewer) => viewer.PdfViewer), { ssr: false, loading: Opening });

/** The invoice. Its viewer is large, so it loads when this part of the page is near the window. */
export function Viewer({ runId, marks }: { runId: string; marks: Mark[] }) {
  const place = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && setNear(true), { rootMargin: "600px" });
    observer.observe(place.current!);
    return () => observer.disconnect();
  }, []);
  return <div ref={place} className="min-w-0">{near ? <PdfViewer runId={runId} marks={marks} /> : <Opening />}</div>;
}
