import { gstinCheckDigit } from "../rules/gstin.ts";

// Every company, tax ID, bank account, phone number and exchange rate here is made up.
const gstin = (first14: string) => first14 + gstinCheckDigit(first14);

export const settings = {
  companyName: "Nilgiri Motion Works Ltd",
  companyState: "29", // Karnataka
  toleranceBps: 200,
  toleranceCapMinor: 5_000_00,
  roundingMinor: 1_00,
  runsPerVisitorPerDay: 20,
  aiCallsPerDay: 400,
};

export const fxRates = [
  { base: "USD", quote: "INR", rateDate: "2026-10-01", rate: "89.10" },
  { base: "USD", quote: "INR", rateDate: "2026-11-01", rate: "89.45" },
  { base: "USD", quote: "INR", rateDate: "2026-12-01", rate: "90.00" },
];

type SeedVendor = {
  name: string; taxId: string; country: string; state: string | null;
  phone: string; email: string; bankAccount: string; bankCode: string;
};
export const vendors = {
  kaveri: { name: "Kaveri Precision Castings Pvt Ltd", taxId: gstin("29AAKCK4821M1Z"), country: "IN", state: "29", phone: "+91 00000 10001", email: "accounts@kaveri-castings.example", bankAccount: "004512007788", bankCode: "DEMO0000451" },
  sahyadri: { name: "Sahyadri Bearings & Seals Pvt Ltd", taxId: gstin("27AASCS7310P1Z"), country: "IN", state: "27", phone: "+91 00000 10002", email: "billing@sahyadri-bearings.example", bankAccount: "118200456012", bankCode: "DEMO0001182" },
  palar: { name: "Palar Steel Traders LLP", taxId: gstin("33AAQFP2946K1Z"), country: "IN", state: "33", phone: "+91 00000 10003", email: "accounts@palar-steel.example", bankAccount: "330910078245", bankCode: "DEMO0003309" },
  nandi: { name: "Nandi Facility Services LLP", taxId: gstin("29AANFN6157R1Z"), country: "IN", state: "29", phone: "+91 00000 10004", email: "billing@nandi-facility.example", bankAccount: "290066123390", bankCode: "DEMO0002900" },
  chambal: { name: "Chambal Packaging Industries Pvt Ltd", taxId: gstin("23AAECC8042J1Z"), country: "IN", state: "23", phone: "+91 00000 10005", email: "accounts@chambal-packaging.example", bankAccount: "230415566718", bankCode: "DEMO0002304" },
  tunga: { name: "Tunga Electricals Pvt Ltd", taxId: gstin("29AAFCT5529L1Z"), country: "IN", state: "29", phone: "+91 00000 10006", email: "accounts@tunga-electricals.example", bankAccount: "291177004526", bankCode: "DEMO0002911" },
  redwood: { name: "Redwood Motion Controls Inc.", taxId: "001234567", country: "US", state: null, phone: "+1 555 0107", email: "ar@redwood-motion.example", bankAccount: "7700124588", bankCode: "DEMOUS33" },
  alderbay: { name: "Alder Bay Software Inc.", taxId: "007654321", country: "US", state: null, phone: "+1 555 0108", email: "billing@alderbay-software.example", bankAccount: "7700998341", bankCode: "DEMOUS44" },
} satisfies Record<string, SeedVendor>;

export type VendorKey = keyof typeof vendors;

type SeedPo = {
  number: string; vendor: VendorKey; currency: string; status?: "closed"; recurring?: true; startDate: string;
  // The unit price is in rupees or dollars. The GST rate is only given when it is not the usual 18%.
  lines: [description: string, quantity: number, unitPrice: number, gstRate?: number][];
};
export const purchaseOrders: SeedPo[] = [
  { number: "PO-1042", vendor: "kaveri", currency: "INR", startDate: "2026-10-01", lines: [["Bearing housing, cast iron", 440, 1250], ["Motor end shield", 500, 900]] },
  { number: "PO-1043", vendor: "kaveri", currency: "INR", startDate: "2026-11-10", lines: [["Pump casing, ductile iron", 300, 2000]] },
  { number: "PO-1044", vendor: "sahyadri", currency: "INR", startDate: "2026-11-01", lines: [["Deep groove ball bearing 6205", 3000, 150]] },
  { number: "PO-1045", vendor: "sahyadri", currency: "INR", status: "closed", startDate: "2026-06-01", lines: [["Oil seal 45 mm", 2000, 150]] },
  { number: "PO-1046", vendor: "palar", currency: "INR", startDate: "2026-10-15", lines: [["Hot rolled steel sheet 3 mm, tonne", 20, 60000]] },
  { number: "PO-1047", vendor: "palar", currency: "INR", startDate: "2026-11-20", lines: [["Mild steel round bar 25 mm, tonne", 10, 80000]] },
  { number: "PO-1048", vendor: "nandi", currency: "INR", recurring: true, startDate: "2026-04-01", lines: [["Monthly housekeeping service", 12, 60000]] },
  { number: "PO-1049", vendor: "chambal", currency: "INR", startDate: "2026-11-15", lines: [["Corrugated box, medium, 5 ply", 5000, 50]] },
  { number: "PO-1050", vendor: "chambal", currency: "INR", startDate: "2026-11-15", lines: [["Corrugated box, large, 5 ply", 4000, 60]] },
  { number: "PO-1051", vendor: "tunga", currency: "INR", startDate: "2026-11-01", lines: [["Copper winding wire, kg", 500, 1100]] },
  { number: "PO-1052", vendor: "tunga", currency: "INR", status: "closed", startDate: "2026-07-01", lines: [["Motor control panel", 2, 90000]] },
  { number: "PO-1053", vendor: "redwood", currency: "USD", startDate: "2026-10-20", lines: [["Servo drive SD-200", 20, 1200]] },
  { number: "PO-1054", vendor: "redwood", currency: "USD", startDate: "2026-12-01", lines: [["Rotary encoder RE-40", 40, 240]] },
  { number: "PO-1055", vendor: "alderbay", currency: "USD", recurring: true, startDate: "2026-04-01", lines: [["CAD software subscription, monthly", 12, 1200]] },
  { number: "PO-1056", vendor: "nandi", currency: "INR", recurring: true, startDate: "2026-04-01", lines: [["Monthly security guard service", 12, 30000]] },
  {
    number: "PO-1057", vendor: "tunga", currency: "INR", startDate: "2026-12-05",
    lines: [
      ["MCB 3 pole, C curve, 32 A", 24, 640],
      ["Contactor 3 pole, 25 A, 230 V coil", 10, 1850],
      ["Copper control cable 4 core, 1.5 sq mm", 500, 78],
      ["PVC conduit 25 mm, 3 m length", 120, 92],
      ["LED batten light 20 W", 40, 320],
      ["PVC insulating tape 19 mm, roll", 100, 18],
      ["Solar lantern 10 W", 20, 1450, 5],
      ["Solar panel 100 W", 12, 3200, 5],
      ["Freight and delivery", 1, 2500],
    ],
  },
];

