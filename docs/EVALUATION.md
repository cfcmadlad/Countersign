# Evaluation

**Closed on 30 December 2026.** Reading was tested on 18 unseen documents. Decisions were tested only on our own samples and in our own
tests. So there is **no result about wrong approvals on unseen invoices**, and this page does not claim one. Two planned tests were not
done: eight unseen invoices for decisions, and six printed and photographed ones.

## Sealed reading sets, 30 December 2026

App code: the third freeze, `3134710`. The readings were committed as `77cf28a` before any answer was opened. Nothing was fixed
afterwards. These sets test reading only: their vendors and orders are not in our lists, so no decision was made.

| Field | 8 real receipts and invoices from Portugal | 10 made-up Indian GST invoices |
|---|---|---|
| Invoice number | 6 of 8 | 10 of 10 |
| Invoice date | 8 of 8 | 10 of 10 |
| Supplier tax ID | 6 of 8 | 8 of 10 |
| Currency | 7 of 8 | Not in the answers |
| Value before tax | 8 of 8 | 10 of 10 |
| Taxes | 8 of 8 | 30 of 30 |
| Total | 8 of 8 | 10 of 10 |
| Number of lines | 8 of 8 | 10 of 10 |
| Line description | 3 of 20 | 31 of 34 |
| Line quantity, unit price, amount | 57 of 60 | 102 of 102 |
| **All** | **119 of 144** | **221 of 226** |

- **Every total, tax, date and value before tax was right.** Tax IDs and invoice numbers were not.
- **The worst mistake: two wrong digits that were not marked as unclear.** On one faded receipt the AI read tax ID 502560097 for
  502580097, and invoice number VD123706054 for VD123706854.
- Two Indian tax IDs were misread: a Z as 2, and an I as 1. Both misreadings fail the app's check of the GSTIN format.
- The other differences in key fields: FTRO for FTR in an invoice number, marked unclear. "PT" in front of a tax ID. A currency left empty.
- Of the 20 wrong descriptions, 17 contain the whole expected text and add an item code or a second line. The other three are
  one misread name (INGNAR for INGMAR), one added comma, and one accent that the answer leaves out. The score stays as it is.
- One picture, sample-1217, was sent twice, because the AI did not answer the first time.
- We tested reading on 8 real documents from Portugal, none of them Indian. We have no decisions on real customer invoices.

Every difference is in `evaluation/results/sealed-real-final-score.json` and `sealed-invoicelm-score.json`. The scripts are
`scripts/read-sealed.ts` and `scripts/score-sealed.ts`.

## Third freeze, 30 December 2026, afternoon

Code commit: `3134710`, rules version 7. Summary: `evaluation/results/freeze-2.json`.

We froze a third time because an outside review found wrong approvals in version 6, such as aluminium billed as copper, a near-copy with a
slightly different amount, and one month billed in two parts. Each was first shown by a failing test. [RULES.md](RULES.md) lists the changes.

| Check | Result |
|---|---|
| Unit tests, database tests | 415 and 61 passed |
| Screen checks, `npm run check:ui` | All passed |
| Mutation test on the rules, one run | 1,804 of 1,980 changes noticed, 91.1%. We have not examined each of the 176 others |
| Eight practice samples, once | 8 of 8 decisions as expected, 193 of 204 fields exact |
| Every sample twice on the live link, each time as a new visitor | 16 of 16 as expected: the decision, the rule that decided and the person asked |
| The same again in the evening, after the documents were updated | 16 of 16 as expected. One used the saved reading. The other readings took 2.7 to 16.3 s |

- In 2 of the 16 live runs the AI did not answer, and the saved reading of that sample was used. So 14 of them tested the AI too. Those
  readings took 2.1 to 8.3 s. In an earlier set of 16 the same day it was 3 saved, and 13 readings of 2.0 to 16.1 s.
- The 11 fields that differ are of the same three kinds as in the second freeze below.
- The practice samples and the mutation test ran on `6600ed9`. After it only documents and one test changed.
- The rule stress test, PO-1043, seed 1: ₹5,903.70 got past version 7, and ₹7,13,910.56 past version 6.

## Second freeze, 30 December 2026, morning

Code commit: `415771d`, rules version 6. Summary: `evaluation/results/freeze.json`.

We froze again because the first freeze, `0e6d6fe`, had real mistakes. A review found wrong approvals, among them a changed
bank code and padded line amounts. Those are fixed, along with genuine invoices that were held, checks on the AI's
values, all wording, and speed.

| Check | Result |
|---|---|
| Unit tests, database tests | 372 and 43 passed |
| Screen checks, `npm run check:ui` | All passed |
| Mutation test on the rules | 1,619 of 1,762 changes noticed, 91.9%. Without `reason.ts`, which only makes the short texts: 95.1% |
| Eight practice samples, once | 8 of 8 decisions as expected, 193 of 204 fields exact |
| Every sample twice on the live link, each time as a new visitor | 16 of 16 as expected |

- The first mutation run noticed 90.8%. We added 18 tests and ran it again. No rule was changed. We have not
  examined each of the 143 changes that still go unnoticed, so we don't claim that all are harmless.
- The 11 fields that differ: nine item names of the long invoice include the small print under them, a letter O in the copied
  invoice number was read as a zero, and an empty tax was read as 0.00. None changed a decision.

