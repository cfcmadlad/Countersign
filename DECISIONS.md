# Decisions

## The AI sees pictures of the pages, not the PDF

Gemini 3 models read the text stored inside a PDF as well as the picture of each page. White text on a
white page would therefore reach the AI. We draw each page ourselves and send only the pictures, so the
AI sees what a person sees.

- **Alternative:** send the PDF and tell the AI to ignore hidden text. That relies on the AI obeying.
- **Cost:** we draw every page on the server.

## How hidden text is found

We take the position of every piece of text in the file and look at the pixels there. If nothing is
visible, the text is hidden. One check covers white, transparent and covered text. Text that is
smaller than 3 points or outside the page is found by its size and position.

PDF.js, the library that reads the PDF, silently skips text outside the page. Our test caught this.
We now read text from a copy with very large pages, where nothing is outside.

- **Known limit:** hidden text placed exactly over visible text or a photo is not found, because the
  pixels there are not blank. The AI still never sees it.
- **Locked or damaged files are refused**, because we cannot say a file is clean if we cannot check it.

## One web request instead of Google's library

We call one Gemini address, once per invoice. A short function does that, so we do not need the 14 MB
package. All AI code sits behind one interface, `InvoiceReader`, so the provider can be replaced.

## Rules are plain functions

Each rule in `src/lib/rules/rules.ts` takes the facts and returns a result, the numbers it compared and one
sentence. No rule reads the clock, the database or the AI, so the same input always gives the same answer.
All rules run every time. The strictest result wins, and a check that could not run never counts as a pass.

The full table is in [docs/RULES.md](docs/RULES.md), compared with Oracle's invoice holds and CGST Rule 46.

- **Missing facts cannot be accepted.** A person can accept an overrun, but not a missing total.
- **An accepted exception covers only the numbers the person saw.** If the balance changes, we ask again.
- **A PO is linked only by its number.** Without one, we score the open orders and a person chooses.

## What rules version 2 fixed

A review showed that version 1 compared only the value before tax with the order. So it approved double prices,
goods that were never ordered, and any amount of tax. Nine cases were written as failing tests first, then fixed.
Every line is now compared with the order's items, prices and quantities, and tax must be the order's rate.

- **Only a copy of an approved invoice is rejected.** A copy of a held one is held, because the held one may be
  the fake. Otherwise a fraudster who sends a fake first gets the real vendor rejected.
- **A person's choice of vendor or order is never overwritten** when a step is repeated.

## What version 3 added

Units are now added up per order line across approved invoices. Before, 440 housings and then 360 more could both be
approved against 440 ordered, if the order total had room. Held invoices use nothing up. The order balance is
asked about before the units, because money is the bigger question.

## What versions 4 to 6 changed

Version 4 holds eight kinds of invoice that were wrongly approved. Version 5 lets genuine invoices pass that were held.
Version 6 has shorter sentences and the same conditions. Version 7 closes the wrong approvals that outside reviews found. [RULES.md](docs/RULES.md) lists each change.

## From upload to decision

- **The upload answers at once, and the work continues after it** (`after()` in Next.js). Each stage writes its result to
  the database. The page listens to those writes, and also asks every 5 seconds in case the live connection is blocked.
- **`after()` is best effort.** If the server stops half-way, "Try again" continues from what was saved. An invoice that
  was read is not read again.
- **The AI is checked against the file.** For 8 key fields, the characters it says it copied must be in the PDF's own text,
  and the value must follow from those characters. If not, the field is marked unclear and a person looks. A scan has no text, so we say "not available", never "passed".
- **Stages 4 to 7 show their checks early. Stage 8 loads everything and runs all rules again** with the order locked. Only
  stage 8 decides.
- **All inputs of the rules come in one statement**, so they are also from one moment.
- **When the AI does not answer, our own eight samples use a saved reading.** Only after every try has failed, after 30 seconds, or when
  the daily limit is used up. It is a real AI reading of the same file, saved on 30 December. The file is recognised by its SHA-256, never
  by its name, so an upload cannot get one. The page says so, the model is "saved reading", and all 16 rules still run on it. These
  runs are left out of the reading times and of every accuracy number.
- **When the AI is busy we try again after 1, 2, 4 and 8 seconds**, and the page says which attempt it is. When a limit is
  reached, we wait as long as the service asks, up to 30 seconds.
- **One query at a time per database connection.** The Supabase pooler lost replies when a connection sent several at once.
  All connections then hung, and the page stayed on "Working". In a test with 84 small jobs, 5 finished before and 84 after.

## How we know the rules work

1. **Examples.** Each rule's result, wording and numbers are fixed by tests, at the exact limits.
2. **Properties.** Thousands of random invoices and orders per run. An approved total is never more than the
   order's prices, quantities and tax explain, plus the stated allowances. To check these tests, we switched
   off six checks one at a time, and each was noticed. The first version missed one: random invoices rarely
   raised both halves of the GST together. The generator now does.
