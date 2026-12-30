import { createHash, randomUUID } from "node:crypto";
import type { Db } from "../db/client.ts";
import { PublicError } from "../errors.ts";
import { stageRunner } from "./stages.ts";

export const MAX_FILE_BYTES = 4 * 1024 * 1024; // Vercel accepts request bodies up to 4.5 MB
const MAX_STORED_BYTES = 800 * 1024 * 1024; // the free plan has 1 GB

export type StoreFile = (path: string, file: Uint8Array) => Promise<void>;

/** Checks an upload, stores it and creates its run. An exact copy of an approved file is rejected here, without using the AI. */
export async function receive(sql: Db, storeFile: StoreFile, workspaceId: string, fileName: string, file: Uint8Array) {
  if (file.length === 0) throw new PublicError("This file is empty.");
  if (file.length > MAX_FILE_BYTES) throw new PublicError("This file is larger than 4 MB.");
  if (!Buffer.from(file.subarray(0, 1024)).includes("%PDF-")) throw new PublicError("This is not a PDF file.");

  const runId = randomUUID();
  const fileHash = createHash("sha256").update(file).digest("hex");
  const filePath = `${workspaceId}/${runId}.pdf`;
  await sql.begin(async (tx) => {
    // One upload at a time per visitor, so that two at once cannot both pass the limit.
    await tx`select pg_advisory_xact_lock(hashtext(${workspaceId}))`;
    const [used] = await tx<{ visitorRuns: number; allRuns: number; storedBytes: number; visitorLimit: number; dailyLimit: number }[]>`
      select (select count(*) from runs where workspace_id = ${workspaceId} and created_at > now() - interval '1 day') as visitor_runs,
             (select count(*) from runs where workspace_id is not null and created_at > now() - interval '1 day') as all_runs,
             (select coalesce(sum(file_size), 0)::bigint from runs) as stored_bytes,
             s.runs_per_visitor_per_day as visitor_limit, s.ai_calls_per_day as daily_limit
      from settings s order by version desc limit 1`;
    if (!used) throw new Error("The settings table is empty. Run the seed script.");
    if (used.visitorRuns >= used.visitorLimit) throw new PublicError(`Limit of ${used.visitorLimit} invoices a day reached. Resets within 24 hours.`);
    if (used.allRuns >= used.dailyLimit || used.storedBytes + file.length > MAX_STORED_BYTES) {
      throw new PublicError("Daily limit reached. Resets within 24 hours.");
    }
    await tx`insert into runs ${tx({ id: runId, workspaceId, fileName: fileName.slice(0, 120), fileHash, filePath, fileSize: file.length })}`;
  });

  const inputs = { fileName, bytes: file.length };
  const stages = stageRunner(sql, runId, 1);
  try {
    const finished = await stages.run("receive", inputs, async () => {
      const [[copy]] = await Promise.all([
        sql<{ id: string; number: string | null; date: string | null }[]>`
          select r.id, i.number, i.invoice_date as date from runs r left join invoices i on i.run_id = r.id
          where r.file_hash = ${fileHash} and r.decision = 'APPROVE' and (r.workspace_id is null or r.workspace_id = ${workspaceId}) limit 1`,
        storeFile(filePath, file),
      ]);
      const size = `PDF, ${Math.max(1, Math.round(file.length / 1024))} KB.`;
      if (!copy) return { summary: `${size} This file has not been approved before.`, outputs: { fileHash }, value: false };
      const sentence = `Rejected. Same file as ${copy.number ?? "an earlier invoice"}, ${copy.date ? `dated ${copy.date}` : "no readable date"}, already approved.`;
      await sql.begin(async (tx) => {
        await tx`update runs set status = 'done', decision = 'REJECT', sentence = ${sentence}, finished_at = now() where id = ${runId}`;
        await tx`insert into audit_events ${tx({ runId, actor: "File check", action: "REJECT", reason: sentence })}`;
      });
      return { summary: sentence, outputs: { fileHash, earlierRun: copy.id }, value: true };
    });
    await stages.finish();
    return { runId, finished };
  } catch (error) {
    await failRun(sql, runId, error);
    return { runId, finished: true };
  }
}

/** Marks a run as failed. A decision that was already made stays. */
export async function failRun(sql: Db, runId: string, error: unknown) {
  if (!(error instanceof PublicError)) console.error(`Run ${runId} failed`, error);
  await sql`
    update runs set status = 'failed', finished_at = now(),
      sentence = (select summary from run_stages where run_id = ${runId} and status = 'failed' order by started_at desc limit 1)
    where id = ${runId} and status = 'running'`;
}