| Sample, live | Decision, both times | Reading | Our own time |
|---|---|---|---|
| Matches its order | Approved | 7.2 and 7.1 s | 2.1 and 1.2 s |
| Third bill on one order | On hold | 5.4 and 5.7 s | 1.6 and 1.0 s |
| Scanned copy | Rejected | 5.1 and 5.7 s | 1.3 and 0.8 s |
| Monthly bill | Approved | 2.3 and 8.7 s | 0.6 and 0.8 s |
| New bank account | On hold | 2.3 and 2.3 s | 0.7 and 1.4 s |
| No order number | On hold | 2.5 and 2.7 s | 0.6 and 0.7 s |
| Long invoice | Approved | 5.4 and 10.5 s | 1.3 and 0.8 s |
| Dollar invoice | Approved | 6.0 and 2.9 s | 0.5 and 0.5 s |

An earlier set of 16 on the same day, on `0695663`, had the same decisions, but three readings took 35, 38 and 69 s. The AI
service answered "busy, try again in 30 s" and we waited that long. We now try again after 1, 2, 4 and 8 s.

## How it works

1. The expected answer for each document is written down first.
2. The AI instructions and the rules are frozen and committed.
3. Each group is run once with `npm run evaluate <group>`: the real pipeline and the real AI, on a local database. The
   script refuses to run an unseen group while the code has uncommitted changes, and it never overwrites a result.
4. If something is fixed afterwards, both runs are reported.

| Group | Documents | Who made them | May we tune on them? | Status |
|---|---|---|---|---|
| Practice | 8, first 6 | Us, the samples in the app | Yes | Done |
| Real, for tuning | 4 | Real shops in Portugal, CC BY 4.0. Reading only | Yes | Done, 73 of 88 fields right after one change to the AI instructions |
| FATURA, reading only | 4 | A public dataset, four different templates | No | Done |
| Photos | 6 | Us, printed, damaged and photographed | No | Not done, no photos were taken |
| Real receipts and invoices, reading only | 8 | Real shops in Portugal, CC BY 4.0 | No | Done, 119 of 144 fields right |
| InvoiceLM, reading only | 10 | A public made-up Indian GST set, CC BY 4.0 | No | Done, 221 of 226 fields right |
| Decisions on invoices we didn't write | 8 | A separate AI session | No | Not done |

## Results of the first freeze

Date: 29 December 2026. Model: `gemini-3.5-flash-lite`. Commit: `0e6d6fe`. Full output: `evaluation/results`.

### Decisions, practice group

| Expected | Approved | Held | Rejected |
|---|---|---|---|
| Approve (2) | 2 | 0 | 0 |
| Hold (3) | 0 | 3 | 0 |
| Reject (1) | 0 | 0 | 1 |

- **Wrong approvals: 0, worth ₹0.** Unnecessary holds: 0. Each hold also went to the expected role.
- This says little. We built the app with these six in front of us.

### Fields read

A field counts as right only if it is exactly the same. Letter case, spaces and the commas in amounts are ignored.
A field that is not on the page must be left empty.

| Field | Practice | FATURA |
|---|---|---|
| Vendor name | 6 of 6 | 4 of 4 |
| Vendor tax ID | 6 of 6 | 4 of 4 |
| Invoice number | 6 of 6 | 4 of 4 |
| Invoice date | 6 of 6 | 4 of 4 |
| Order number | 6 of 6 | 4 of 4 |
| Currency | 6 of 6 | 4 of 4 |
| Value before tax | 6 of 6 | 4 of 4 |
| Total | 6 of 6 | 4 of 4 |
| Number of items | 6 of 6 | 4 of 4 |
| Everything else: taxes, bank details, period, each item | 76 of 76 | Not compared |
| **All** | **130 of 130** | **36 of 36** |

- FATURA pages are clean computer images. They test unfamiliar layouts, not bad photos.
- They match none of our orders, so no decision was made on them.
- One FATURA page names no seller, no currency and no total. The AI left those empty and did not guess.

### Hidden text, without AI

We ran the hidden-text check on the 11 PDFs in `tests/compare` of
[invoice2data](https://github.com/invoice-x/invoice2data). These are real layouts, so they were checked on our own
computer only, never sent to the AI, and are not in this repository.

**Result: 0 of 11 held.** One has a tiny software credit and an off-page page number, which gives a note, not a hold.
An earlier version of the check wrongly held 1 of the 11.

## Failures and corrections

- **Wrong decisions on these samples: none so far.** Wrong fields: see the freeze above.
- The first practice run on this day reported 18 wrong fields. All 18 were right: the AI wrote `60,000.00`, and our
  *scoring* did not ignore the commas. The scoring was fixed, and practice was run again. The app itself was not changed.
- In a trial before the freeze, the AI read a capital I in an invoice number as a 1 (`1I8` as `118`). The duplicate
  check treats the two as alike, so the copy would still be caught. The sample now uses a letter O for a zero.

## How sure can we be?

Only an invoice that should *not* be approved can be wrongly approved. A handful of unseen invoices can find a serious
problem. They cannot prove safety. That takes a few hundred real invoices from the buyer.

## If an accounts person has 15 minutes

See [evaluation/AP-PERSON.md](../evaluation/AP-PERSON.md) for three tasks and a note sheet.

## Credit

FATURA: "FATURA: A Multi-Layout Invoice Image Dataset for Document Analysis and Understanding",
[Zenodo 10371464](https://zenodo.org/records/10371464), licence CC BY 4.0. We put four of its images into PDF files and
changed nothing else.

Real receipts: Francisco Cruz and Mauro Castelli, "Dataset of invoices and receipts including annotation of relevant fields",
[Zenodo 6371710](https://zenodo.org/records/6371710), licence CC BY 4.0. Cropped, made smaller, personal details covered.

InvoiceLM: "indian-gst-invoices" by Divya52, [Hugging Face](https://huggingface.co/datasets/Divya52/indian-gst-invoices), licence
CC BY 4.0. Each picture was put on one PDF page.
