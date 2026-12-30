"use client";

import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Mark } from "@/lib/marks";
import { findPlace, findText, withLabel, type Rectangle, type TextPiece } from "@/lib/pdf/find-text";
import { fileUrl } from "../last-upload";
import { Button } from "../ui/button";
import { useRun } from "./run-state";
import { SHEET } from "./viewer";

const SCALE = 3; // picture points per PDF point: sharp enough to enlarge
type Box = { x: number; y: number; width: number; height: number };
type Found = Box & { page: number; kind: Mark["kind"]; first: boolean };

/** Draws the invoice without its empty margins, marks what caused the hold, and enlarges a value that was clicked. */
export function PdfViewer({ runId, marks }: { runId: string; marks: Mark[] }) {
  const { pages, setPages, shown } = useRun();
  const [proxies, setProxies] = useState<PDFPageProxy[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const [crop, setCrop] = useState<(Box & { page: number; whole: number }) | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const sheet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let ended = false;
    let pdf: PDFDocumentProxy | undefined;
    async function open() {
      const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist/legacy/build/pdf.mjs");
      GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
      pdf = await getDocument({ url: fileUrl(runId) }).promise;
      const loaded = await Promise.all(Array.from({ length: pdf.numPages }, (_, index) => pdf!.getPage(index + 1)));
      const texts = await Promise.all(loaded.map(async (page) => (await page.getTextContent()).items.filter((item) => "str" in item)));
      if (ended) return;
      setProxies(loaded);
      setPages(texts);
    }
    open().catch(() => !ended && setFailed(true));
    return () => {
      ended = true;
      void pdf?.loadingTask.destroy();
    };
  }, [runId, setPages]);

  const found = proxies && pages ? placeMarks(marks, pages, proxies) : [];
  const start = found.find((mark) => mark.kind !== "order")?.page ?? 0;
  const page = shown?.place.page ?? picked ?? start;
  const proxy = proxies?.[page];

  useEffect(() => {
    if (!proxy) return;
    const target = canvas.current!;
    const viewport = proxy.getViewport({ scale: SCALE });
    // Drawn aside first, so that the page never shows half a picture.
    const draft = document.createElement("canvas");
    [draft.width, draft.height] = [Math.round(viewport.width), Math.round(viewport.height)];
    const task = proxy.render({ canvas: draft, viewport });
    task.promise.then(() => {
      [target.width, target.height] = [draft.width, draft.height];
      target.getContext("2d")!.drawImage(draft, 0, 0);
      setCrop({ ...withoutMargins(draft), page, whole: draft.width });
    }, () => {}); // cancelled when another page is opened
    return () => task.cancel();
  }, [proxy, page]);

  // Shows the marks that are further down, such as a bank account at the end of the page.
  const ready = crop?.page === page;
  const problems = found.filter((mark) => mark.page === page && mark.kind !== "order");
  const top = problems.length ? Math.min(...problems.map((mark) => mark.y)) : 0;
  const bottom = problems.length ? Math.max(...problems.map((mark) => mark.y + mark.height)) : 0;
  useLayoutEffect(() => {
    const box = sheet.current;
    if (!box || !crop || !ready) return;
    const size = box.clientWidth / crop.width;
    const last = (bottom - crop.y) * size + 90;
    box.scrollTop = last > box.clientHeight ? Math.min(last - box.clientHeight, (top - crop.y) * size - 50) : 0;
  }, [crop, ready, top, bottom]);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(sheet.current!);
    return () => observer.disconnect();
  }, []);

  const many = proxies && proxies.length > 1;
  return (
    <section aria-label="Invoice" data-sheet className={`${SHEET} flex flex-col`}>
      {many && (
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-1.5 text-sm">
          <Button disabled={page === 0} onClick={() => setPicked(page - 1)}>Previous</Button>
          <span aria-live="polite">Page {page + 1} of {proxies.length}</span>
          <Button disabled={page === proxies.length - 1} onClick={() => setPicked(page + 1)}>Next</Button>
        </div>
      )}
      {failed ? <p className="p-6">The invoice can&apos;t be shown here. <a href={`/api/runs/${runId}/file`} target="_blank" className="link inline-flex min-h-6">Open PDF</a></p> : !crop && <p className="p-6 text-soft">Opening the invoice</p>}
      <div ref={sheet} tabIndex={crop ? 0 : undefined} role="group" aria-label={`Page ${page + 1} of the invoice`} className={`relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto focus-visible:-outline-offset-3 ${crop ? "" : "h-0"}`}>
        <div className="relative w-full overflow-hidden" style={crop ? { aspectRatio: `${crop.width} / ${crop.height}` } : undefined}>
          <canvas ref={canvas} role="img" aria-label={`Page ${page + 1} of the invoice`} className="absolute max-w-none"
            style={crop ? { width: `${(crop.whole / crop.width) * 100}%`, left: `${(-crop.x / crop.width) * 100}%`, top: `${(-crop.y / crop.height) * 100}%` } : undefined} />
          {ready && !shown && found.filter((mark) => mark.page === page).map((mark, index) => <MarkBox key={index} mark={mark} crop={crop} />)}
          {ready && shown && <div aria-hidden className="absolute inset-0 bg-surface/45" />}
        </div>
        {ready && shown && proxy && <Lens key={`${shown.text} ${shown.near} ${width}`} source={canvas} sheet={sheet} crop={crop} value={toPicture(proxy, shown.place.rectangle)} area={toPicture(proxy, withLabel(pages![page]!, shown.place.rectangle))} text={shown.text} />}
      </div>
    </section>
  );
}

