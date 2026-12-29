# Countersign

Takes an invoice PDF and gives a clear, reasoned decision: approve, hold or reject.

**AI reads. Rules decide. People handle the exceptions.**

Countersign never approves money the order doesn't explain, unless a named person accepts it in writing.

Work in progress. See [the plan](docs/PLAN.md) for the process map and data model, and
[DECISIONS.md](DECISIONS.md) for why it is built this way.

All companies, invoices, tax numbers and bank details in this repository are made up.

## Run it

You need Node 24.

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in. The file says where to find each key.
3. `npm run dev`, then open http://localhost:3000

If uploads fail with a certificate error, an antivirus program is probably checking your web traffic. Run
`$env:NODE_USE_SYSTEM_CA=1` first, so that Node trusts the same certificates as Windows.

Checks: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.

`npm run test:mutation` changes the rules on purpose, to check that the tests notice.

## Database

The tables are in `supabase/migrations`. On an empty database, apply them with the Supabase CLI
(`npx supabase db push`), then run `npm run seed` for the sample data.

`npm run test:db` needs Docker and a throwaway local database. It erases that database each time, and
refuses to run against anything but localhost:

`docker run -d --name countersign-test-db -e POSTGRES_PASSWORD=test -p 54329:5432 postgres:17-alpine`

## Known limits

| Limit | What it would take |
|---|---|
| No goods-received check. We match the invoice to the order (two-way), not to the delivery (three-way) | A table of deliveries, and one more comparison in "Items match the order" |
| We do not check that the invoice is addressed to us, or that its date is inside the order period | Read the buyer's name and GSTIN, and add two rules |
| One GST rate per order | Move the rate to the order line, and check tax line by line |
| A vendor name that differs from the owner of the GSTIN is not flagged | Compare the names when a vendor is found by tax ID |
| PDFs with owner restrictions are refused, even though they open normally | A PDF library that can open them without the owner password |