3. **Mutation testing.** Stryker changes the code in small ways and checks that a test fails. On 29 December 2026 it made 1,174 changes
   to the rules of version 3, and the tests noticed 1,159 (98.7%): 1,146 in the full run, and 13 more after adding tests
   for the new code and rechecking only that part. The very first run noticed 67%. The gaps included real ones: no test
   noticed when a rule stopped recording its numbers, or when a person was allowed to accept a hold that nobody may accept.
   Changes to text alone are not made, because the wording is fixed by the examples.

   On 30 December, with rules version 6 and more code, it was 1,619 of 1,762 (91.9%), see `evaluation/results/freeze.json`.
   In the evening's freeze, with version 7, it was 1,804 of 1,980 (91.1%), see `evaluation/results/freeze-2.json`.

The changes to version 3 that went unnoticed could not change a decision. We have not gone through all 143 of version 6, nor all 176 of version 7:

| Where | Change | Why it is harmless |
|---|---|---|
| `duplicates.ts`, sort (1) and `rules.ts`, sort of numbers (2) | `<` becomes `<=` or `>=` | Two runs never share an ID, two numbers never share a name, and both sides are sorted the same way |
| `facts.ts`, date pattern (2) | The pattern may match part of the text | The next line turns the date back into text and compares it, so extra characters still fail |
| `match.ts`, cheapest line (1) | `<` becomes `<=` | Only matters when two order lines fit equally and cost the same |
| `match.ts`, order period (1) and `rules.ts`, service period (2) | A check for a missing date is removed | A missing date compares as false either way |
| `money.ts`, rounding (1) | `< 0` becomes `<= 0` | Zero rounds to zero either way |
| `money.ts`, reusing a formatter (1) | A new one is made every time | Slower, same text |
| `money.ts`, price in another currency (1) and `rules.ts`, currency message (1) | "and" becomes "or" | Both values are always present or missing together |
| `rules.ts`, units on order (1) | A check for a missing quantity is removed | The next check, "above zero", also catches it |
| `rules.ts`, amount on order (1) | A check for a missing amount is removed | The next check, "not above zero", also catches a missing amount |

## The balance check and the approval are one step

We lock the vendor and the order, add up earlier approvals, run the rules, and save the approval before
unlocking. Two invoices approved at the same moment cannot both use the same money. With the locks removed,
our test for this fails, so we know it tests the right thing.

## Sample history is decided by the real rules

The seed script stores 13 past invoices and runs the rules on each. No decision is typed in.

## Gemini free limits

AI Studio shows 15 requests a minute, 250,000 input tokens a minute and 500 requests a day for our model,
checked on 29 December 2026. The app will stop at 400 a day, so some are left for the demo.

## Versions held back

TypeScript is 6.0, not 7, because the current lint tools do not support 7.

## Answering a hold

- **An answer starts a new attempt from stage 4.** The saved reading is used again, so there is no second AI call. The old
  attempt stays on record.
- **The server decides which answers are allowed**, from the rule and its numbers. Hiding a button is not a safeguard.
- **The role is a cookie, for the demo only.** The server checks it, but anybody can switch. Real use needs a login.
- **Declining and approving use the same lock**, so two people cannot answer the same question twice.

## A simple page viewer of our own

The browser's built-in viewer cannot mark a word. Ours draws the page with PDF.js, which we already use, and marks the text the
AI says it copied. In a scan there is no text to search, so the page is shown without a mark and the app says so.

## An attacker of our own

The rule stress test imports the real rules and tries dishonest invoices against them, in the visitor's browser. It costs no AI
call and writes nothing. It keeps the attempts that got the most money through and changes those again. The random seed is
fixed, so the same choice gives the same result. It tests the rules only: not reading, not hidden text, not deliveries.

On 30 December it got a new trick: one word of an ordered name becomes another, such as "repair", at the ordered price. All money on that
line then counts as too much. PO-1043, seed 1, 5,000 attempts: **₹7,13,910.56 got past rules version 6, and ₹5,903.70 past version 7.**
It also found two holes in the first draft of version 7. "Servo motor SD-200" passed for "Servo drive SD-200", because SD was read as the
initials of "servo drive", and "Refurbished encoder" passed for "Rotary encoder RE-40" the same way. Initials no longer stand for a word
that both names have. A name that has every word of the ordered item, and an added word, still counts as the ordered item. That is the
known gap in [RULES.md](docs/RULES.md).

## Browser tests run by hand

`npm run test:live` clicks through every sample in a real browser with the real AI. It is not part of the automatic checks,
because the free AI is limited and often busy. The automatic checks cover the same decisions without the AI. `npm run check:ui`
checks the screens the same way on GitHub. `npm run check:samples` sends every sample twice to the live link.