function MarkBox({ mark, crop }: { mark: Found; crop: Box }) {
  const percent = (value: number, whole: number) => `${(value / whole) * 100}%`;
  const place = { left: percent(mark.x - crop.x, crop.width), top: percent(mark.y - crop.y, crop.height), width: percent(mark.width, crop.width), height: percent(mark.height, crop.height) };
  return (
    <span data-mark={mark.kind} style={place} className={`absolute rounded-[3px] border-2 ${mark.kind === "order" ? "border-soft" : "border-amber-edge bg-amber/30 mix-blend-multiply"}`}>
      {mark.kind === "hidden" && mark.first && <span className="absolute bottom-full -left-0.5 mb-2.5 rounded-[3px] border-[1.5px] border-amber-edge bg-amber px-2 text-sm font-semibold whitespace-nowrap">Hidden text is here</span>}
    </span>
  );
}

/** A clipped, enlarged piece of the same picture. It stays inside the part of the sheet that can be seen. */
function Lens({ source, sheet, crop, value, area, text }: { source: React.RefObject<HTMLCanvasElement | null>; sheet: React.RefObject<HTMLDivElement | null>; crop: Box; value: Box; area: Box; text: string }) {
  const lens = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const [box, view, from] = [lens.current!, sheet.current!, source.current!];
    const size = view.clientWidth / crop.width; // of the page on the screen
    const most = view.clientWidth - 24;
    const zoom = Math.max(1.3, Math.min(2.2, most / (area.width * size + 24)));
    const width = Math.min(most, Math.max(260, area.width * size * zoom + 48));
    const height = Math.max(120, Math.min(200, area.height * size * zoom + 72));
    // The value stays in view when the label is too far away for both.
    const middle = area.width * size * zoom + 24 <= width ? area.x + area.width / 2 : value.x + value.width + 12 - width / size / zoom / 2;
    const [x, y] = [middle - width / size / zoom / 2, area.y + area.height / 2 - height / size / zoom / 2];
    const visible = view.clientHeight < view.scrollHeight - 1;
    const wantedTop = (area.y + area.height / 2 - crop.y) * size - height / 2;
    if (visible && (wantedTop < view.scrollTop || wantedTop + height > view.scrollTop + view.clientHeight)) view.scrollTop = wantedTop - view.clientHeight / 2 + height / 2;
    const low = visible ? view.scrollTop + 12 : 12;
    const high = (visible ? view.scrollTop + view.clientHeight : view.scrollHeight) - height - 12;
    Object.assign(box.style, {
      width: `${width}px`, height: `${height}px`, left: `${Math.min(most + 12 - width, Math.max(12, (middle - crop.x) * size - width / 2))}px`, top: `${Math.max(low, Math.min(high, wantedTop))}px`,
    });
    const sharp = window.devicePixelRatio || 1;
    const to = picture.current!;
    [to.width, to.height] = [width * sharp, height * sharp];
    const pen = to.getContext("2d")!;
    pen.fillStyle = "white";
    pen.fillRect(0, 0, to.width, to.height);
    pen.imageSmoothingQuality = "high";
    pen.drawImage(from, x, y, width / size / zoom, height / size / zoom, 0, 0, to.width, to.height);
    const mark = box.querySelector("span")!;
    Object.assign(mark.style, { left: `${(value.x - x) * size * zoom}px`, top: `${(value.y - y) * size * zoom}px`, width: `${value.width * size * zoom}px`, height: `${value.height * size * zoom}px` });
    // On a narrow window the invoice is below the number that was clicked.
    const seen = box.getBoundingClientRect();
    if (seen.top < 0 || seen.bottom > window.innerHeight) box.scrollIntoView({ block: "center" });
  }, [source, sheet, crop, value, area]);
  return (
    <div ref={lens} data-lens role="img" aria-label={`Enlarged: ${text}`} className="absolute box-content overflow-hidden rounded-md border-3 border-amber-edge bg-surface shadow-lens">
      <canvas ref={picture} className="block size-full" />
      <span className="absolute rounded-[3px] border-2 border-amber-edge bg-amber/30 mix-blend-multiply" />
    </div>
  );
}

