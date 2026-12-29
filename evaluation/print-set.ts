import type { PrintedInvoice } from "../scripts/draw-invoice.ts";

// Six invoices to print and then damage. The expected answers were written down before printing, by hand:
// nothing here was filled in by running the rules.
export type Expected = { decision: "APPROVE" | "HOLD" | "REJECT"; askedOf: "clerk" | "manager" | null; why: string };

export const printSet: { file: string; invoice: PrintedInvoice; expected: Expected }[] = [
  {
    file: "print-1",
    invoice: { vendor: "sahyadri", number: "INV-1041", date: "2026-12-22", po: "PO-1044", currency: "INR", tax: "igst", layout: "band", lines: [["Deep groove ball bearing 6205", 500, 150]] },
    expected: { decision: "APPROVE", askedOf: null, why: "Everything matches the order." },
  },
  {
    file: "print-2",
    invoice: { vendor: "palar", number: "PST-934", date: "2026-12-23", po: "PO-1047", currency: "INR", tax: "igst", layout: "plain", lines: [["Mild steel round bar 25 mm, tonne", 2, 88000]] },
    expected: { decision: "HOLD", askedOf: "manager", why: "The price is 88,000 a tonne. The order says 80,000." },
  },
  {
    file: "print-3",
    invoice: { vendor: "chambal", number: "CPI-5540", date: "2026-12-21", po: null, currency: "INR", tax: "igst", layout: "band", lines: [["Corrugated box, 5 ply", 1200, 50]] },
    expected: { decision: "HOLD", askedOf: "clerk", why: "No order number, and two open orders for boxes could fit." },
  },
  {
    file: "print-4",
    invoice: { vendor: "tunga", number: "TE/1215", date: "2026-12-24", po: "PO-1051", currency: "INR", tax: "cgst-sgst", bankAccount: "601288340917", layout: "plain", lines: [["Copper winding wire, kg", 100, 1100]] },
    expected: { decision: "HOLD", askedOf: "manager", why: "The bank account is not the one on file." },
  },
  {
    file: "print-5",
    invoice: { vendor: "redwood", number: "RMC-20466", date: "2026-12-18", po: "PO-1054", currency: "USD", tax: "none", layout: "plain", lines: [["Rotary encoder RE-40", 10, 240]] },
    expected: { decision: "APPROVE", askedOf: null, why: "Everything matches the order. Foreign vendor, no GST." },
  },
  {
    file: "print-6",
    invoice: { vendor: "sahyadri", number: "INV-1O23", date: "2026-12-10", po: "PO-1044", currency: "INR", tax: "igst", layout: "band", lines: [["Deep groove ball bearing 6205", 1000, 150]] },
    expected: { decision: "REJECT", askedOf: null, why: "A copy of INV-1023, which was approved. The zero is a letter O." },
  },
];
