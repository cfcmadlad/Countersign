// The invoices a visitor can try. Each goes through the same stages as an upload. What happens is up to the rules.
export const SAMPLES = [
  { file: "normal.pdf", title: "Matches its order", about: "Kaveri, PO-1043" },
  { file: "overrun.pdf", title: "Third bill on one order", about: "Kaveri, PO-1042" },
  { file: "copy.pdf", title: "Scanned copy", about: "Nandi, October" },
  { file: "monthly.pdf", title: "Monthly bill", about: "Nandi, December" },
  { file: "fraud.pdf", title: "New bank account", about: "Sahyadri, PO-1044" },
  { file: "poor-scan.pdf", title: "No order number", about: "Palar, scan" },
  { file: "long.pdf", title: "Long invoice", about: "Tunga, PO-1057" },
  { file: "dollar.pdf", title: "Dollar invoice", about: "Redwood, PO-1054" },
] as const;