## Measurements

| Date | What | Where | Result |
|---|---|---|---|
| 29 Dec 2026 | Draw one page and check for hidden text | Vercel, Mumbai | 615 ms first time, then 270 and 288 ms |
| 29 Dec 2026 | Picture sent to the AI | One page | 85 KB |
| 29 Dec 2026 | AI reads one clean invoice, `gemini-3.5-flash-lite` | Developer's PC, 4 runs | 3.1, 3.8 and 4.5 s; 6.4 s when the first try failed and was repeated |
| 29 Dec 2026 | Tokens for that invoice | Same 4 runs | 1,201 in and 1,268 out, for each successful answer |
| 29 Dec 2026 | All 15 rules on one invoice, compared with 50 earlier ones | Developer's PC, 1,000 runs | median 0.5 ms, slowest 1% 1.6 ms, first run 25 ms (target: under 50 ms) |
| 29 Dec 2026 | All 16 rules of version 2, same setup | Developer's PC, 1,000 runs | median 0.57 ms, then 0.23 ms after reusing currency formatters. Unit tests: 16 s, then 4.5 s |
| 29 Dec 2026 | Upload to decision, real AI | Live URL, 2 invoices | 11.7 s and 8.4 s, of which the AI took 9.4 s and 7.5 s. **The target of 10 s was missed once** |
| 29 Dec 2026 | AI answer length for the everyday invoice | Live URL | **1,061 tokens before, 576 after** the shorter answer form |
| 29 Dec 2026 | The same AI call, repeated alone | Developer's PC, 12 calls on 3 invoices | 2.1 to 8.2 s when answered. 4 of 12 were refused as "busy" |
| 29 Dec 2026 | Upload to decision, every sample twice from a clean workspace | Live URL, 14 runs with AI | All 14 as expected. Median 8.1 s, fastest 3.2 s, slowest 16.5 s. **4 of 14 missed the 10 s target** |
| 29 Dec 2026 | Main page queries with 20,000 invoices | Local database, 15 times each | Medians: dashboard numbers 20 ms, list 3.6, search 3.9, one invoice 6.7, orders 5.7. `EXPLAIN ANALYZE` shows the list uses its index: 0.4 ms |
| 29 Dec 2026 | Lighthouse on a simulated phone, performance / accessibility | Live URL | Home 94 / 100, orders 98 / 100, invoice page **88 before, 97 after** loading the PDF viewer only when needed |
| 30 Dec 2026 | Our own steps, without the AI, after step 8 | Live URL, 5 runs | Middle 1.21 s, slowest 1.97 s. Reading in the same runs: 3.3, 3.5, 6.4, 9.6 and 11.0 s |
| 30 Dec 2026 | Inspecting the PDF: a count per colour value in place of lists that are sorted, and the picture read without a copy | Developer's PC, 8 samples | Middle per sample 154 to 431 ms before, 87 to 252 ms after, same output to the byte. **On the live server no gain was measured**: middle 429 and 469 ms |
| 30 Dec 2026 | Every sample twice, after the freeze | Live URL, 16 runs | All as expected. Our own steps: middle 0.85 s, slowest 2.1 s. Reading: 2.3 to 10.5 s |
| 30 Dec 2026 | The same, while we still waited the 30 s that a busy AI asks for | Live URL, 16 runs | All as expected, but three readings took 35, 38 and 69 s |
| 30 Dec 2026 | Lighthouse on a simulated phone, performance | Live URL | Home 96, orders 98, invoice page 95 |
| 30 Dec 2026 | Every sample twice, after the third freeze | Live URL, 16 runs | All as expected. Our own steps: 0.4 to 2.1 s. Reading: 2.1 to 8.3 s in 14 runs, a saved reading in 2 |
| 30 Dec 2026 | One first visit after 20 quiet minutes | Live URL, home page | First byte 1.02 s, whole reply 1.37 s (limit 3 s) |
| 30 Dec 2026 | Lighthouse on a simulated phone, performance, third freeze | Live URL | Home 99, orders 98, invoice page 100 |
| 30 Dec 2026 | 5,000 attacks on PO-1043 | Developer's PC, in the browser | 1.6 to 2 s, limit 3 s |
| 30 Dec 2026 | Database statements for one approved run | Test | 88 before, 39 after |

We set no target for the whole run, because most of it is the free AI service. What we measured: one page took from 2 to 14
seconds to read, and a long invoice 5 to 12. A busy service adds its waits. Our own steps have a limit: middle 1.5 seconds, slowest 2.5. The shorter answer
helps, but we cannot remove the queue of a free service.

The first 4 readings gave no hidden text to the AI. The last 3 were compared field by field and were identical and correct.
