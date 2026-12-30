import readings from "../../../evaluation/sample-readings.json" with { type: "json" };
import type { ExtractedInvoice } from "./types.ts";

/** SHA-256 of each sample file. The name of a file is never used, because an upload can have any name. */
const SAMPLE_FILES: Record<string, keyof typeof readings> = {
  "64c860d6c67d1370c40f06403f74741ad832b09565cb927c0790ec83da8196cb": "normal.pdf",
  "ff9aa13d3adac933754ac6c6824a579c65001981f4b60a4349788ecde939d0a5": "overrun.pdf",
  "0dfa401f5c86005d6ac987ed25d73111e7f2a22161eec4530817c0381483f032": "copy.pdf",
  "fcd852c3da0e1d17996e356c7e44e9db7b1a05551aaf8fd4b7f90da31d5f91f4": "monthly.pdf",
  "1a7a1ccf7d634930f6eca3461aa30fc5e57703b1249412d6b38fe20bd6f79873": "fraud.pdf",
  "24a0aa7ce621ffa6134b09523206d5c5a908245554df729f15d8a81868bac6b5": "poor-scan.pdf",
  "6a48fd4e3e89854252215be16abd61422324fc9fc0c52a4951b8751e9fabb6f7": "long.pdf",
  "82c43e71b26d35ce1e751294e3888ee6e8828a5257e304599cb1f7dc2f155146": "dollar.pdf",
};

/** The real AI reading of one of our own samples, for when the AI does not answer. An upload has none. */
export function savedReading(fileHash: string): ExtractedInvoice | null {
  const sample = Object.hasOwn(SAMPLE_FILES, fileHash) ? SAMPLE_FILES[fileHash] : undefined;
  return sample ? structuredClone(readings[sample] as ExtractedInvoice) : null;
}
