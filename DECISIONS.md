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

- **Missing facts cannot be accepted.** A person can accept an overrun, but not a missing total.
- **An accepted exception covers only the numbers the person saw.** If the balance changes, we ask again.
- **A repeat with the same items and amount is held**, unless the order is recurring and the invoice shows a
  new service period. This also holds some honest repeat deliveries. We prefer a question to a double payment.
- **A PO is linked only by its number.** Without one, we score the open orders and a person chooses.
- **GST rates are not checked**, only the type of tax and the arithmetic. One invoice can mix several rates.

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

## Measurements

| Date | What | Where | Result |
|---|---|---|---|
| 29 Dec 2026 | Draw one page and check for hidden text | Vercel, Mumbai | 615 ms first time, then 270 and 288 ms |
| 29 Dec 2026 | Picture sent to the AI | One page | 85 KB |
| 29 Dec 2026 | AI reads one clean invoice, `gemini-3.5-flash-lite` | Developer's PC, 4 runs | 3.1, 3.8 and 4.5 s; 6.4 s when the first try failed and was repeated |
| 29 Dec 2026 | Tokens for that invoice | Same 4 runs | 1,201 in and 1,268 out, for each successful answer |
| 29 Dec 2026 | All 15 rules on one invoice, compared with 50 earlier ones | Developer's PC, 1,000 runs | median 0.5 ms, slowest 1% 1.6 ms, first run 25 ms (target: under 50 ms) |

All 4 runs gave no hidden text to the AI. The last 3 were compared field by field and were identical
and correct. This is one clean sample; difficult scans are measured in the evaluation.

**Target for a whole run: under 10 seconds** for a one-page invoice when the AI answers first time.
Reading takes up to about 5 seconds, which leaves 5 for everything else.
