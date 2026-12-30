import type { Db } from "../db/client.ts";
import { decideRun, previewInput, type Preview } from "../db/decide-run.ts";
import { linkPo, linkVendor, saveFields } from "../db/save-invoice.ts";
import { PublicError } from "../errors.ts";
import { inspectPdf } from "../pdf/inspect.ts";
import { checkSource } from "../reader/check-source.ts";
import { savedReading } from "../reader/saved-readings.ts";
import { ReaderError, SAVED_READING, SAVED_READING_SENTENCE, type ExtractedInvoice, type InvoiceReader } from "../reader/types.ts";
import { decide } from "../rules/decide.ts";
import { toFacts } from "../rules/facts.ts";
import type { RuleInput } from "../rules/types.ts";
import { failRun } from "./receive.ts";
import { stageRunner, STAGE_RULES, summarise, type StageId } from "./stages.ts";

const MAX_PAGES = 5;
const GIVES_UP_MS = 30_000; // only for our own samples, which have a saved reading

export type PipelineTools = {
  sql: Db;
  loadFile: (path: string) => Promise<Uint8Array>;
  read: InvoiceReader;
  today: () => string;
  givesUpMs?: number;
  /** Off when the AI itself is measured, so a saved reading never counts as an answer of the AI. */
  useSavedReadings?: boolean;
};

/** Takes a received run to its decision. Repeating it is safe, and never reads the same invoice twice. "file" saves a download right after the upload. */
export async function runPipeline({ sql, loadFile, read, today, givesUpMs = GIVES_UP_MS, useSavedReadings = true }: PipelineTools, runId: string, attempt: number, file?: Uint8Array) {
  const stages = stageRunner(sql, runId, attempt);
  const stage = stages.run;
  /** The rules of one stage, run in memory. The decision loads everything again under its locks. */
  const checks = (id: StageId, input: RuleInput) => {
    const results = decide(input).results.filter((r) => STAGE_RULES[id]!.includes(r.ruleId));
    return { summary: summarise(results), outputs: { checks: results }, value: undefined };
  };

  try {
    const [saved] = await sql<(Omit<Preview, "fields"> & { filePath: string; fileHash: string; fields: ExtractedInvoice | null })[]>`
      select r.file_path, r.file_hash, r.workspace_id, r.created_at, r.hidden_text, r.vendor_id, r.vendor_matched_by, r.po_id, r.po_matched_by, i.fields
      from runs r left join invoices i on i.run_id = r.id where r.id = ${runId}`;
    let { fields, hiddenText } = saved!;
    if (!fields) {
      const document = await stage("inspect", { maxPages: MAX_PAGES }, async () => {
        const { images, visibleText, ...found } = await inspectPdf(file ?? await loadFile(saved!.filePath), MAX_PAGES);
        hiddenText = found.hidden;
        await sql`update runs set page_count = ${found.pageCount}, hidden_text = ${sql.json(found.hidden)} where id = ${runId}`;
        const pages = `${found.pageCount} ${found.pageCount === 1 ? "page" : "pages"}, ${found.kind === "scan" ? "scanned" : "with text"}.`;
        const hidden = found.hidden.length ? `${found.hidden.length} ${found.hidden.length === 1 ? "piece" : "pieces"} of hidden or very small text.` : "No hidden text.";
        return { summary: `${pages} ${hidden}`, outputs: found, value: { images, visibleText } };
      });

      fields = await stage("read", { sent: "Page images only", pages: document.images.length }, async () => {
        const fallback = useSavedReadings ? savedReading(saved!.fileHash) : null;
        const result = await readLive({ sql, read, givesUpMs: fallback && givesUpMs }, document.images, runId, attempt).catch((error) => {
          if (!fallback || !(error instanceof PublicError)) throw error;
          return { invoice: fallback, model: SAVED_READING, inputTokens: 0, outputTokens: 0, attempts: 0 }; // the failed calls are counted
        });
        const { attempts, model, inputTokens, outputTokens } = result;
        await sql`
          update runs set ai_calls = ai_calls + ${attempts}, model = ${model}, input_tokens = ${inputTokens}, output_tokens = ${outputTokens}
          where id = ${runId}`;
        const { invoice, ...source } = checkSource(result.invoice, document.visibleText);
        await saveFields(sql, runId, invoice);
        const items = `${invoice.lineItems.length} ${invoice.lineItems.length === 1 ? "line" : "lines"}`;
        return {
          summary: model === SAVED_READING ? SAVED_READING_SENTENCE : `${items} read. ${source.sentence}`,
          outputs: { model, calls: attempts, inputTokens, outputTokens, ...source },
          value: invoice,
        };
      });
    }

    const facts = toFacts(fields);
    const { number, date, currency, taxable, cgst, sgst, igst, otherTax, total, vendorName, vendorTaxId, poReference, bankAccount } = facts;
    let run: Preview = { ...saved!, fields, hiddenText };
    let input: RuleInput;
    await stage("validate", { number, date, currency, taxable, cgst, sgst, igst, otherTax, total }, async () => {
      input = await previewInput(sql, runId, run, today());
      return checks("validate", input);
    });
    await stage("vendor", { vendorName, vendorTaxId }, async () => {
      run = { ...run, ...(await linkVendor(sql, runId, facts)) };
      input = await previewInput(sql, runId, run, today());
      return checks("vendor", input);
    });
    await stage("match", { poReference, items: facts.lines.length }, async () => {
      run = { ...run, ...(await linkPo(sql, runId, facts)) };
      input = await previewInput(sql, runId, run, today());
      return checks("match", input);
    });
    await stage("risk", { bankAccount: bankAccount && `••••${bankAccount.slice(-4)}`, number, date, total }, async () => checks("risk", input));

    const { decision, assignedRole } = await stage("decide", { rules: "All 16, with the order locked" }, async () => {
      const outcome = await decideRun(sql, runId, today());
      return { summary: outcome.sentence, outputs: { decision: outcome.decision, sentence: outcome.sentence }, value: outcome };
    });
    const recorded = { APPROVE: "Ready for payment.", HOLD: `Assigned to ${assignedRole === "manager" ? "Finance manager" : "AP clerk"}.`, REJECT: "Closed, not payable." }[decision];
    await stages.record("act", { decision }, recorded, { assignedRole });
  } catch (error) {
    await failRun(sql, runId, error);
  }
}

