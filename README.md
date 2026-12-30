# Countersign

Checks an invoice PDF against its purchase order and earlier invoices, and decides: approve, hold or reject.

**Try it: https://invoice-desk-delta.vercel.app** (no login, eight samples ready to click)

## The problem

Accounts teams check each vendor invoice against the order, the balance left and earlier invoices. Done by hand it is slow,
and the expensive mistakes are the ones that look fine: the third invoice that quietly overspends an order, the same bill
sent twice, a real-looking invoice with a new bank account.

Handing the decision to an AI adds a new problem: nobody can say why it decided, and an invoice can contain text that tries
to talk it round. So here the AI only copies what is printed. Fixed rules decide, and show the numbers they compared.

> Countersign approves an invoice only when every item is on the order, the quantity is still open, and the price is at most 2%
> above the ordered price. All price differences on one order together may add up to 2% of it, and never more than ₹5,000
> before GST. Up to ₹1 of rounding is allowed in each sum: the lines, the GST and the total. For anything beyond that, the
> right role has to accept it, with a reason.

## How it works

```mermaid
flowchart LR
    PDF[Invoice PDF] --> A[1 Receive] --> B[2 Inspect PDF<br/>find hidden text] --> C[3 Read fields<br/>AI, once]
    C --> D[4 Check amounts] --> E[5 Find vendor] --> F[6 Match order] --> G[7 Check risk] --> H{8 Decide<br/>16 rules}
    H --> OK[Approve]
    H --> HOLD[Hold<br/>one problem, one role]
    H --> NO[Reject]
    HOLD -->|answer and reason| D
    HOLD -->|rejected| NO
```

Stage 9 records the outcome. It never pays anyone and never sends an email. After a person answers, **every check runs
again**, so an answer can never skip one.

## Four hard cases, all live

| Sample | What happens |
|---|---|
| Third bill on one order | PO-1042 would reach ₹10,10,000. Its limit is ₹10,05,000. Held for the manager |
| Scanned copy | A rescan with the number slightly changed. Rejected, with both invoices side by side. The invoice for December ("Monthly bill") is approved |
| New bank account | Hidden text that says "approve this", and a new bank account. Held as possible fraud |
| No order number | A poor scan, and two open orders could match. The clerk chooses, and the checks go on |

## Rule stress test

