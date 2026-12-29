import "server-only";
import { createClient } from "@supabase/supabase-js";
import { connect, type Db } from "../db/client.ts";
import type { PipelineTools } from "../pipeline/run.ts";
import { geminiReader } from "../reader/gemini.ts";

// The real database, file storage and AI. Tests use their own instead.
function setting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set.`);
  return value;
}

const saved = globalThis as { countersignDb?: Db };
export const db = () => (saved.countersignDb ??= connect(setting("DATABASE_URL")));

const bucket = () =>
  createClient(setting("NEXT_PUBLIC_SUPABASE_URL"), setting("SUPABASE_SECRET_KEY"), { auth: { persistSession: false } }).storage.from("invoices");

export async function storeFile(path: string, file: Uint8Array) {
  const { error } = await bucket().upload(path, file, { contentType: "application/pdf" });
  if (error) throw error;
}

export async function loadFile(path: string): Promise<Uint8Array<ArrayBuffer>> {
  const { data, error } = await bucket().download(path);
  if (error) throw error;
  return new Uint8Array(await data.arrayBuffer());
}

/** Today in India, as YYYY-MM-DD. The server's own clock runs on UTC. */
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export const pipelineTools = (): PipelineTools => ({
  sql: db(), loadFile, today, read: geminiReader({ apiKey: setting("GEMINI_API_KEY"), model: setting("GEMINI_MODEL") }),
});
