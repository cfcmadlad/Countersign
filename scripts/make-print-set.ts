import { writeFile } from "node:fs/promises";
import { printSet } from "../evaluation/print-set.ts";
import { drawInvoice } from "./draw-invoice.ts";

for (const { file, invoice } of printSet) await writeFile(`evaluation/print/${file}.pdf`, await drawInvoice(invoice));
console.log(`Wrote ${printSet.length} files to evaluation/print`);
