# Countersign: plan

Status: approved on 29 December 2026.

**AI reads. Rules decide. People handle the exceptions.**

## 1. Process map

```mermaid
flowchart TD
    PDF[Invoice PDF] --> S1[1 Receive<br/>type, size, pages, hash]
    S1 -->|invalid file| STOP[Stopped with a clear message]
    S1 -->|exact copy of an earlier file| REJ
    S1 --> S2[2 Inspect<br/>text or scan, find hidden text]
    S2 --> S3[3 Read<br/>AI turns page images into fields]
    S3 -->|AI unavailable after retries| RETRY[Stopped, with a Retry button]
    RETRY --> S3
    S3 --> S4[4 Validate<br/>required fields, arithmetic, GST]
    S3 --> S5[5 Identify vendor<br/>tax ID, then name]
    S5 --> S6[6 Match PO<br/>reference, else score open POs]
    S4 --> S7[7 Check risk<br/>duplicate, bank, hidden text, balance]
    S6 --> S7
    S7 --> S8{8 Decide<br/>PO locked, all rules run,<br/>strictest result wins}
    S8 -->|all pass| APP[APPROVE<br/>ready to pay]
    S8 -->|any hold| HOLD[HOLD<br/>one question to the right role]
    S8 -->|any reject| REJ[REJECT<br/>reason recorded]
    HOLD --> HUMAN[Person answers with a reason]
    HUMAN -->|chose a PO or vendor| S6
    HUMAN -->|accepted an exception| S7
    HUMAN -->|declined| REJ
```

Stage 9, Act, is the three outcome boxes. It never pays anyone or sends an email.

## 2. Rules and who answers

| Rule | Result when it fires | Goes to |
|---|---|---|
| Missing invoice number, date or total | Hold, draft email to vendor | Clerk |
| Line, tax or total arithmetic is wrong | Hold, draft email to vendor | Clerk |
| Wrong GST type, bad GSTIN format or check digit | Hold, draft email to vendor | Clerk |
| Foreign vendor with no GST | Note only: tax team to review | None |
| Unknown vendor | Hold | Clerk |
| PO closed | Hold | Manager |
| No PO reference, or several POs fit | Hold, clerk chooses | Clerk |
| Invoice currency differs from PO currency | Hold, show rate and date | Manager |
| Running total is over PO value plus tolerance | Hold | Manager |
| Bank account differs from vendor record | Hold, possible fraud | Manager |
| Hidden text found | Hold, possible fraud | Manager |
| Exact copy, or same vendor, date, items, amount and look-alike number | Reject | None |
| Some duplicate evidence, but mixed | Hold | Clerk |

If several holds fire, the run shows them all and asks one question at a time, most serious first.
After each answer, every later check runs again.

An accepted exception covers only that rule **and the numbers the person saw**. If a manager accepts
an overrun at 10,10,000 and another invoice is approved in the meantime, the question is asked again.

## 3. Data model

Money is a whole number of paise or cents, next to a currency code.

| Table | Holds | Important details |
|---|---|---|
| `settings` | Tolerance, cap, limits | Versioned. A run stores the version and values it used |
| `fx_rates` | Currency pair, rate, date | Rate stored as an exact decimal |
| `vendors` | Name, tax ID, state, country, phone on file, bank details | Unique tax ID |
| `purchase_orders` | Vendor, value, currency, status, recurring or not | Indexed by vendor and status |
| `po_lines` | Item, quantity, unit price | Used to score matches |
| `runs` | File hash, status, decision, sentence, assigned role, model, tokens, `is_sample` | Indexed by workspace and date |
| `run_stages` | Stage, attempt, status, times, inputs, outputs, summary | The only table the browser subscribes to. One row per stage and attempt |
| `invoices` | Extracted fields, each with source text, page and unclear flag | One per run. Look-alike-safe number is indexed |
| `rule_results` | Rule, result, severity, numbers compared, sentence | One set per decision attempt |
| `approvals` | Run, PO, amount | One per run at most. PO balance is the sum of these |
| `reviews` | Question, evidence, choices, answer, reason, who, when | Also stores the numbers that were accepted |
| `email_drafts` | Recipient, subject, body | Never sent |
| `audit_events` | What, who, when, why | Database blocks updates and deletes |
| `eval_runs`, `eval_results` | Model, date, scores, failures | Real runs only |

