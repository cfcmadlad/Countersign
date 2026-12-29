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

// Housings cost ₹1,250 and shields ₹900. The history leaves 156 housings, 150 shields and ₹3,35,000 up to the limit.
const kaveri = (number: string, housings: number, shields = 0): SeedInvoice => ({
  vendor: "kaveri", number, date: "2026-12-20", po: "PO-1042", currency: "INR", tax: "cgst-sgst", 
  lines: [["Bearing housing, cast iron", housings, 1250], ...(shields ? [["Motor end shield", shields, 900] as [string, number, number]] : [])],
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
  // Each fits alone, both together do not.
  for (let round = 0; round < 10; round++) {
    const workspace = randomUUID();
    const runs = await Promise.all([newRun(kaveri(`A-${round}`, 90, 100), workspace), newRun(kaveri(`C-${round}`, 100, 90), workspace)]);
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

test("440 units and then 360 more are not both approved when 440 were ordered", async () => {
  const workspace = randomUUID();
  const boxes = (number: string, quantity: number): SeedInvoice => ({
    vendor: "tunga", number, date: "2026-12-20", po: "PO-1057", currency: "INR", tax: "cgst-sgst", lines: [["Terminal box", quantity, 100]],
  });
  // An order with room for the money of both invoices, so that only the quantity can stop the second one.
  const [order] = await sql`
    insert into purchase_orders (number, number_key, vendor_id, currency, value_minor, status, gst_rate_bps, start_date, end_date)
    select 'PO-1057', 'PO1057', id, 'INR', 14400000, 'open', 1800, '2026-11-01', '2027-03-31' from vendors where name like 'Tunga%' returning id`;
  await sql`insert into po_lines values (${order!.id}, 1, 'Terminal box', 440, 10000), (${order!.id}, 2, 'Cooling fan', 1000, 10000)`;

  // A held invoice uses nothing up: this one bills 441.
  expect((await decideRun(sql, await newRun(boxes("Q-0", 441), workspace), today)).decision).toBe("HOLD");
  expect((await decideRun(sql, await newRun(boxes("Q-1", 440), workspace), today)).decision).toBe("APPROVE");
  const second = await newRun(boxes("Q-2", 360), workspace);
  expect(await decideRun(sql, second, today)).toEqual({
    decision: "HOLD",
    sentence: 'Held. The invoice bills 360 of "Terminal box", but 440 were ordered and 440 are already on approved invoices.',
  });
  const [failed] = await sql`select array_agg(rule_id) as rules from rule_results where run_id = ${second} and result = 'hold'`;
  expect(failed!.rules).toEqual(["items-match"]);
  // Another visitor's approvals do not count.
  expect((await decideRun(sql, await newRun(boxes("Q-3", 360), randomUUID()), today)).decision).toBe("APPROVE");
});

test("one visitor's approvals do not affect another visitor", async () => {
  for (const workspace of [randomUUID(), randomUUID()]) {
    expect((await decideRun(sql, await newRun(kaveri("E-1", 156), workspace), today)).decision).toBe("APPROVE");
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
  const id = await newRun(kaveri("G-1", 156, 162), workspace);
  const accept = () => sql`update reviews set answer = 'accept', reason = 'Agreed with purchasing', answered_by = 'Finance manager', answered_at = now() where run_id = ${id} and answered_at is null`;
  expect((await decideRun(sql, id, today)).sentence).toContain("₹10,10,800");
  await accept();
  await decideRun(sql, await newRun(kaveri("G-2", 1), workspace), today);
  expect((await decideRun(sql, id, today)).sentence).toContain("₹10,12,050");
  await accept();
  // The units are a separate question from the money.
  expect((await decideRun(sql, id, today)).sentence).toContain("bills 156");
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
  await decideRun(sql, await newRun(kaveri("J-1", 100), workspace), today);
  const copy = await newRun(kaveri("J-1", 100), workspace);
  expect((await decideRun(sql, copy, today)).decision).toBe("REJECT");
  await expect(clearRejectedCopy(sql, copy, "Finance manager", " ")).rejects.toThrow();
  await clearRejectedCopy(sql, copy, "Finance manager", "Second delivery, confirmed with the store");
  // It is no longer a copy, but two times 100 housings do not fit the order.
  expect((await decideRun(sql, copy, today)).sentence).toContain("384 are already on approved invoices");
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
