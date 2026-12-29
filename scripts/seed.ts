import { connect } from "../src/lib/db/client.ts";
import { seed } from "../src/lib/seed/seed.ts";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing from .env.local");
const sql = connect(process.env.DATABASE_URL);
await seed(sql);
console.table(
  await sql`select v.name as vendor, i.number, r.decision, r.sentence from runs r
    join invoices i on i.run_id = r.id join vendors v on v.id = r.vendor_id order by r.created_at`,
);
await sql.end();
