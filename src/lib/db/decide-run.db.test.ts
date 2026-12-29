import { readdir, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { seed } from "../seed/seed.ts";
import { toExtracted } from "../seed/invoice.ts";
import type { SeedInvoice } from "../seed/data.ts";
import { connect } from "./client.ts";
import { decideRun } from "./decide-run.ts";
import { saveInvoice } from "./save-invoice.ts";

const url = process.env.TEST_DATABASE_URL ?? "postgres://postgres:test@localhost:54329/postgres";
if (new URL(url).hostname !== "localhost") throw new Error("These tests erase the database, so they only run on localhost.");
const sql = connect(url, 10);
const today = "2026-12-29";

beforeAll(async () => {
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
});
afterAll(() => sql.end());

const kaveri = (number: string, amount: number): SeedInvoice => ({
  vendor: "kaveri", number, date: "2026-12-20", po: "PO-1042", currency: "INR", tax: "cgst-sgst", lines: [[`Part ${number}`, 1, amount]],
});
async function newRun(invoice: SeedInvoice, workspaceId: string) {
  const [run] = await sql<{ id: string }[]>`
    insert into runs (workspace_id, file_name, file_hash) values (${workspaceId}, 'x.pdf', ${randomUUID()}) returning id`;
  await saveInvoice(sql, run!.id, toExtracted(invoice));
  return run!.id;
}

test("the sample history is decided by the real rules", async () => {
  const rows = await sql`select i.number, r.decision, r.status, r.assigned_role from runs r join invoices i on i.run_id = r.id where r.is_sample`;
  expect(rows).toHaveLength(13);
  const other = rows.filter((r) => r.decision !== "APPROVE").map((r) => [r.number, r.decision, r.assignedRole]);
  expect(other.sort()).toEqual([["INV-0987", "HOLD", "manager"], ["PST-88 2", "REJECT", null], ["TE/1187", "HOLD", "clerk"]]);
  const [used] = await sql`select sum(amount_minor)::bigint as used from approvals a join purchase_orders p on p.id = a.po_id where p.number = 'PO-1042'`;
  expect(used!.used).toBe(670000_00);
});

test("two invoices approved at the same moment cannot both use the balance", async () => {
  // ₹3,35,000 is left up to the limit. Each fits alone, both together do not.
  for (let round = 0; round < 10; round++) {
    const workspace = randomUUID();
    const runs = await Promise.all([newRun(kaveri(`A-${round}`, 200000), workspace), newRun(kaveri(`C-${round}`, 210000), workspace)]);
    const decisions = await Promise.all(runs.map((id) => decideRun(sql, id, today)));
    expect(decisions.map((d) => d.decision).sort()).toEqual(["APPROVE", "HOLD"]);
  }
});

test("two copies sent at the same moment are not both approved", async () => {
  const workspace = randomUUID();
  const original = kaveri("D-1023", 1000);
  const runs = await Promise.all([newRun(original, workspace), newRun({ ...original, number: "D-1O23" }, workspace)]);
  const decisions = await Promise.all(runs.map((id) => decideRun(sql, id, today)));
  expect(decisions.map((d) => d.decision).sort()).toEqual(["APPROVE", "REJECT"]);
});

test("one visitor's approvals do not affect another visitor", async () => {
  for (const workspace of [randomUUID(), randomUUID()]) {
    expect((await decideRun(sql, await newRun(kaveri("E-1", 330000), workspace), today)).decision).toBe("APPROVE");
  }
});

test("deciding a finished run again changes nothing", async () => {
  const id = await newRun(kaveri("F-1", 1000), randomUUID());
  const first = await decideRun(sql, id, today);
  expect(await decideRun(sql, id, today)).toEqual(first);
  const [count] = await sql`select (select count(*) from approvals where run_id = ${id}) as approvals, (select count(*) from audit_events where run_id = ${id}) as events`;
  expect(count).toEqual({ approvals: 1, events: 1 });
});

test("an accepted overrun is asked again when the balance has changed", async () => {
  const workspace = randomUUID();
  const id = await newRun(kaveri("G-1", 340000), workspace);
  const accept = () => sql`update reviews set answer = 'accept', reason = 'Agreed with purchasing', answered_by = 'Finance manager', answered_at = now() where run_id = ${id} and answered_at is null`;
  expect((await decideRun(sql, id, today)).sentence).toContain("₹10,10,000");
  await accept();
  await decideRun(sql, await newRun(kaveri("G-2", 1000), workspace), today);
  expect((await decideRun(sql, id, today)).sentence).toContain("₹10,11,000");
  await accept();
  expect((await decideRun(sql, id, today)).decision).toBe("APPROVE");
});

test("the audit trail cannot be edited or deleted", async () => {
  await expect(sql`update audit_events set reason = 'x'`).rejects.toThrow("cannot be changed");
  await expect(sql`delete from audit_events`).rejects.toThrow("cannot be changed");
  await expect(sql`truncate audit_events`).rejects.toThrow("cannot be changed");
});

test("the public role can follow stage progress and read nothing else", async () => {
  const asPublic = (query: string) => sql.begin(async (tx) => { await tx`set local role anon`; return tx.unsafe(query); });
  const tables = await sql<{ name: string; rls: boolean }[]>`
    select relname as name, relrowsecurity as rls from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'`;
  expect(tables.length).toBeGreaterThan(10);
  expect(tables.every((t) => t.rls)).toBe(true);
  for (const { name } of tables) await expect(asPublic(`select * from ${name}`)).rejects.toThrow("permission denied");
  await expect(asPublic("select run_id, status, summary from run_stages")).resolves.toEqual([]);
  await expect(asPublic("select inputs from run_stages")).rejects.toThrow("permission denied");
  await expect(asPublic("insert into run_stages (run_id, stage, status) values (gen_random_uuid(), 'read', 'done')")).rejects.toThrow("permission denied");
});
