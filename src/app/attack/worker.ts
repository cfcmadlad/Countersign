import { attack, type Report, type Target } from "../../lib/attacker/attack.ts";

// Runs beside the page, so the page stays usable while the rules are tried.
export type Job = { target: Target; attempts: number; seed: number };
export type Progress = { report: Report; done: boolean; ms: number };

self.onmessage = ({ data }: MessageEvent<Job>) => {
  const start = performance.now();
  const search = attack(data.target, data);
  for (;;) {
    const { value, done } = search.next();
    self.postMessage({ report: value, done: !!done, ms: performance.now() - start } satisfies Progress);
    if (done) return;
  }
};
