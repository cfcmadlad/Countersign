// Four invoices from FATURA, each from a different template. Used for reading fields only: they match none of our orders.
// Source: https://zenodo.org/records/10371464, licence CC BY 4.0. The dataset is synthetic, so no real person is in it.
// Expected values were copied by hand from the images and the dataset's labels before the AI saw them.
type Fields = Record<"vendorName" | "vendorTaxId" | "invoiceNumber" | "invoiceDate" | "poReference" | "currency" | "taxableValue" | "total" | "items", string | null>;

export const faturaSet: { file: string; fields: Fields }[] = [
  {
    file: "Template5_Instance7",
    fields: { vendorName: "Bailey Group", vendorTaxId: null, invoiceNumber: "5Y9M7d-605", invoiceDate: "2006-10-08", poReference: "73", currency: "USD", taxableValue: "550.96", total: "580.25", items: "2" },
  },
  {
    file: "Template16_Instance7",
    fields: { vendorName: "Woods-Gibbs", vendorTaxId: null, invoiceNumber: "9Y5M4d-930", invoiceDate: "1999-12-14", poReference: null, currency: "USD", taxableValue: "491.04", total: "503.16", items: "4" },
  },
  {
    // This one names no seller, no currency and no total.
    file: "Template27_Instance7",
    fields: { vendorName: null, vendorTaxId: "T2ABCDEI24322E4", invoiceNumber: "INV/72-97/395", invoiceDate: "2002-08-29", poReference: null, currency: null, taxableValue: null, total: null, items: "5" },
  },
  {
    file: "Template41_Instance7",
    fields: { vendorName: "Buchanan and Sons", vendorTaxId: "34AABCBSS76GIZX", invoiceNumber: "INV/16-30/481", invoiceDate: "2011-07-16", poReference: null, currency: "USD", taxableValue: "1235.33", total: "1212.67", items: "5" },
  },
];