/** Asks the AI, and counts every failed call. "givesUpMs" ends the wait for a slow answer, and then no further call is made. */
async function readLive({ sql, read, givesUpMs }: Pick<PipelineTools, "sql" | "read"> & { givesUpMs: number | null }, images: Parameters<InvoiceReader>[0], runId: string, attempt: number) {
  await checkDailyLimit(sql);
  let calls = 1;
  let timer: NodeJS.Timeout | undefined;
  const tooLate = new ReaderError("unavailable", "No answer from the AI reader in time. Try again.");
  let gaveUp = false;
  const answer = read(images, async (next, most) => {
    if (gaveUp) throw tooLate;
    calls = next;
    await sql`update run_stages set summary = ${`Reader busy, attempt ${next} of ${most}`} where run_id = ${runId} and stage = 'read' and attempt = ${attempt}`;
  });
  const limit = new Promise<never>((_, reject) => {
    if (givesUpMs !== null) timer = setTimeout(() => { gaveUp = true; tooLate.attempts = calls; reject(tooLate); }, givesUpMs);
  });
  try {
    return await Promise.race([answer, limit]);
  } catch (error) {
    if (error instanceof ReaderError) await sql`update runs set ai_calls = ai_calls + ${error.attempts} where id = ${runId}`;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function checkDailyLimit(sql: Db) {
  const [row] = await sql<{ full: boolean }[]>`
    select (select coalesce(sum(ai_calls), 0) from runs where created_at > now() - interval '1 day') >= s.ai_calls_per_day as full
    from settings s order by version desc limit 1`;
  if (row!.full) throw new PublicError("Daily limit reached. Resets within 24 hours.");
}

/** Claims a failed or stalled run for another try. Returns the new attempt number, or null if there is nothing to retry. */
export async function claimRetry(sql: Db, runId: string, workspaceId: string): Promise<number | null> {
  return sql.begin(async (tx) => {
    const [run] = await tx`
      update runs set status = 'running', sentence = null, finished_at = null
      where id = ${runId} and workspace_id = ${workspaceId}
        and exists (select from run_stages where run_id = ${runId} and stage = 'receive' and status = 'done')
        and (status = 'failed' or (status = 'running'
          and (select max(coalesce(finished_at, started_at)) from run_stages where run_id = ${runId}) < now() - interval '3 minutes'))
      returning id`;
    if (!run) return null;
    // A stage that was cut off never reported back.
    await tx`update run_stages set status = 'failed', summary = 'This step was interrupted.', finished_at = now() where run_id = ${runId} and status = 'running'`;
    const [last] = await tx<{ attempt: number }[]>`select max(attempt) as attempt from run_stages where run_id = ${runId}`;
    return last!.attempt + 1;
  });
}
