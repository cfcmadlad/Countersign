# Countersign: plan

Status: approved on 29 December 2026. This is the original design, kept as it was apart from the status of its
steps. What changed since is in [BUILD_PLAN.md](BUILD_PLAN.md) and [DECISIONS.md](../DECISIONS.md).

## 1. Process map

```mermaid
flowchart TD
    PDF[Invoice PDF] --> S1[1 Receive<br/>type, size, pages, hash]
    S1 -->|invalid file| STOP[Stopped with a clear message]
    S1 -->|exact copy of an approved file| REJ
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

See [RULES.md](RULES.md). If several rules hold, the run shows them all and asks one question at a time, most
serious first. After each answer, every check runs again.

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
| `approval_lines` | Units used per order line | Added up like the amount, approved invoices only |
| `reviews` | Question, evidence, choices, answer, reason, who, when | Also stores the numbers that were accepted |
| `audit_events` | What, who, when, why | Database blocks updates and deletes |

```mermaid
erDiagram
    vendors ||--o{ purchase_orders : has
    purchase_orders ||--o{ po_lines : has
    purchase_orders ||--o{ approvals : "used up by"
    runs ||--o{ run_stages : has
    runs ||--o| invoices : reads
    runs ||--o{ rule_results : has
    runs ||--o| approvals : "may create"
    approvals ||--o{ approval_lines : "uses units"
    runs ||--o{ reviews : "may ask"
    runs ||--o{ audit_events : records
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

## 6. Steps

Changed on 29 December 2026. The aim is depth: "Countersign never approves money the order doesn't explain, unless a named person accepts it in writing."

| Step | Done when | When |
|---|---|---|
| 0 Setup, 1 Rules | Done | 29 Dec |
| 1b Fix the rules | The nine review cases pass, rules are compared with outside sources, property and mutation tests run | 29 Dec |
| 2 Normal case | Tables exist in Supabase. A PDF goes from upload to decision on the live link | Done 29 Dec |
| 3 Dashboard, edge cases, review | History and filters, four edge cases, answer and resume | Done 29 Dec |
| 4 Evaluation and demo | Reported in EVALUATION.md. Video | Practice, FATURA and four real invoices done. Rules frozen on 30 Dec. Invoices we didn't write, and video: 31 Dec |

The result in step 4 is stated with its uncertainty. Only an invoice that should not be approved can be wrongly
approved, so a small unseen set can find a serious problem but cannot prove safety.

1 January is spare. Cut: quality screen, exports, passcode reset, stored email drafts, vendor page, mobile polish
beyond readable. If time still runs short, cut the FATURA group, then more mutation testing.
