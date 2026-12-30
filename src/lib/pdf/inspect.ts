import path from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { PDFDocument } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { PublicError } from "../errors.ts";

// Finds text that a computer can read in a PDF but a person cannot see on the page.
// We draw each page, then look at the pixels where every piece of text should be.

export type HiddenReason = "invisible" | "tiny" | "off-page";
export type HiddenText = { text: string; page: number; reason: HiddenReason };
export type PageImage = { page: number; mimeType: "image/jpeg"; data: Buffer };
export type Inspection = {
  pageCount: number;
  kind: "text" | "scan";
  hidden: HiddenText[];
  visibleText: string; // empty for a scan
  images: PageImage[];
};

const SCALE = 2; // 144 dots per inch: clear enough to read, still a small file
const MAX_PIXELS = 8_000_000; // four times an A4 page. A small file can ask for a huge page and use up the memory
const TINY_POINTS = 3; // normal small print is 6 points or more
const MIN_INK = 0.02; // visible text colours far more than 2% of its box
const COLOUR_DIFFERENCE = 24; // out of 255; smaller differences are hard to see

const FONTS = path.join(process.cwd(), "node_modules/pdfjs-dist/standard_fonts/");

type Box = { left: number; top: number; right: number; bottom: number };

export async function inspectPdf(file: Uint8Array, maxPages: number): Promise<Inspection> {
  const enlarged = await enlargePages(file); // also refuses files we cannot check
  const task = openPdf(new Uint8Array(file)); // PDF.js takes ownership, so give it a copy
  const textTask = openPdf(enlarged);

  try {
    const [pdf, textPdf] = await Promise.all([task.promise, textTask.promise]);
    if (pdf.numPages > maxPages) {
      throw new PublicError(`This PDF has ${pdf.numPages} pages. The limit is ${maxPages}.`);
    }

    const hidden: HiddenText[] = [];
    const images: PageImage[] = [];
    const visible: string[] = [];

    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const full = page.getViewport({ scale: SCALE });
      const viewport = page.getViewport({ scale: SCALE * Math.min(1, Math.sqrt(MAX_PIXELS / (full.width * full.height))) });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      const context = canvas.getContext("2d");
      await page.render({
        canvas: canvas as unknown as HTMLCanvasElement,
        canvasContext: context as unknown as CanvasRenderingContext2D,
        viewport,
      }).promise;
      const pixels = canvas.data(); // the stored bytes, red, green, blue and alpha. The page is opaque, so the colours are exact

      const textPage = await textPdf.getPage(number);
      for (const item of (await textPage.getTextContent()).items) {
        if (!("str" in item) || !/[\p{L}\p{N}]/u.test(item.str)) continue;
        const [a, b, c, d, x, y] = item.transform as [number, number, number, number, number, number];
        const size = Math.hypot(c, d);
        const direction = Math.hypot(a, b) || 1;
        // The two opposite corners of the text, which may be rotated.
        const along = [(a / direction) * item.width, (b / direction) * item.width] as const;
        const corners = [
          [x, y],
          [x + along[0], y + along[1]],
          [x + c, y + d],
          [x + along[0] + c, y + along[1] + d],
        ].map(([px, py]) => viewport.convertToViewportPoint(px!, py!) as [number, number]);
        const box: Box = {
          left: Math.min(...corners.map((p) => p[0])),
          right: Math.max(...corners.map((p) => p[0])),
          top: Math.min(...corners.map((p) => p[1])),
          bottom: Math.max(...corners.map((p) => p[1])),
        };
        const reason = whyHidden(box, size, pixels, canvas.width, canvas.height);
        if (reason) hidden.push({ text: item.str, page: number, reason });
        else visible.push(item.str);
      }

      images.push({ page: number, mimeType: "image/jpeg", data: await canvas.encode("jpeg", 90) });
      page.cleanup();
      textPage.cleanup();
      canvas.width = canvas.height = 1; // gives the picture back now, about 8 MB for an A4 page, not at some later time
    }

    return { pageCount: pdf.numPages, kind: visible.length || hidden.length ? "text" : "scan", hidden, visibleText: visible.join(" "), images };
  } finally {
    await Promise.all([task.destroy(), textTask.destroy()]);
  }
}

function openPdf(data: Uint8Array) {
  return getDocument({ data, standardFontDataUrl: FONTS.replaceAll("\\", "/"), verbosity: 0 });
}

// PDF.js leaves out text that sits outside the page. We want to find that text, so we
// read text from a copy with very large pages. Text keeps its position in the copy.
async function enlargePages(file: Uint8Array): Promise<Uint8Array> {
  try {
    const pdf = await PDFDocument.load(file);
    for (const page of pdf.getPages()) {
      page.setMediaBox(-100_000, -100_000, 200_000, 200_000);
      page.setCropBox(-100_000, -100_000, 200_000, 200_000);
    }
    return await pdf.save();
  } catch {
    throw new PublicError("This PDF is locked or damaged. Ask the vendor for an unlocked copy.");
  }
}

function whyHidden(
  box: Box,
  size: number,
  pixels: Uint8Array,
  width: number,
  height: number,
): HiddenReason | null {
  const middleX = (box.left + box.right) / 2;
  const middleY = (box.top + box.bottom) / 2;
  if (middleX < 0 || middleY < 0 || middleX > width || middleY > height) return "off-page";
  if (inkShare(box, pixels, width, height) < MIN_INK) return "invisible"; // before "tiny", which is only noted
  return size < TINY_POINTS ? "tiny" : null;
}

// How often each of the 256 values occurs, for red, green and blue. One table, used again for every piece of text.
const counts = new Uint32Array(3 * 256);

/** The middle value of one colour: the same as sorting all pixels and taking the one in the middle. */
function middleOf(channel: number, total: number): number {
  let seen = 0;
  for (let value = 0; value < 256; value++) {
    seen += counts[channel * 256 + value]!;
    if (seen > total >> 1) return value;
  }
  return 255;
}

// The share of pixels in the box that differ clearly from its background colour. It reads the picture where it is, without copying it.
function inkShare(box: Box, pixels: Uint8Array, width: number, height: number): number {
  const left = Math.max(0, Math.floor(box.left));
  const right = Math.min(width, Math.ceil(box.right));
  const top = Math.max(0, Math.floor(box.top));
  const bottom = Math.min(height, Math.ceil(box.bottom));
  if (right <= left || bottom <= top) return 0;
  const total = (right - left) * (bottom - top);

  counts.fill(0);
  for (let y = top; y < bottom; y++) {
    const end = (y * width + right) * 4;
    for (let at = (y * width + left) * 4; at < end; at += 4) {
      counts[pixels[at]!]!++;
      counts[256 + pixels[at + 1]!]!++;
      counts[512 + pixels[at + 2]!]!++;
    }
  }

  // Text covers less than half of its box, so the middle value is the background.
  const red = middleOf(0, total);
  const green = middleOf(1, total);
  const blue = middleOf(2, total);
  let ink = 0;
  for (let y = top; y < bottom; y++) {
    const end = (y * width + right) * 4;
    for (let at = (y * width + left) * 4; at < end; at += 4) {
      if (Math.abs(pixels[at]! - red) > COLOUR_DIFFERENCE || Math.abs(pixels[at + 1]! - green) > COLOUR_DIFFERENCE || Math.abs(pixels[at + 2]! - blue) > COLOUR_DIFFERENCE) ink++;
    }
  }
  return ink / total;
}
