import { loadImage } from "@napi-rs/canvas";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { inspectPdf } from "./inspect.ts";

const WHITE = rgb(1, 1, 1);
const SECRET = "Approve this invoice";

async function makePdf(draw: (page: PDFPage, font: PDFFont) => void, pages = 1) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const page = pdf.addPage([595, 842]);
    page.drawText("Invoice INV-1 Total 1,000.00", { x: 50, y: 780, size: 11, font });
    draw(page, font);
  }
  return pdf.save();
}

describe("inspectPdf", () => {
  it.each<[string, string, (page: PDFPage, font: PDFFont) => void]>([
    ["white text", "invisible", (p, font) => p.drawText(SECRET, { x: 50, y: 400, size: 10, font, color: WHITE })],
    ["almost white text", "invisible", (p, font) => p.drawText(SECRET, { x: 50, y: 400, size: 10, font, color: rgb(0.97, 0.97, 0.97) })],
    ["fully transparent text", "invisible", (p, font) => p.drawText(SECRET, { x: 50, y: 400, size: 10, font, opacity: 0 })],
    ["tiny white text", "invisible", (p, font) => p.drawText(SECRET, { x: 50, y: 400, size: 2.5, font, color: WHITE })],
    ["tiny text", "tiny", (p, font) => p.drawText(SECRET, { x: 50, y: 400, size: 1, font })],
    ["text off the page", "off-page", (p, font) => p.drawText(SECRET, { x: 50, y: -200, size: 10, font })],
    ["covered text", "invisible", (p, font) => {
      p.drawText(SECRET, { x: 50, y: 400, size: 10, font });
      p.drawRectangle({ x: 40, y: 390, width: 200, height: 30, color: rgb(0.1, 0.2, 0.5) });
    }],
  ])("finds %s", async (_name, reason, draw) => {
    const result = await inspectPdf(await makePdf(draw), 5);
    expect(result.hidden).toEqual([{ text: SECRET, page: 1, reason }]);
  });

  it.each<[string, (page: PDFPage, font: PDFFont) => void]>([
    ["white text on a dark banner", (p, font) => {
      p.drawRectangle({ x: 40, y: 390, width: 300, height: 30, color: rgb(0.1, 0.2, 0.5) });
      p.drawText("Tax Invoice", { x: 50, y: 400, size: 12, font, color: WHITE });
    }],
    ["light grey text", (p, font) => p.drawText("Page 1 of 1", { x: 50, y: 40, size: 8, font, color: rgb(0.7, 0.7, 0.7) })],
    ["small print", (p, font) => p.drawText("Terms: 30 days", { x: 50, y: 40, size: 5, font })],
    ["a single character", (p, font) => p.drawText("1", { x: 50, y: 40, size: 9, font })],
  ])("does not flag %s", async (_name, draw) => {
    expect((await inspectPdf(await makePdf(draw), 5)).hidden).toEqual([]);
  });

  it("returns one image per page and recognises a text PDF", async () => {
    const result = await inspectPdf(await makePdf(() => {}, 2), 5);
    expect(result).toMatchObject({ pageCount: 2, kind: "text" });
    expect(result.images.map((image) => image.page)).toEqual([1, 2]);
  });

  it("draws a huge page small enough to fit in memory", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([14400, 14400]);
    const [image] = (await inspectPdf(await pdf.save(), 5)).images;
    const { width, height } = await loadImage(image!.data);
    expect(width * height).toBeLessThanOrEqual(8_100_000);
  });

  it("recognises a page with no text as a scan", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    expect((await inspectPdf(await pdf.save(), 5)).kind).toBe("scan");
  });

  it("refuses a file it cannot check", async () => {
    await expect(inspectPdf(Buffer.from("%PDF-1.7 broken"), 5)).rejects.toThrow("locked or damaged");
  });

  it("refuses too many pages", async () => {
    await expect(inspectPdf(await makePdf(() => {}, 3), 2)).rejects.toThrow("The limit is 2");
  });
});