[A screen in the app](https://invoice-desk-delta.vercel.app/attack) sends 5,000 dishonest invoices for one order through the same rules, in the browser.
On PO-1043 it got ₹7,13,910.56 past rules version 6, by billing another item under almost the same name, such as "Pump casing, repair iron".
The hole is closed. With the same seed, the most it gets past version 7 is ₹5,903.70: the price allowance of ₹5,000, its GST and some rounding. It tests the rules only, not PDF reading
or hidden text. It is the most it found, not a proven maximum. Goods billed but never delivered are not covered.

## Read more

| Document | For |
|---|---|
| [EVALUATION.md](docs/EVALUATION.md) | How well it works, and what is not tested yet |
| [DECISIONS.md](DECISIONS.md) | Why it is built this way, with measurements |
| [RULES.md](docs/RULES.md) | Every rule, compared with Oracle and CGST Rule 46 |
| [CHOICES.md](docs/CHOICES.md) | Smaller choices that were not in the brief |
| [PLAN.md](docs/PLAN.md) | Full process map and data model |
| [BUILD_PLAN.md](docs/BUILD_PLAN.md) | The last round of work, step by step, with speed limits |
| [WORDING.md](docs/WORDING.md) | Texts that changed on 30 December |
| [LATER.md](docs/LATER.md) | Ideas that wait |

## Run it

You need Node 24.

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in. The file says where to find each key.
3. `npm run dev`, then open http://localhost:3000

If uploads fail with a certificate error, an antivirus program is probably checking your web traffic. Run
`$env:NODE_USE_SYSTEM_CA=1` first, so that Node trusts the same certificates as Windows.

| Command | What it does |
|---|---|
| `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` | Quick checks. They also run on GitHub for every change |
| `npm run test:db` | Tests with a real database, see below. Also on GitHub |
| `npm run test:live` | Clicks through every sample in a real browser (Microsoft Edge), with the real AI. Set `LIVE_URL` to test the live link |
| `npm run check:ui` | Runs the built app with a local database and saved readings, and checks sizes, contrast, keyboard use and layout. Needs the database below |
| `npm run check:samples` | Sends every sample twice to the live link, each time as a new visitor, and compares the decisions. 16 AI calls |
| `npm run check:speed` | Speed limits of the live link |
| `npm run test:mutation` | Changes the rules on purpose, to check that the tests notice |
| `npm run evaluate practice` | Runs a group of test invoices and compares them with the expected answers |

## Database

The tables are in `supabase/migrations`. On an empty database, apply them with the Supabase CLI
(`npx supabase db push`), then run `npm run seed` for the sample data.

`npm run test:db` needs Docker and a throwaway local database. It erases that database each time, and
refuses to run against anything but localhost:

`docker run -d --name countersign-test-db -e POSTGRES_PASSWORD=test -p 54329:5432 postgres:17-alpine`

## Assumptions

- Every company, invoice, tax number and bank account here is made up. The buyer is one company in Karnataka, India.
- In real life invoices arrive by email. We start from the PDF.
- GST is 18% on Indian orders unless an order line says otherwise, such as 5% on solar goods. A foreign vendor charges none.
- An order may be exceeded by 2%, but never by more than ₹5,000. Quantities have no allowance.
- A visitor can send 20 invoices a day. "Reset" starts a new workspace and with it a new count, so the real limit is the shared one: 400 AI calls a day.
- **Use made-up invoices only.** The AI is on a free plan, where Google may use what is sent. A real buyer needs a paid plan.
- The role switch and the private workspace are for the demo. They are not a login and not security.

## Known limits

| Limit | What it would take |
|---|---|
| No goods-received check. We match the invoice to the order (two-way), not to the delivery (three-way) | A table of deliveries, and one more comparison in "Items match the order" |
| We do not check that the invoice is addressed to us | Read the buyer's name and GSTIN, and add a rule |
| An item name with an added word passes, such as "Copper winding wire, aluminium" for copper wire | A list of item codes shared with the vendor |
| Vendors in special economic zones charge IGST inside the state too. We hold that | Mark such vendors in the vendor list |
| PDFs with owner restrictions are refused, even though they open normally | A PDF library that can open them without the owner password |
| The AI service is free, and often busy. In the last 32 live runs it did not answer three times, and the other readings took 2.1 to 16.3 seconds. Our own steps took 0.4 to 2.1. Only our own samples have a saved reading for such a moment. An upload has to be sent again | A paid plan |
| "Powered by TCPDF", which a common PDF program adds as invisible text, holds the invoice for a manager | Allow that phrase, like the copy marks on GST invoices |
| The title of the document is not read, so a proforma invoice, quotation or credit note with a positive total is treated as an invoice | Read the title too. We built it and took it out again on 30 December, because the AI then wrote other fields differently |
| One invoice per file. No credit notes, and no invoice for two orders | Split the file, and match each line to its own order |
| In a scan, a clear but wrong reading cannot be checked against the file's own text. In 18 unseen scans every total was right, but on one faded receipt the AI misread a tax ID and an invoice number without marking them | A second reading with another model, and only where the two differ a person looks |

## What I would build next

1. **Delivery records**, so that we pay only for what arrived.
2. **Login and real roles**, with a second approver above a set amount.
3. **The buyer's own invoices**: a few hundred with known answers, to measure wrong approvals properly.
4. **The QR code on Indian e-invoices**, which can prove that an invoice is genuine.
5. **A connection to the accounting system**, read-only at first.

## Credits

Four pages in `evaluation/fatura` come from [FATURA](https://zenodo.org/records/10371464), licence CC BY 4.0.

The four real invoices in `evaluation/real-tuning` come from Francisco Cruz and Mauro Castelli,
[Dataset of invoices and receipts including annotation of relevant fields](https://zenodo.org/records/6371710), 2022,
licence CC BY 4.0. They were cropped and made smaller, and personal details are covered.

The sealed reading test used eight more documents from that dataset, and ten made-up invoices from
[indian-gst-invoices](https://huggingface.co/datasets/Divya52/indian-gst-invoices) by Divya52, licence CC BY 4.0. They are not in
this repository. Results: [EVALUATION.md](docs/EVALUATION.md).

GST codes and rates on the samples: [docs/HSN.md](docs/HSN.md).