export type SeedInvoice = {
  vendor: VendorKey; number: string; date: string; po: string; currency: "INR" | "USD";
  tax: "cgst-sgst" | "igst" | "none"; period?: [start: string, end: string];
  lines: [description: string, quantity: number, unitPrice: number, gstRate?: number][];
};
// Oldest first. The decisions are not written here: the seed script runs the real rules on each one.
export const pastInvoices: SeedInvoice[] = [
  { vendor: "nandi", number: "NFS/26-27/107", date: "2026-10-31", po: "PO-1048", currency: "INR", tax: "cgst-sgst", period: ["2026-10-01", "2026-10-31"], lines: [["Monthly housekeeping service", 1, 60000]] },
  { vendor: "kaveri", number: "KPC/26-27/0311", date: "2026-11-05", po: "PO-1042", currency: "INR", tax: "cgst-sgst", lines: [["Bearing housing, cast iron", 160, 1250], ["Motor end shield", 150, 900]] },
  { vendor: "palar", number: "PST-882", date: "2026-11-12", po: "PO-1046", currency: "INR", tax: "igst", lines: [["Hot rolled steel sheet 3 mm, tonne", 8, 60000]] },
  { vendor: "palar", number: "PST-88 2", date: "2026-11-12", po: "PO-1046", currency: "INR", tax: "igst", lines: [["Hot rolled steel sheet 3 mm, tonne", 8, 60000]] },
  { vendor: "redwood", number: "RMC-20418", date: "2026-11-18", po: "PO-1053", currency: "USD", tax: "none", lines: [["Servo drive SD-200", 8, 1200]] },
  { vendor: "sahyadri", number: "INV-0987", date: "2026-11-20", po: "PO-1045", currency: "INR", tax: "igst", lines: [["Oil seal 45 mm", 400, 150]] },
  { vendor: "kaveri", number: "KPC/26-27/0367", date: "2026-11-26", po: "PO-1042", currency: "INR", tax: "cgst-sgst", lines: [["Bearing housing, cast iron", 124, 1250], ["Motor end shield", 200, 900]] },
  { vendor: "nandi", number: "NFS/26-27/118", date: "2026-11-30", po: "PO-1048", currency: "INR", tax: "cgst-sgst", period: ["2026-11-01", "2026-11-30"], lines: [["Monthly housekeeping service", 1, 60000]] },
  { vendor: "alderbay", number: "AB-7781", date: "2026-12-01", po: "PO-1055", currency: "USD", tax: "none", period: ["2026-12-01", "2026-12-31"], lines: [["CAD software subscription, monthly", 1, 1200]] },
  { vendor: "chambal", number: "CPI-5512", date: "2026-12-03", po: "PO-1049", currency: "INR", tax: "igst", lines: [["Corrugated box, medium, 5 ply", 2000, 50]] },
  { vendor: "tunga", number: "TE/1187", date: "2026-12-05", po: "PO-1051", currency: "INR", tax: "igst", lines: [["Copper winding wire, kg", 200, 1100]] },
  { vendor: "sahyadri", number: "INV-1023", date: "2026-12-10", po: "PO-1044", currency: "INR", tax: "igst", lines: [["Deep groove ball bearing 6205", 1000, 150]] },
  { vendor: "palar", number: "PST-911", date: "2026-12-15", po: "PO-1047", currency: "INR", tax: "igst", lines: [["Mild steel round bar 25 mm, tonne", 4, 80000]] },
];
