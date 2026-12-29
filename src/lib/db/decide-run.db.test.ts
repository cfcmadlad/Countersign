import { readdir, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { seed } from "../seed/seed.ts";
import { toExtracted } from "../seed/invoice.ts";
import type { SeedInvoice } from "../seed/data.ts";
import { clearRejectedCopy } from "./clear-copy.ts";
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

// Housings cost ₹1,250 each.
const kaveri = (number: string, housings: number): SeedInvoice => ({
  vendor: "kaveri", number, date: "2026-12-20", po: "PO-1042", currency: "INR", tax: "cgst-sgst", lines: [["Bearing housing, cast iron", housings, 1250]],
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
    const runs = await Promise.all([newRun(kaveri(`A-${round}`, 160), workspace), newRun(kaveri(`C-${round}`, 168), workspace)]);
    const decisions = await Promise.all(runs.map((id) => decideRun(sql, id, today)));
    expect(decisions.map((d) => d.decision).sort()).toEqual(["APPROVE", "HOLD"]);
  }
});

test("two copies sent at the same moment are not both approved", async () => {
  const workspace = randomUUID();
  const original = kaveri("D-1023", 1);
  const runs = await Promise.all([newRun(original, workspace), newRun({ ...original, number: "D-1O23" }, workspace)]);
  const decisions = await Promise.all(runs.map((id) => decideRun(sql, id, today)));
  expect(decisions.map((d) => d.decision).sort()).toEqual(["APPROVE", "REJECT"]);
});

test("one visitor's approvals do not affect another visitor", async () => {
  for (const workspace of [randomUUID(), randomUUID()]) {
    expect((await decideRun(sql, await newRun(kaveri("E-1", 264), workspace), today)).decision).toBe("APPROVE");
  }
});

test("deciding a finished run again changes nothing", async () => {
  const id = await newRun(kaveri("F-1", 1), randomUUID());
  const first = await decideRun(sql, id, today);
  expect(await decideRun(sql, id, today)).toEqual(first);
  const [count] = await sql`select (select count(*) from approvals where run_id = ${id}) as approvals, (select count(*) from audit_events where run_id = ${id}) as events`;
  expect(count).toEqual({ approvals: 1, events: 1 });
});

test("an accepted overrun is asked again when the balance has changed", async () => {
  const workspace = randomUUID();
  const id = await newRun(kaveri("G-1", 272), workspace);
  const accept = () => sql`update reviews set answer = 'accept', reason = 'Agreed with purchasing', answered_by = 'Finance manager', answered_at = now() where run_id = ${id} and answered_at is null`;
  expect((await decideRun(sql, id, today)).sentence).toContain("₹10,10,000");
  await accept();
  await decideRun(sql, await newRun(kaveri("G-2", 1), workspace), today);
  expect((await decideRun(sql, id, today)).sentence).toContain("₹10,11,250");
  await accept();
  expect((await decideRun(sql, id, today)).decision).toBe("APPROVE");
});

test("case 9: a person's choice of order and vendor survives a repeated save", async () => {
  const invoice = { ...kaveri("H-1", 1), po: "none" };
  const id = await newRun(invoice, randomUUID());
  await sql`update runs set po_id = (select id from purchase_orders where number = 'PO-1043'), po_matched_by = 'person', vendor_matched_by = 'person' where id = ${id}`;
  await saveInvoice(sql, id, toExtracted(invoice));
  const [run] = await sql`select p.number, r.po_matched_by, r.vendor_matched_by from runs r left join purchase_orders p on p.id = r.po_id where r.id = ${id}`;
  expect(run).toEqual({ number: "PO-1043", poMatchedBy: "person", vendorMatchedBy: "person" });
});

test("a manager clears a rejected copy, with a reason, and every check runs again", async () => {
  const workspace = randomUUID();
  await decideRun(sql, await newRun(kaveri("J-1", 200), workspace), today);
  const copy = await newRun(kaveri("J-1", 200), workspace);
  expect((await decideRun(sql, copy, today)).decision).toBe("REJECT");
  await expect(clearRejectedCopy(sql, copy, "Finance manager", " ")).rejects.toThrow();
  await clearRejectedCopy(sql, copy, "Finance manager", "Second delivery, confirmed with the store");
  // It is no longer a copy, but two times 200 housings do not fit the order.
  expect((await decideRun(sql, copy, today)).sentence).toContain("PO-1042 to ₹11,70,000");
  const events = await sql`select actor, action, reason from audit_events where run_id = ${copy} order by id`;
  expect(events.map((e) => e.action)).toEqual(["REJECT", "Not a copy of J-1", "HOLD"]);
  expect(events[1]).toMatchObject({ actor: "Finance manager", reason: "Second delivery, confirmed with the store" });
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
