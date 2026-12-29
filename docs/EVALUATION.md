# Evaluation

**Not finished.** 10 of the 22 planned documents have been run. The 12 that matter most, six photographed prints and
six invoices made by someone else, are still to come. Until then there is **no result about wrong approvals on unseen
invoices**, and this page does not claim one.

## How it works

1. The expected answer for each document is written down first.
2. The AI instructions and the rules are frozen and committed.
3. Each group is run once with `npm run evaluate <group>`: the real pipeline and the real AI, on a local database. The
   script refuses to run an unseen group while the code has uncommitted changes, and it never overwrites a result.
4. If something is fixed afterwards, both runs are reported.

| Group | Documents | Who made them | May we tune on them? | Status |
|---|---|---|---|---|
| Practice | 6 | Us, the samples in the app | Yes, the only group | Done |
| FATURA, reading only | 4 | A public dataset, four different templates | No | Done |
| Photos | 6 | Us, printed, damaged and photographed | No | Waiting for the photos |
| Friend | 6 | Someone who does not know the rules, answers sealed | No | Waiting for the PDFs |

## Results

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

- **Wrong decisions: none so far. Wrong fields: none so far.**
- The first practice run on this day reported 18 wrong fields. All 18 were right: the AI wrote `60,000.00`, and our
  *scoring* did not ignore the commas. The scoring was fixed, and practice was run again. The app itself was not changed.
- In a trial before the freeze, the AI read a capital I in an invoice number as a 1 (`1I8` as `118`). The duplicate
  check treats the two as alike, so the copy would still be caught. The sample now uses a letter O for a zero.

## How sure can we be?

Only an invoice that should *not* be approved can be wrongly approved. If 8 of the 12 unseen invoices are like that,
zero wrong approvals would show only that the true rate is probably **below about 31%** (95% confidence). Twelve
documents can find a serious problem. They cannot prove safety. That takes a few hundred real invoices from the buyer.

## If an accounts person has 15 minutes

See [evaluation/AP-PERSON.md](../evaluation/AP-PERSON.md) for three tasks and a note sheet.

## Credit

FATURA: "FATURA: A Multi-Layout Invoice Image Dataset for Document Analysis and Understanding",
[Zenodo 10371464](https://zenodo.org/records/10371464), licence CC BY 4.0. We put four of its images into PDF files and
changed nothing else.
