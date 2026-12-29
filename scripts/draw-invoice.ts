import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { settings, vendors, type SeedInvoice } from "../src/lib/seed/data.ts";
import { toExtracted } from "../src/lib/seed/invoice.ts";

export type PrintedInvoice = Omit<SeedInvoice, "po"> & { po: string | null; bankAccount?: string; hiddenNote?: string; layout: "band" | "plain" };

/** Draws a made-up invoice as a one-page A4 PDF. */
export async function drawInvoice(invoice: PrintedInvoice): Promise<Uint8Array> {
  const fields = toExtracted({ ...invoice, po: invoice.po ?? "" });
  const vendor = vendors[invoice.vendor];
  const pdf = await PDFDocument.create();
  const serif = invoice.layout === "plain";
  const font = await pdf.embedFont(serif ? StandardFonts.TimesRoman : StandardFonts.Helvetica);
  const bold = await pdf.embedFont(serif ? StandardFonts.TimesRomanBold : StandardFonts.HelveticaBold);
  const page = pdf.addPage([595, 842]);
  const write = (text: string, x: number, y: number, size = 11, face = font) => page.drawText(text, { x, y, size, font: face });
  const right = (text: string, x: number, y: number, face = font) => write(text, x - face.widthOfTextAtSize(text, 11), y, 11, face);
  const amount = (value: string | null) =>
    Number(value).toLocaleString(invoice.currency === "INR" ? "en-IN" : "en-US", { minimumFractionDigits: 2 });
  const date = (text: string) =>
    new Date(`${text}T00:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

  if (serif) {
    write(vendor.name, 50, 780, 20, bold);
    write(invoice.tax === "none" ? "Invoice" : "Tax Invoice", 455, 780, 16);
  } else {
    page.drawRectangle({ x: 0, y: 762, width: 595, height: 80, color: rgb(0.13, 0.33, 0.3) });
    page.drawText(vendor.name, { x: 50, y: 795, size: 18, font: bold, color: rgb(1, 1, 1) });
    write(invoice.tax === "none" ? "INVOICE" : "TAX INVOICE", 50, 735, 14, bold);
  }
  const details = [
    `${vendor.country === "IN" ? "GSTIN" : "Tax ID"}: ${vendor.taxId}`,
    `Invoice No: ${invoice.number}`,
    `Invoice Date: ${date(invoice.date)}`,
    ...(invoice.po ? [`Your order: ${invoice.po}`] : []),
    ...(invoice.period ? [`Service period: ${date(invoice.period[0])} to ${date(invoice.period[1])}`] : []),
  ];
  details.forEach((text, i) => write(text, 50, 708 - i * 18));
  write("Bill to", 340, 708, 11, bold);
  write(settings.companyName, 340, 690);
  write("Bengaluru, Karnataka (29)", 340, 672);

  const columns = [350, 440, 545];
  write("Description", 50, 600, 11, bold);
  ["Qty", "Rate", "Amount"].forEach((text, i) => right(text, columns[i]!, 600, bold));
  page.drawLine({ start: { x: 50, y: 592 }, end: { x: 545, y: 592 } });
  fields.lineItems.forEach((line, i) => {
    const y = 572 - i * 20;
    write(line.description.value!, 50, y);
    [line.quantity.value!, amount(line.unitPrice.value), amount(line.amount.value)].forEach((text, c) => right(text, columns[c]!, y));
  });

  const totals: [string, string | null][] = [
    ["Value before tax", fields.taxableValue.value],
    ["CGST 9%", fields.cgst.value],
    ["SGST 9%", fields.sgst.value],
    ["IGST 18%", fields.igst.value],
    [`Total (${invoice.currency})`, fields.total.value],
  ];
  totals.filter(([, value]) => value !== null).forEach(([label, value], i, all) => {
    const face = i === all.length - 1 ? bold : font;
    write(label, 330, 480 - i * 20, 11, face);
    right(amount(value), 545, 480 - i * 20, face);
  });
  write(`Pay to account ${invoice.bankAccount ?? vendor.bankAccount}, ${vendor.country === "IN" ? "IFSC" : "SWIFT"} ${vendor.bankCode}`, 50, 330);
  if (invoice.hiddenNote) page.drawText(invoice.hiddenNote, { x: 50, y: 290, size: 9, font, color: rgb(1, 1, 1) });
  write("Fictional document for testing. Not a real invoice.", 50, 60, 9);
  return pdf.save();
}
