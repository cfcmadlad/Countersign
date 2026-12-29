// The invoices a visitor can try. Each goes through the same steps as an upload. What happens is up to the rules.
export const SAMPLES = [
  { file: "normal.pdf", title: "Everyday invoice", about: "100 pump casings, ordered on PO-1043" },
  { file: "overrun.pdf", title: "Third invoice on one order", about: "PO-1042 already has two approved invoices" },
  { file: "copy.pdf", title: "October bill, sent again", about: "Rescanned, with a number that looks slightly different" },
  { file: "monthly.pdf", title: "December bill", about: "Same vendor and amount as October, for a new month" },
  { file: "fraud.pdf", title: "Looks perfect", about: "Right vendor, order and amount. Look closer" },
  { file: "poor-scan.pdf", title: "Poor scan, no order number", about: "Steel that could belong to two open orders" },
  { file: "long.pdf", title: "Tunga, electrical items", about: "2 pages, PO-1057" },
  { file: "dollar.pdf", title: "Redwood, rotary encoders", about: "PO-1054" },
] as const;
