# Countersign

Takes an invoice PDF and gives a clear, reasoned decision: approve, hold or reject.

**AI reads. Rules decide. People handle the exceptions.**

Work in progress. See [the plan](docs/PLAN.md) for the process map and data model, and
[DECISIONS.md](DECISIONS.md) for why it is built this way.

All companies, invoices, tax numbers and bank details in this repository are made up.

## Run it

You need Node 24.

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in. The file says where to find each key.
3. `npm run dev`, then open http://localhost:3000

Checks: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
