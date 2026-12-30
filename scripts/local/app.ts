// Runs the built app on this computer with its own local database, no AI and no file storage, to look at and to test the screens.
//   npm run build, then: node scripts/local/app.ts      http://localhost:3100
import { spawn } from "node:child_process";
import { once } from "node:events";
import { pathToFileURL } from "node:url";

export const SITE = "http://localhost:3100";
const server = "postgres://postgres:test@localhost:54329";
const url = `${server}/screens`; // not the database that "npm run test:db" erases

export async function startApp(readingMs = 3000) {
  process.env.TEST_DATABASE_URL = url;
  const { connect } = await import("../../src/lib/db/client.ts");
  const { emptyDatabaseWithHistory, testDatabase } = await import("../../src/lib/db/test-database.ts");
  const main = connect(`${server}/postgres`, 1);
  if ((await main`select from pg_database where datname = 'screens'`).length === 0) await main`create database screens`;
  await main.end();
  const sql = testDatabase();
  await emptyDatabaseWithHistory(sql);
  const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "3100"], {
    env: { ...process.env, NODE_OPTIONS: `--import=${pathToFileURL("scripts/local/stand-ins.mjs").href}`, DATABASE_URL: url, NEXT_PUBLIC_SUPABASE_URL: "http://localhost:3199", SUPABASE_SECRET_KEY: "none", GEMINI_API_KEY: "none", GEMINI_MODEL: "saved", READING_MS: String(readingMs) },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise<void>((ready) => app.stdout.on("data", (text) => /Ready/.test(String(text)) && ready()));
  return { sql, stop: async () => { app.kill(); await once(app, "exit"); await sql.end(); } };
}

if (import.meta.main) {
  await startApp(Number(process.env.READING_MS ?? 3000));
  console.log(`Open ${SITE}`);
}
