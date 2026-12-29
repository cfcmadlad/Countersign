import { readdir, readFile } from "node:fs/promises";
import { seed } from "../seed/seed.ts";
import { connect, type Db } from "./client.ts";

const url = process.env.TEST_DATABASE_URL ?? "postgres://postgres:test@localhost:54329/postgres";
if (new URL(url).hostname !== "localhost") throw new Error("These tests erase the database, so they only run on localhost.");
export const testDatabase = (onStatement?: (text: string) => void) => connect(url, 10, onStatement);

/** Erases the local test database, then applies the real migrations and the sample history. */
export async function emptyDatabaseWithHistory(sql: Db) {
  // Supabase provides these roles and the publication. Plain Postgres does not.
  await sql.unsafe(`
    set client_min_messages = warning;
    drop schema public cascade; create schema public; grant usage on schema public to public;
    do $$ begin create role anon; exception when duplicate_object then null; end $$;
    do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
    drop publication if exists supabase_realtime; create publication supabase_realtime;`);
  for (const file of (await readdir("supabase/migrations")).sort()) {
    await sql.unsafe(await readFile(`supabase/migrations/${file}`, "utf8"));
  }
  await seed(sql);
}
