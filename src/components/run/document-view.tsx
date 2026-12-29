"use client";

import dynamic from "next/dynamic";

/** The document. Its viewer is large, so the browser loads it only on this page and after everything else. */
export const DocumentView = dynamic(() => import("./pdf-viewer").then((viewer) => viewer.PdfViewer), {
  ssr: false,
  loading: () => <div className="mt-12 h-96 animate-pulse rounded-xl bg-slate-200 motion-reduce:animate-none" />,
});
