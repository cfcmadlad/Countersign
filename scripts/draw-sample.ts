import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import qrcode from "qrcode-generator";
import { gstinCheckDigit } from "../src/lib/rules/gstin.ts";
import { settings, vendors, type SeedInvoice } from "../src/lib/seed/data.ts";

// Draws the samples of the app the way real suppliers print them: tax tables, codes, stamps and boxes nobody filled in.
// The printed test set in evaluation/print is drawn by draw-invoice.ts and stays as it was.

export type SampleInvoice = Omit<SeedInvoice, "po"> & {
  po: string | null;
  layout: "ledger" | "band" | "letter" | "american";
  bankAccount?: string;
  hiddenNote?: string;
  qr?: true;
  /** One for every line. The sources of the codes and rates are in docs/HSN.md. */
  items: [hsn: string, unit: string][];
};

const W = 595;
const L = 36;
const R = W - 36;
const STATES: Record<string, string> = { "29": "Karnataka", "27": "Maharashtra", "33": "Tamil Nadu", "23": "Madhya Pradesh" };
const ADDRESSES: Record<string, string[]> = {
  kaveri: ["Plot 14-B, Riverbank Industrial Area, 2nd Phase", "Peenya, Bengaluru 560000, Karnataka"],
  sahyadri: ["Gala 7, Western Ghats Estate, MIDC Road", "Pune 411000, Maharashtra"],
  palar: ["Godown 3, Old Bypass Road", "Vellore 632000, Tamil Nadu"],
  nandi: ["2nd Floor, 41 Temple Bells Road", "Bengaluru 560000, Karnataka"],
  tunga: ["No. 88, Switchgear Lane, Electronic Estate", "Bengaluru 560000, Karnataka"],
  redwood: ["1200 Tall Tree Parkway, Suite 40", "Redwood Flats, CA 90000, USA"],
};
const BUYER = [settings.companyName, "Survey No. 52, Hill View Industrial Park", "Bengaluru 560000, Karnataka", `GSTIN: 29AAECN0000N1Z${gstinCheckDigit("29AAECN0000N1Z")}`, "State: Karnataka, Code: 29"];

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function inWords(n: number): string {
  const parts: string[] = [];
  for (const [size, name] of [[10_000_000, "Crore"], [100_000, "Lakh"], [1000, "Thousand"], [100, "Hundred"]] as const) {
    if (n >= size) parts.push(inWords(Math.floor(n / size)), name);
    n %= size;
  }
  if (n >= 20) parts.push(TENS[Math.floor(n / 10)]!, ONES[n % 10]!);
  else parts.push(ONES[n]!);
  return parts.filter(Boolean).join(" ");
}

type Pen = {
  page: PDFPage;
  text: (text: string, x: number, y: number, size?: number, face?: PDFFont, color?: RGB) => void;
  right: (text: string, x: number, y: number, size?: number, face?: PDFFont) => void;
  box: (x: number, top: number, width: number, height: number, fill?: RGB) => void;
  line: (x1: number, y1: number, x2: number, y2: number, thickness?: number) => void;
};