/** From PDF points to points of the picture, with a little room around it. */
function toPicture(proxy: PDFPageProxy, [left, bottom, right, top]: Rectangle): Box {
  const viewport = proxy.getViewport({ scale: SCALE });
  const [x1, y1] = viewport.convertToViewportPoint(left, bottom) as [number, number];
  const [x2, y2] = viewport.convertToViewportPoint(right, top) as [number, number];
  return { x: Math.min(x1, x2) - 9, y: Math.min(y1, y2) - 6, width: Math.abs(x2 - x1) + 18, height: Math.abs(y2 - y1) + 12 };
}

function placeMarks(marks: Mark[], pages: TextPiece[][], proxies: PDFPageProxy[]): Found[] {
  return marks.flatMap(({ text, near, kind }): Found[] => {
    if (kind === "hidden") {
      return pages.flatMap((pieces, page) => findText(pieces, text).map((rectangle, index) => ({ ...toPicture(proxies[page]!, rectangle), page, kind, first: index === 0 })));
    }
    const place = findPlace(pages, text, near);
    return place ? [{ ...toPicture(proxies[place.page]!, place.rectangle), page: place.page, kind, first: true }] : [];
  });
}

/** The part of the page with something on it. A coloured band that reaches the edge does not count as content at the sides. */
function withoutMargins(canvas: HTMLCanvasElement): Box {
  const { width, height } = canvas;
  const { data } = canvas.getContext("2d")!.getImageData(0, 0, width, height);
  const differs = (a: number, b: number) => Math.abs(data[a]! - data[b]!) + Math.abs(data[a + 1]! - data[b + 1]!) + Math.abs(data[a + 2]! - data[b + 2]!) > 60;
  const at = (x: number, y: number) => (y * width + x) * 4;
  const column = (x: number, edge: number) => { for (let y = 0; y < height; y += 2) if (differs(at(x, y), at(edge, y))) return true; return false; };
  const row = (y: number) => { for (let x = 0; x < width; x += 2) { const i = at(x, y); if (data[i]! + data[i + 1]! + data[i + 2]! < 690) return true; } return false; };
  let [left, right, top, bottom] = [0, width - 1, 0, height - 1];
  while (left < right && !column(left, 0)) left++;
  while (right > left && !column(right, width - 1)) right--;
  while (top < bottom && !row(top)) top++;
  while (bottom > top && !row(bottom)) bottom--;
  if (right - left < width / 4) return { x: 0, y: 0, width, height }; // an almost empty page
  const room = (right - left) * 0.023;
  [left, right, top, bottom] = [Math.max(0, left - room), Math.min(width, right + room), Math.max(0, top - room), Math.min(height, bottom + room)];
  return { x: left, y: top, width: right - left, height: bottom - top };
}
