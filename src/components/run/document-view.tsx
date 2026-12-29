"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useShownSource } from "./source";

const Placeholder = () => <div className="mt-12 h-96 animate-pulse rounded-xl bg-slate-200 motion-reduce:animate-none" />;
const PdfViewer = dynamic(() => import("./pdf-viewer").then((viewer) => viewer.PdfViewer), { ssr: false, loading: Placeholder });

/** The document. Its viewer is large, so it loads when this part of the page is near the screen, or when a value is clicked. */
export function DocumentView({ url }: { url: string }) {
  const place = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const asked = useShownSource() !== null;

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && setNear(true), { rootMargin: "200px" });
    observer.observe(place.current!);
    return () => observer.disconnect();
  }, []);

  return <div ref={place}>{near || asked ? <PdfViewer url={url} /> : <Placeholder />}</div>;
}