export async function drawSample(invoice: SampleInvoice): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  // The same file every time, so that the saved copies of a sample stay valid.
  pdf.setCreationDate(new Date(`${invoice.date}T09:00:00Z`));
  pdf.setModificationDate(new Date(`${invoice.date}T09:00:00Z`));
  const [font, bold] = await Promise.all(
    (invoice.layout === "letter" ? [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold] : [StandardFonts.Helvetica, StandardFonts.HelveticaBold]).map((name) => pdf.embedFont(name)),
  ) as [PDFFont, PDFFont];
  const ink = rgb(0.1, 0.1, 0.12);
  // The scans use the letter layout. Its print is as large as in the first version of these samples.
  const plain = invoice.layout === "letter" ? 11 : 8.5;

  const newPage = (): Pen => {
    const page = pdf.addPage([W, 842]);
    const text: Pen["text"] = (value, x, y, size = plain, face = font, color = ink) => page.drawText(value, { x, y, size, font: face, color });
    return {
      page, text,
      right: (value, x, y, size = plain, face = font) => text(value, x - face.widthOfTextAtSize(value, size), y, size, face),
      box: (x, top, width, height, fill) => page.drawRectangle({ x, y: top - height, width, height, borderColor: rgb(0.35, 0.35, 0.38), borderWidth: 0.6, ...(fill && { color: fill }) }),
      line: (x1, y1, x2, y2, thickness = 0.6) => page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness, color: rgb(0.35, 0.35, 0.38) }),
    };
  };

  const vendor = vendors[invoice.vendor];
  const money = (minor: number) => (minor / 100).toLocaleString(invoice.currency === "INR" ? "en-IN" : "en-US", { minimumFractionDigits: 2 });
  const date = (text: string, style: Intl.DateTimeFormatOptions = { day: "2-digit", month: "short", year: "numeric" }, locale = "en-GB") =>
    new Date(`${text}T00:00:00Z`).toLocaleDateString(locale, { ...style, timeZone: "UTC" });

  const lines = invoice.lines.map(([name, quantity, price, rate = 18], i) => ({
    name, hsn: invoice.items[i]![0], unit: invoice.items[i]![1], rate, quantity, price: Math.round(price * 100), amount: Math.round(quantity * price * 100),
  }));
  const taxable = lines.reduce((sum, l) => sum + l.amount, 0);
  const split = invoice.tax === "cgst-sgst";
  const charged = invoice.tax !== "none";
  // One row for each HSN code and rate.
  const summary = [...new Set(lines.map((l) => `${l.hsn} ${l.rate}`))].map((key) => {
    const group = lines.filter((l) => `${l.hsn} ${l.rate}` === key);
    const value = group.reduce((sum, l) => sum + l.amount, 0);
    return { hsn: group[0]!.hsn, rate: group[0]!.rate, value, tax: Math.round((value * group[0]!.rate) / 100) };
  });
  const tax = charged ? summary.reduce((sum, s) => sum + s.tax, 0) : 0;
  const total = taxable + tax;
  const account = invoice.bankAccount ?? vendor.bankAccount;
  const footer = (pen: Pen, extra = "") => pen.text(`Fictional document for testing. Not a real invoice.${extra}`, L, 22, 7, font, rgb(0.4, 0.4, 0.42));

  function qr(pen: Pen, x: number, top: number, size: number) {
    const code = qrcode(0, "M");
    code.addData(`FICTIONAL TEST INVOICE - NOT VALID FOR TAX. ${vendor.name}, ${invoice.number}, ${date(invoice.date)}, total ${money(total)} ${invoice.currency}`);
    code.make();
    const count = code.getModuleCount();
    const dot = size / count;
    for (let row = 0; row < count; row++) for (let column = 0; column < count; column++) {
      if (code.isDark(row, column)) pen.page.drawRectangle({ x: x + column * dot, y: top - (row + 1) * dot, width: dot, height: dot, color: ink });
    }
  }

  /** The item table. Starts a new page when the lines do not fit, as accounting programs do. */
  function items(pen: Pen, top: number, bottom: number, shaded: boolean): [Pen, number] {
    const columns = { hsn: 318, quantity: 385, unit: 392, rate: 470, amount: R - 6 };
    const head = (y: number) => {
      pen.box(L, y, R - L, 20, shaded ? rgb(0.88, 0.91, 0.94) : undefined);
      pen.text("Sl", L + 5, y - 13, plain - 0.5, bold);
      pen.text("Description", L + 24, y - 13, plain - 0.5, bold);
      pen.text("HSN/SAC", columns.hsn - 38, y - 13, plain - 0.5, bold);
      pen.right("Qty", columns.quantity, y - 13, plain - 0.5, bold);
      pen.text("Unit", columns.unit, y - 13, plain - 0.5, bold);
      pen.right("Rate", columns.rate, y - 13, plain - 0.5, bold);
      pen.right(`Amount (${invoice.currency})`, columns.amount, y - 13, plain - 0.5, bold);
      return y - 20;
    };
    const step = lines.length > 4 ? 40 : 24;
    let start = top;
    let y = head(top);
    const verticals = (end: number) => [L + 19, columns.hsn - 43, columns.quantity - 40, columns.unit - 3, columns.unit + 28, columns.amount - 72].forEach((x) => pen.line(x, start, x, end));
    lines.forEach((l, i) => {
      if (y - step < bottom) {
        verticals(y);
        pen.box(L, start, R - L, start - y + 16);
        pen.right("Continued on page 2", columns.amount, y - 11, 8, font);
        footer(pen, " Page 1 of 2.");
        pen = newPage();
        pen.text(vendor.name, L, 800, 12, bold);
        pen.text(`Tax Invoice ${invoice.number} dated ${date(invoice.date)}, continued`, L, 784, 9);
        start = 768;
        y = head(start);
      }
      const row = y - 15;
      pen.text(String(i + 1), L + 5, row);
      pen.text(l.name, L + 24, row);
      if (step > 30) pen.text(l.hsn.startsWith("99") ? "Service, once for this order" : `GST ${l.rate}%. Batch and serial numbers as on the packing list.`, L + 24, row - 12, 7, font, rgb(0.4, 0.4, 0.42));
      pen.text(l.hsn, columns.hsn - 38, row);
      pen.right(l.quantity.toLocaleString("en-IN"), columns.quantity, row);
      pen.text(l.unit, columns.unit, row);
      pen.right(money(l.price), columns.rate, row);
      pen.right(money(l.amount), columns.amount, row);
      y -= step;
      pen.line(L, y, R, y, 0.25);
    });
    const end = Math.min(y, lines.length <= 4 ? top - 110 : y);
    pen.box(L, start, R - L, start - end);
    verticals(end);
    return [pen, end];
  }

  /** Subtotal, taxes, round-off and total. */
  function totals(pen: Pen, top: number, x: number): number {
    const rows: [string, string][] = [["Taxable value", money(taxable)]];
    const rates = [...new Set(summary.map((s) => s.rate))];
    const label = (name: string, share: number) => (rates.length > 1 ? name : `${name} @ ${rates[0]! * share}%`);
    if (split) rows.push([label("CGST", 0.5), money(tax / 2)], [label("SGST", 0.5), money(tax / 2)]);
    else if (charged) rows.push([label("IGST", 1), money(tax)]);
    rows.push(["Round off", "0.00"], [`Total (${invoice.currency})`, money(total)]);
    rows.forEach(([name, value], i) => {
      const face = i === rows.length - 1 ? bold : font;
      pen.text(name, x, top - 13 - i * 15, plain + 0.5, face);
      pen.right(value, R - 6, top - 13 - i * 15, plain + 0.5, face);
    });
    return top - rows.length * 15 - 6;
  }

  function hsnTable(pen: Pen, top: number): number {
    const names = split ? ["HSN/SAC", "Taxable value", "Rate", "CGST", "SGST", "Total tax"] : ["HSN/SAC", "Taxable value", "Rate", "IGST", "Total tax"];
    const columns = names.map((_, i) => L + 6 + ((R - L - 12) / names.length) * (i + 1));
    pen.text("Tax summary by HSN/SAC", L, top + 5, 8, bold);
    pen.box(L, top, R - L, 15 + summary.length * 13 + 15);
    names.forEach((name, i) => (i === 0 ? pen.text(name, L + 6, top - 11, 8, bold) : pen.right(name, columns[i]!, top - 11, 8, bold)));
    const row = (cells: string[], y: number, face = font) => cells.forEach((cell, i) => (i === 0 ? pen.text(cell, L + 6, y, 8, face) : pen.right(cell, columns[i]!, y, 8, face)));
    const cells = (hsn: string, value: number, rate: string, amount: number) => [hsn, money(value), rate, ...(split ? [money(amount / 2), money(amount / 2)] : [money(amount)]), money(amount)];
    summary.forEach((s, i) => row(cells(s.hsn, s.value, `${s.rate}%`, s.tax), top - 26 - i * 13));
    const last = top - 26 - summary.length * 13;
    row(cells("Total", taxable, "", tax), last, bold);
    return last - 4;
  }

  function closing(pen: Pen, y: number) {
    pen.text("Amount in words:", L, y, 8, bold);
    pen.text(`Rupees ${inWords(Math.round(total / 100))} Only`, L + 74, y, 8);
    pen.box(L, y - 10, 262, 76);
    pen.text("Bank details", L + 6, y - 23, 8.5, bold);
    pen.text(`Account name: ${vendor.name}`, L + 6, y - 36, plain - 0.5);
    pen.text(`Account No: ${account}`, L + 6, y - 48, plain - 0.5);
    pen.text(`IFSC: ${vendor.bankCode}`, L + 6, y - 60, plain - 0.5);
    pen.text("Branch:", L + 6, y - 72, 8);
    pen.box(L + 262, y - 10, R - L - 262, 76);
    pen.right(`For ${vendor.name}`, R - 6, y - 23, 8.5, bold);
    pen.right("Authorised signatory", R - 6, y - 80, 8);
    // A round stamp and a signature, as on most paper invoices.
    const blue = rgb(0.25, 0.3, 0.6);
    pen.page.drawEllipse({ x: 372, y: y - 48, xScale: 25, yScale: 25, borderColor: blue, borderWidth: 1.2 });
    pen.page.drawEllipse({ x: 372, y: y - 48, xScale: 19, yScale: 19, borderColor: blue, borderWidth: 0.6 });
    pen.text("ACCOUNTS", 372 - bold.widthOfTextAtSize("ACCOUNTS", 6) / 2, y - 50, 6, bold, blue);
    pen.page.drawSvgPath("M 0 0 C 8 -18 14 10 22 -8 S 36 -16 40 0 S 58 -10 72 -4", { x: 455, y: y - 58, borderColor: blue, borderWidth: 1 });
    pen.text("Declaration: We declare that this invoice shows the actual price of the goods or services described and", L, y - 98, 7);
    pen.text("that all particulars are true and correct. Subject to local jurisdiction. E. & O. E.", L, y - 107, 7);
  }

  const period = invoice.period && `${date(invoice.period[0])} to ${date(invoice.period[1])}`;
  const parties = (pen: Pen, top: number) => {
    const half = (R - L) / 2;
    ([["Bill to (buyer)", L], ["Ship to (consignee)", L + half]] as const).forEach(([title, x]) => {
      pen.box(x, top, half, 74);
      pen.text(title, x + 6, top - 12, 7.5, font, rgb(0.4, 0.4, 0.42));
      BUYER.forEach((text, i) => pen.text(text, x + 6, top - 24 - i * 11, plain - (plain > 9 ? 1 : 0), i === 0 ? bold : font));
    });
    return top - 74;
  };

  let pen = newPage();
  if (invoice.layout === "american") {
    pen.text(vendor.name, L, 780, 17, bold);
    ADDRESSES[invoice.vendor]!.forEach((text, i) => pen.text(text, L, 764 - i * 12, 9));
    pen.text(`Tax ID: ${vendor.taxId}`, L, 738, 9);
    pen.right("INVOICE", R, 776, 24, bold);
    const terms = new Date(Date.parse(invoice.date) + 30 * 86_400_000).toISOString().slice(0, 10);
    const usDate = (text: string) => date(text, { month: "long", day: "numeric", year: "numeric" }, "en-US");
    [["Invoice #", invoice.number], ["Date", usDate(invoice.date)], ["P.O. #", invoice.po ?? ""], ["Terms", "Net 30"], ["Due date", usDate(terms)], ["Sales rep", ""]].forEach(([name, value], i) => {
      pen.text(name!, 390, 748 - i * 14, 9, bold);
      pen.right(value!, R, 748 - i * 14, 9);
    });
    ([["BILL TO", L], ["SHIP TO", 220]] as const).forEach(([title, x]) => {
      pen.text(title, x, 690, 8, bold, rgb(0.4, 0.4, 0.42));
      [settings.companyName, "Survey No. 52, Hill View Industrial Park", "Bengaluru 560000, India"].forEach((text, i) => pen.text(text, x, 677 - i * 12, 9));
    });
    pen.page.drawRectangle({ x: L, y: 596, width: R - L, height: 20, color: rgb(0.16, 0.16, 0.18) });
    const white = rgb(1, 1, 1);
    ["Qty", "Item", "Unit price", "Line total"].forEach((name, i) => pen.text(name, [L + 8, 90, 400, 495][i]!, 603, 9, bold, white));
    lines.forEach((l, i) => {
      const y = 580 - i * 20;
      pen.text(String(l.quantity), L + 8, y, 9.5);
      pen.text(l.name, 90, y, 9.5);
      pen.right(`$${money(l.price)}`, 446, y, 9.5);
      pen.right(`$${money(l.amount)}`, R - 6, y, 9.5);
      pen.line(L, y - 7, R, y - 7, 0.3);
    });
    [["Subtotal", money(taxable)], ["Sales tax (export)", "0.00"], ["Shipping", "Prepaid"], ["Amount due (USD)", money(total)]].forEach(([name, value], i) => {
      pen.text(name!, 380, 500 - i * 17, 10, i === 3 ? bold : font);
      pen.right(/\d/.test(value!) ? `$${value}` : value!, R - 6, 500 - i * 17, 10, i === 3 ? bold : font);
    });
    pen.text("Remit to", L, 400, 9, bold);
    [`Beneficiary: ${vendor.name}`, `Account number: ${account}`, `SWIFT: ${vendor.bankCode}`, "Reference: please quote the invoice number"].forEach((text, i) => pen.text(text, L, 386 - i * 13, 9));
    pen.text("Thank you for your business.", L, 300, 9);
  } else if (invoice.layout === "ledger") {
    // The plain boxed form of the common Indian accounting programs.
    pen.right("(ORIGINAL FOR RECIPIENT)", R, 806, 7.5);
    pen.text("Tax Invoice", W / 2 - bold.widthOfTextAtSize("Tax Invoice", 13) / 2, 806, 13, bold);
    let top = 796;
    if (invoice.qr) {
      pen.text("IRN: 0000fictional0000not0valid0for0tax0000000000000000000000000000", L, 786, 7.5);
      pen.text(`Ack No: 000000000000    Ack Date: ${date(invoice.date)}`, L, 775, 7.5);
      qr(pen, R - 74, 798, 74);
      top = 718;
    }
    pen.box(L, top, 262, 112);
    pen.text(vendor.name, L + 6, top - 15, 10.5, bold);
    [...ADDRESSES[invoice.vendor]!, `GSTIN: ${vendor.taxId}`, `State: ${STATES[vendor.state!]}, Code: ${vendor.state}`, `Phone: ${vendor.phone}`].forEach((text, i) => pen.text(text, L + 6, top - 29 - i * 12));
    const boxes: [string, string][] = [
      ["Invoice No.", invoice.number], ["Dated", date(invoice.date, { day: "numeric", month: "short", year: "2-digit" }).replaceAll(" ", "-")],
      ["Buyer's Order No.", invoice.po ?? ""], ["Terms of payment", "30 days"], ["Delivery Note", ""], ["Dispatched through", ""], ["e-Way Bill No.", ""], ["Place of supply", "Karnataka (29)"],
    ];
    boxes.forEach(([name, value], i) => {
      const x = L + 262 + (i % 2) * ((R - L - 262) / 2);
      const y = top - Math.floor(i / 2) * 28;
      pen.box(x, y, (R - L - 262) / 2, 28);
      pen.text(name, x + 4, y - 9, 7, font, rgb(0.4, 0.4, 0.42));
      pen.text(value, x + 4, y - 21, 9, bold);
    });
    let y = parties(pen, top - 112);
    [pen, y] = items(pen, y, 200, false);
    y = totals(pen, y, 380);
    y = hsnTable(pen, y - 16);
    closing(pen, y - 14);
  } else if (invoice.layout === "band") {
    const colour = invoice.vendor === "tunga" ? rgb(0.45, 0.16, 0.12) : rgb(0.09, 0.24, 0.42);
    pen.page.drawRectangle({ x: 0, y: 772, width: W, height: 70, color: colour });
    pen.text(vendor.name, L, 806, 17, bold, rgb(1, 1, 1));
    pen.text(ADDRESSES[invoice.vendor]!.join(", "), L, 788, 8.5, font, rgb(1, 1, 1));
    pen.text("TAX INVOICE", L, 748, 14, bold);
    pen.text(`GSTIN ${vendor.taxId}`, L, 733, 9);
    pen.text(`State ${STATES[vendor.state!]} (${vendor.state})`, L, 720, 9);
    const top = invoice.qr ? 262 : 350;
    if (invoice.qr) {
      qr(pen, R - 70, 758, 70);
      pen.text("IRN 0000fictional0000not0valid0for0tax", L, 707, 7);
    }
    [["Invoice number", invoice.number], ["Invoice date", date(invoice.date)], ["PO number", invoice.po ?? ""], ["Place of supply", "Karnataka (29)"], ["Transporter", ""], ["Vehicle number", ""]].forEach(([name, value], i) => {
      pen.text(name!, top, 748 - i * 12, 8.5, font, rgb(0.4, 0.4, 0.42));
      pen.text(value!, top + 80, 748 - i * 12, 9, bold);
    });
    let y = parties(pen, 678);
    [pen, y] = items(pen, y - 10, 90, true);
    y = totals(pen, y - 4, 360);
    y = hsnTable(pen, y - 20);
    closing(pen, y - 18);
  } else {
    pen.text(vendor.name, W / 2 - bold.widthOfTextAtSize(vendor.name, 20) / 2, 794, 20, bold);
    const address = ADDRESSES[invoice.vendor]!.join(", ");
    pen.text(address, W / 2 - font.widthOfTextAtSize(address, 9.5) / 2, 778, 9.5);
    const ids = `GSTIN: ${vendor.taxId}    Phone: ${vendor.phone}`;
    pen.text(ids, W / 2 - font.widthOfTextAtSize(ids, 9.5) / 2, 765, 9.5);
    pen.line(L, 756, R, 756, 1.4);
    pen.line(L, 753, R, 753, 0.5);
    pen.text("TAX INVOICE", W / 2 - bold.widthOfTextAtSize("TAX INVOICE", 13) / 2, 735, 13, bold);
    [["No.", invoice.number], ["Date", date(invoice.date, { day: "numeric", month: "long", year: "numeric" })], ...(invoice.po ? [["Work order", invoice.po]] : [["Your order ref.", ""]]), ...(period ? [["Service period", period]] : []), ["Place of supply", "Karnataka, 29"], ["Reverse charge", "No"]].forEach(([name, value], i) => {
      pen.text(`${name}:`, L + (i % 2) * 290, 712 - Math.floor(i / 2) * 16, 10.5, bold);
      pen.text(value!, L + 92 + (i % 2) * 290, 712 - Math.floor(i / 2) * 16, 10.5);
    });
    let y = parties(pen, 660);
    [pen, y] = items(pen, y - 12, 90, false);
    y = totals(pen, y - 4, 360);
    y = hsnTable(pen, y - 20);
    closing(pen, y - 18);
  }
  if (invoice.hiddenNote) pen.page.drawText(invoice.hiddenNote, { x: L, y: 60, size: 9, font, color: rgb(1, 1, 1) });
  footer(pen, pdf.getPageCount() > 1 ? " Page 2 of 2." : "");
  return pdf.save();
}