`email_drafts` arrives in phase 5 and the `eval_` tables in phase 6, with the code that uses them.

```mermaid
erDiagram
    vendors ||--o{ purchase_orders : has
    purchase_orders ||--o{ po_lines : has
    purchase_orders ||--o{ approvals : "used up by"
    runs ||--o{ run_stages : has
    runs ||--o| invoices : reads
    runs ||--o{ rule_results : has
    runs ||--o| approvals : "may create"
    runs ||--o{ reviews : "may ask"
    runs ||--o{ email_drafts : "may draft"
    runs ||--o{ audit_events : records
    eval_runs ||--o{ eval_results : has
```

## 4. Design choices that need explaining

1. **The AI gets page images, not the PDF.** Gemini 3 models read a PDF's embedded text along with
   the page image, so white-on-white text would reach the model. We render the pages ourselves and send
   only the images. Hidden text is found by our code and shown to the manager. Visible text could still
   try to instruct the model, so it is also treated as untrusted, and the model has no power to decide.
2. **Each visitor gets a private workspace (addition to the brief).** The link is public. Without this,
   one visitor's approvals would use up PO balance for the next, and a sample someone already ran would
   be rejected as a duplicate. A random cookie separates runs. Seeded history is shared and read-only.
   This is demo separation, not security.
3. **The balance check and approval share one transaction.** We lock the PO row, add up approvals, run
   the same TypeScript rule, write the approval, then unlock. The rule exists once, not again in SQL.
4. **Runs continue after the upload request returns** using Next.js `after()`. It is best effort, so
   each stage is saved and a stalled run can be retried without repeating finished stages.

## 5. Limits we design around (checked 29 December 2026)

| Service | Limit | What we do |
|---|---|---|
| Vercel Hobby | 4.5 MB request body | Cap uploads at 4 MB and 5 pages |
| Vercel Hobby | 300 s per function | Pipeline gets its own budget well below this |
| Vercel Hobby | 250 MB function size | Test PDF rendering there in phase 0 |
| Supabase Free | 500 MB database, 1 GB files | Small PDFs, upload limits |
| Supabase Free | 200 live connections | Subscribe only on the open run |
| Supabase Free | Pauses after about a week of low activity | Daily scheduled query |
| Gemini free tier | Per project; exact numbers only in AI Studio | Confirm in phase 0, daily cap in the app |
| Gemini free tier | Google may use the content to improve products | Fictional data only, warning on the upload page |

Versions: Next.js 16.5, React 19.3, TypeScript 6.0 (the lint tools do not accept 7 yet), Node 24,
Zod 4, Tailwind 4, Vitest 5. First model to test: `gemini-3.5-flash-lite`; fallback `gemini-3.8-flash`.

## 6. Phases

| Phase | Done when |
|---|---|
| 0 Setup | CI is green, a page is live, Gemini reads one PDF, hidden text is found on Vercel |
| 1 Rules | Schema and seed data exist, all rules pass boundary and concurrency tests |
| 2 Normal case | A PDF goes from upload to approval on the live link with stages updating |
| 3 Dashboard | History, totals, filters and design system are live |
| 4 Edge cases | Overrun, duplicate, fraud, not sure: each live with tests and a sample |
| 5 Review | Answer, resume, email drafts and audit export work |
| 6 Quality | 20-invoice evaluation, failure handling, security, accessibility |
| 7 Demo | Every sample passes twice on the live link; demo and interview notes written |

Target: phases 0 to 1 on 29 December, 2 to 4 on 30 December, 5 to 7 and the video on 31 December.
1 January is the buffer. If time runs short, cut export, then the quality screen, then mobile polish.
