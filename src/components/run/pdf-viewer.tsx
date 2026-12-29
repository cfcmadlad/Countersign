"use client";

import { LoaderCircle } from "lucide-react";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";
import { findText, type Rectangle, type TextPiece } from "@/lib/pdf/find-text";
import { useShownSource } from "./source";

type Page = { proxy: PDFPageProxy; pieces: TextPiece[] };

/** Draws the invoice and marks where a field was found. */
export function PdfViewer({ url }: { url: string }) {
  const [pages, setPages] = useState<Page[] | null>(null);
  const [failed, setFailed] = useState(false);
  const shown = useShownSource();

  useEffect(() => {
    let ended = false;
    let pdf: PDFDocumentProxy | undefined;
    async function open() {
      const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist/legacy/build/pdf.mjs");
      GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
      pdf = await getDocument({ url }).promise;
      const loaded = await Promise.all(Array.from({ length: pdf.numPages }, async (_, index) => {
        const proxy = await pdf!.getPage(index + 1);
        const { items } = await proxy.getTextContent();
        return { proxy, pieces: items.filter((item) => "str" in item) };
      }));
      if (!ended) setPages(loaded);
    }
    open().catch(() => !ended && setFailed(true));
    return () => {
      ended = true;
      void pdf?.loadingTask.destroy();
    };
  }, [url]);

  const places = pages?.map(({ pieces }) => (shown?.text ? findText(pieces, shown.text) : [])) ?? [];
  const count = places.reduce((sum, list) => sum + list.length, 0);
  const isScan = pages !== null && pages.every(({ pieces }) => pieces.length === 0);

  return (
    <div>
      <p aria-live="polite" className="flex min-h-10 items-center justify-between gap-3 px-1 pb-2 text-sm text-slate-700">
        <span>
          {shown === null ? "Click a value under “Read” to see it on the page."
            : count > 0 ? <><strong className="font-medium">{shown.label}</strong> is marked{count > 1 ? `. It is printed in ${count} places` : ""}.</>
            : isScan ? <><strong className="font-medium">{shown.label}</strong> was read from page {shown.page ?? 1} as “{shown.text}”. This is a scan, so the exact spot is not known.</>
            : <><strong className="font-medium">{shown.label}</strong> was not found in the PDF&apos;s own text.</>}
        </span>
        <a href={url} target="_blank" className="shrink-0 text-blue-700 underline underline-offset-4">Open PDF</a>
      </p>
      <div className="max-h-[75vh] min-h-96 space-y-3 overflow-y-auto rounded-xl border border-slate-200 bg-slate-200 p-3 lg:max-h-[calc(100vh-9rem)]" tabIndex={0} role="group" aria-label="The uploaded invoice">
        {failed && <p className="p-10 text-center text-slate-700">The document could not be shown here. Use “Open PDF” above.</p>}
        {!pages && !failed && <p className="flex items-center justify-center gap-2 p-10 text-slate-700"><LoaderCircle className="size-4 animate-spin" aria-hidden /> Opening the document…</p>}
        {pages?.map(({ proxy }, index) => <PdfPage key={index} page={proxy} places={places[index]!} />)}
      </div>
    </div>
  );
}

function PdfPage({ page, places }: { page: PDFPageProxy; places: Rectangle[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const firstMark = useRef<HTMLSpanElement>(null);
  const viewport = page.getViewport({ scale: 2 });

  useEffect(() => {
    const task = page.render({ canvas: canvas.current!, viewport: page.getViewport({ scale: 2 }) });
    task.promise.catch(() => {}); // cancelled when the page is left
    return () => task.cancel();
  }, [page]);
  const target = places[0]?.join();
  useEffect(() => {
    if (target) firstMark.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [target]);

  return (
    <div className="relative bg-white shadow-sm">
      <canvas ref={canvas} width={viewport.width} height={viewport.height} className="block w-full" role="img" aria-label={`Page ${page.pageNumber}`} />
      {places.map((place, index) => {
        const [x1, y1] = viewport.convertToViewportPoint(place[0], place[1]) as [number, number];
        const [x2, y2] = viewport.convertToViewportPoint(place[2], place[3]) as [number, number];
        const percent = (value: number, whole: number) => `${(value / whole) * 100}%`;
        return (
          <span
            key={index}
            ref={index === 0 ? firstMark : undefined}
            className="absolute rounded-sm bg-yellow-300/50 ring-2 ring-amber-500"
            style={{ left: percent(Math.min(x1, x2) - 6, viewport.width), top: percent(Math.min(y1, y2) - 4, viewport.height), width: percent(Math.abs(x2 - x1) + 12, viewport.width), height: percent(Math.abs(y2 - y1) + 8, viewport.height) }}
          />
        );
      })}
    </div>
  );
}
