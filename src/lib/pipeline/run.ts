import type { Db } from "../db/client.ts";
import { decideRun, previewRules } from "../db/decide-run.ts";
import { linkPo, linkVendor, saveFields } from "../db/save-invoice.ts";
import { PublicError } from "../errors.ts";
import { inspectPdf } from "../pdf/inspect.ts";
import { checkSource } from "../reader/check-source.ts";
import { ReaderError, type ExtractedInvoice, type InvoiceReader } from "../reader/types.ts";
import { toFacts } from "../rules/facts.ts";
import { failRun } from "./receive.ts";
import { runStage, STAGE_RULES, summarise, type StageId } from "./stages.ts";

const MAX_PAGES = 5;

export type PipelineTools = {
  sql: Db;
  loadFile: (path: string) => Promise<Uint8Array>;
  read: InvoiceReader;
  today: () => string;
};

/** Takes a received run to its decision. Repeating it is safe, and never reads the same invoice twice. */
export async function runPipeline({ sql, loadFile, read, today }: PipelineTools, runId: string, attempt: number) {
  const stage = <T>(id: StageId, inputs: unknown, work: Parameters<typeof runStage<T>>[5]) => runStage(sql, runId, attempt, id, inputs, work);
  const checks = async (id: StageId) => {
    const results = (await previewRules(sql, runId, today())).filter((r) => STAGE_RULES[id]!.includes(r.ruleId));
    return { summary: summarise(results), outputs: { checks: results }, value: undefined };
  };

  try {
    const [saved] = await sql<{ fields: ExtractedInvoice }[]>`select fields from invoices where run_id = ${runId}`;
    let fields = saved?.fields;
    if (!fields) {
      const [run] = await sql<{ filePath: string }[]>`select file_path from runs where id = ${runId}`;

      const document = await stage("inspect", { maxPages: MAX_PAGES }, async () => {
        const { images, visibleText, ...found } = await inspectPdf(await loadFile(run!.filePath), MAX_PAGES);
        await sql`update runs set page_count = ${found.pageCount}, hidden_text = ${sql.json(found.hidden)} where id = ${runId}`;
        const pages = `${found.pageCount} ${found.pageCount === 1 ? "page" : "pages"}, ${found.kind === "scan" ? "scanned" : "with text"}.`;
        const hidden = found.hidden.length ? `Found ${found.hidden.length === 1 ? "a piece" : `${found.hidden.length} pieces`} of text that people cannot easily see.` : "No hidden text found.";
        return { summary: `${pages} ${hidden}`, outputs: found, value: { images, visibleText } };
      });

      fields = await stage("read", { sent: "Page images only", pages: document.images.length }, async () => {
        await checkDailyLimit(sql);
        const result = await read(document.images).catch(async (error) => {
          if (error instanceof ReaderError) await sql`update runs set ai_calls = ai_calls + ${error.attempts} where id = ${runId}`;
          throw error;
        });
        const { attempts, model, inputTokens, outputTokens } = result;
        await sql`
          update runs set ai_calls = ai_calls + ${attempts}, model = ${model}, input_tokens = ${inputTokens}, output_tokens = ${outputTokens}
          where id = ${runId}`;
        const { invoice, ...source } = checkSource(result.invoice, document.visibleText);
        await saveFields(sql, runId, invoice);
        const items = `${invoice.lineItems.length} ${invoice.lineItems.length === 1 ? "item" : "items"}`;
        return {
          summary: `The AI copied the invoice and its ${items}. ${source.sentence}`,
          outputs: { model, calls: attempts, inputTokens, outputTokens, ...source },
          value: invoice,
        };
      });
    }

    const facts = toFacts(fields);
    const { number, date, currency, taxable, cgst, sgst, igst, otherTax, total, vendorName, vendorTaxId, poReference, bankAccount } = facts;
    await stage("validate", { number, date, currency, taxable, cgst, sgst, igst, otherTax, total }, () => checks("validate"));
    await stage("vendor", { vendorName, vendorTaxId }, async () => {
      await linkVendor(sql, runId, facts);
      return checks("vendor");
    });
    await stage("match", { poReference, items: facts.lines.length }, async () => {
      await linkPo(sql, runId, facts);
      return checks("match");
    });
    await stage("risk", { bankAccount: bankAccount && `••••${bankAccount.slice(-4)}`, number, date, total }, () => checks("risk"));

    const { decision } = await stage("decide", { rules: "All rules again, with the order locked" }, async () => {
      const outcome = await decideRun(sql, runId, today());
      return { summary: outcome.sentence, outputs: outcome, value: outcome };
    });
    await stage("act", { decision }, async () => {
      const [run] = await sql<{ assignedRole: string | null }[]>`select assigned_role from runs where id = ${runId}`;
      const summary = {
        APPROVE: "Marked as ready to pay. Countersign never pays anyone.",
        HOLD: `Waiting for the ${run!.assignedRole === "manager" ? "finance manager" : "AP clerk"}.`,
        REJECT: "Closed. Nothing will be paid.",
      }[decision];
      return { summary, outputs: { assignedRole: run!.assignedRole }, value: undefined };
    });
  } catch (error) {
    await failRun(sql, runId, error);
  }
}

async function checkDailyLimit(sql: Db) {
  const [row] = await sql<{ full: boolean }[]>`
    select (select coalesce(sum(ai_calls), 0) from runs where created_at > now() - interval '1 day') >= s.ai_calls_per_day as full
    from settings s order by version desc limit 1`;
  if (row!.full) throw new PublicError("The AI reader has reached this demo's daily limit. Please try again tomorrow.");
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
