# Build plan: the last round

## Status

| Step | Status |
|---|---|
| 0 Save the plan, set the speed limits | Done, `da3f61b` |
| 1 Close the wrong approvals | Done, `9b01e96` |
| 2 Stop holding genuine invoices | Done, `24587a7` |
| 3 Check the AI's values, not only its quotes | Done, `64c3dcb` |
| 4 Invoices that look real | Done, `1666470` |
| 5 The run page | Replaced by UI, parts A to D |
| 6 The dashboard says why | Done, `2b2f7d1` |
| UI, parts A to D | Done |
| 7 Plain wording on every screen | Done, `38fbf8e` |
| 8 Speed, and an honest wait | Done, `c0ef04e` |
| 9 "Rule stress test" | Done, `15be120` |
| Freeze | Done, code commit `415771d` |
| Sealed reading sets | Done on 30 December, readings `77cf28a` |
| Sealed decision set (antigravity) | Dropped. The files were not available |
| Photos | Dropped. No photos were taken |

## Starting numbers, before any fix

Measured on 30 December 2026 on commit `f308bf5` with `npm run check:speed -- --runs` and the statement test. Lighthouse is
from 29 December. Run times are the five latest live runs from that evening.

| What | Start | Limit |
|---|---|---|
| Database statements for one approved run | 88 | 45 |
| Our own time per run, without the AI | Middle 1.44 s, slowest 1.97 s | 1.5 s and 2.5 s |
| Successful AI calls: normal, after an answer, exact copy | 1, 0, 0 | 1, 0, 0 |
| First byte: home, orders, run | 0.07, 0.06, 0.06 s | 0.2 s |
| Whole reply: home, orders, run | 0.28, 0.29, 0.26 s | 0.4 s |
| JavaScript on the home page, compressed | 142 KB | 160 KB |
| All 16 rules on one invoice | 0.03 ms for a simple one | 1 ms |
| Lighthouse on a phone: home, orders, run | 94, 98, 97 | 90 |

## Log

**Step 0.** The four real invoices were in `evaluation/real-invoices-tuning/real-tuning`. They are now in
`evaluation/real-tuning`, where the plan expects them. AI calls: 0.

**Step 1.** All eight findings were reproduced as failing tests first, and all were right. Rules version 4. All samples keep
their decisions, checked with saved AI readings (`samples.db.test.ts`). One side effect: checking "invisible" before "tiny"
now holds one of 11 real invoices, because of the invisible stamp "Powered by TCPDF". AI calls: 0.

**Step 2.** Rules version 5. The attacker of step 9 is plain code, `src/lib/attacker/attack.ts`, with a test. Out of 5,000
attempts per order, the most it got past the rules was about ₹5,912 on every open rupee order, and ₹12 with no price tolerance.
It found one gap that is now closed: a line that names two ordered items was compared with the dearer one. Two larger
numbers on the way were mistakes in its own counting, not approvals of too much money. AI calls: 6, all samples as expected.

**Step 3.** Eleven wrong values with a right quote are now held, among them a missing digit and a wrong date. All samples
keep their decisions with saved readings. Service periods and the currency are not worked out again. AI calls: 0.

**Step 4.** Expected decisions were written in `evaluation/practice-set.ts` before the first run. All eight samples agree
(`practice-5.json`). The first redraw of the poor scan had smaller print, and one bank digit was misread. The print is
now as large as before. The long invoice took 9.3, 11.1 and 11.7 s, middle 11.1 s. On the four real invoices, 54 of 88
fields were right, and 73 after one change to the AI instructions: decimal commas, and round-off is not a tax.
Still misread: one net amount, one number and small print next to item names. AI calls: 32.

**Step 6.** `src/lib/rules/reason.ts` makes the short reason. 53 cases run the real rules, at least one per rule. At
1440x900 the numbers and six rows show without scrolling, before it was one row. The full sentence is now under the
headline only. The journeys in `tests/journeys.spec.ts` get the new texts together with step 7.
All page limits pass. Our own time per run is over its step 8 limit: middle 1.8 s, slowest 3.64 s, over five runs of
which two were made from a laptop. AI calls: 3.

**UI, parts A to D.** The Invoices screen and the invoice screen follow the approved pictures. All sizes, Orders, errors
and "Page not found" use the same parts. `npm run check:ui` runs the built app with a local database and saved readings, so
it makes no AI calls, and checks 20 things in about a minute. On GitHub it is the job "screens". It found one real mistake,
a list built in a way screen readers can't follow, which is fixed. AI calls: 0.

**Step 7.** New texts for every rule, stage, error and button. Rules version 6. No number was left out: the tests compare the
whole sentences. The changes that were not in the plan are in [WORDING.md](WORDING.md). Older results in the history keep
their old wording, and the short reasons understand both. The journeys in `tests/journeys.spec.ts` have the new texts. AI calls: 0.

**Step 8.** The uploaded PDF is used from memory. The stages before the decision run the rules in memory on inputs loaded
once per stage that changes them, and all six inputs come in one statement. The end of a stage and the start of the next are
one statement. The final decision still loads everything again under its locks. The AI's status is checked before its answer,
a wait that the service asks for is followed up to 30 s, and the reading stage shows "Reader busy, attempt 2 of 5". All pages
go to the AI in one call, so the page count is shown and not "page 1 of 2". Measured live on 30 December, five runs:

| What | Before | After | Limit |
|---|---|---|---|
| Database statements for one approved run | 88 | 39 | 45 |
| Our own time per run, middle | 1.8 s | 1.21 s | 1.5 s |
| Our own time per run, slowest | 3.64 s | 1.97 s | 2.5 s |
| Whole reply: home, orders, run | 0.31, 0.27, 0.28 s | 0.27, 0.29, 0.29 s | 0.4 s |
| JavaScript on the home page, compressed | 152.63 KB | 152.62 KB | 160 KB |
| All rules on one invoice | 0.03 ms | 0.03 ms | 1 ms |

Reading took 3.3 to 11.0 s in those runs. "Before" is from after step 6 and the UI. AI calls: 5 that succeeded.

**Step 9.** The screen runs `attack.ts` in a web worker, on the orders as this visitor sees them. Bank details are replaced
before they reach the browser. On PO-1043, 5,000 attempts take 1.6 to 2 s on the laptop. With today's policy the most that got
past was ₹5,911.63, close to the ₹5,902 of the small version in the plan. With 0% tolerance it was ₹12, with 5% and a cap of
₹20,000 it was ₹23,608.31. The cap needs its own control: with 5% and today's cap the result stays at ₹5,907.76. AI calls: 0.

**Freeze.** Results are in [EVALUATION.md](EVALUATION.md). The first live round showed that following the service's "try again
in 30 s" made three readings 35 to 69 s long. That part of step 8 was changed: a limit is still followed, "busy" is tried
again after 1, 2, 4 and 8 s. The slowest reading was then 10.5 s. PDF inspection was made faster on the laptop, with no
gain measured live. Unused files are gone: FRIEND.md, components.json and the package lucide-react. AI calls: about 50.

## The plan

This is the last round of building on Countersign. It combines two independent reviews and a comparison with real invoices. Code freezes at 10 pm on 30 December. 31 December is for the sealed tests, the video and the form.

Findings marked [confirmed] were reproduced on a separate copy of commit f308bf5. For the others, reproduce them first. If one is wrong, tell me and skip it.

### Limits

Work in the order below. Each step gets its own commit and deploy, so any step can be undone.

For every rule fix, write the failing test first.

No new services or paid plans. One new screen, in step 9. No new rules: we are correcting the 16 we have.

Database changes only add things. Don't change or delete existing orders, vendors, amounts already approved or history. The test invoices depend on them.

The six samples and four edge cases must keep the same decisions.

Run only the tests a change affects, plus npm run check:speed from step 0. Run the full set once, at the freeze.

Stay inside the free AI limits, and tell me the AI calls used after each step.

No fake delays, and no claim we haven't measured.

After each step, update docs/BUILD_PLAN.md, then tell me in three plain sentences what changed and why, with the speed numbers. For screens, show before and after at 1440×900 and 390×844.

I say yes in advance to the rule, database and sample changes described here. For anything else, ask.

## Step 0: Save the plan and set the speed limits (first, before any fix)

Save the plan. There is no CLAUDE.md or AGENTS.md yet.

Write this whole plan to docs/BUILD_PLAN.md: every step with its tables, the reason, the "done when", and a status (to do, doing, done with commit hash, dropped and why). Don't shorten it. docs/PLAN.md stays as the original design, with a link to the new file.

Write AGENTS.md, under 60 lines: what the app is, the commands, the limits above, the wording rules, the speed limits, "read docs/BUILD_PLAN.md first and continue at the first step that isn't done".

CLAUDE.md has one line, @AGENTS.md, so there is only one copy to keep right.

The repo is public. Leave out keys, anything from D:\Countersign-sealed, and the questions at the end of this prompt.

Move docs/INTERVIEW.md and docs/DEMO.md to D:\Countersign-private and remove the links to them. They are my own preparation, and Zamp can read the repo. They stay in the git history. Don't rewrite it.

Measure first. Build npm run check:speed. It fails with exit code 1 when a limit is broken. Save the starting numbers in docs/BUILD_PLAN.md.

| What | Now | Limit |
|---|---|---|
| Database statements for one approved run | About 85, counted from the code | 45 |
| Our own time per run, without the AI | 1 to 3 s | Middle value 1.5 s, slowest 2.5 s |
| Successful AI calls per invoice | 1 | 1. Zero after a person answers, zero for an exact copy |
| Home, orders and run page, whole reply, from India, warm | 0.24 to 0.37 s | Middle value 0.4 s |
| First byte of those pages, warm | 0.06 to 0.17 s | Middle value 0.2 s |
| JavaScript on the home page, compressed | 148 KB | 160 KB |
| All 16 rules on one invoice | 0.23 ms | 1 ms |
| Lighthouse performance on a phone | 94, 98 and 97 | 90 on every page |

Count statements in the database test with a fake reader, so it is exact, costs no AI and runs on GitHub. Count BEGIN and COMMIT too.

Measure pages with 10 warm requests each. Take our own time from the saved stage times: five live runs before step 1 and five after step 8, not after every step.

The statement and time limits for a run apply from step 8. Until then, a step may not make them worse than the start. All other limits apply from now.

If a step breaks a limit, fix it before the next step. Don't raise a limit without asking me.

## Step 1: Close the wrong approvals (by 11 am)

All of these are approved today and must not be.

| Problem | Fix |
|---|---|
| [confirmed] 50 lines ordered at ₹10 are billed at ₹11 each. The ₹1 rounding allowance hides it. | Compare each line's amount with quantity × ordered price × 1.02, plus one paisa. Keep the ₹1 allowance only for adding up and for the final total. |
| [confirmed] The bank code changed, but no account number is printed. | Check the code even without an account number. |
| [confirmed] The same recurring bill with ₹0.50 added and no service period. | Compare totals within the ₹1 allowance, in the code and in the SQL. Hold a recurring bill that has no service period. |
| [confirmed] The same recurring bill with a made-up period in 2020. | The period must fall inside the order's dates. |
| [confirmed] The single word "Precision" matches "Precision actuator assembly". | See the matching rule in step 2. |
| [confirmed] The ₹5,000 cap can be passed. The cap covers the order total, but the 2% on price has no cap of its own. Bill fewer units at 2% more each, and PO-1043 pays ₹13,885 too much with GST. | In the order balance rule, also compare the billed amount with units billed × ordered price. The extra on the whole order may not pass the same allowance. The approved units and amounts are already stored. Leave out lines a person accepted that are not on the order. I tried this: the most that gets through falls to ₹5,902, which is ₹5,000 plus GST and rounding. |
| [confirmed] White 2.5-point text is only noted, not held. | Check "invisible" before "tiny". |

Also:

[confirmed] A tiny PDF with a huge page size uses hundreds of MB of memory. Lower the drawing scale so that no page goes above 8 million pixels.

[confirmed] Hidden text that crosses a table line is missed. Don't fix it now. Write it down as a known limit.

Change the hidden-text wording. "It had no effect" is more than we can prove, because faint text can still be in the picture the AI sees. Use the sentence in step 7.

README says Countersign "never approves money the order doesn't explain". State the exact promise, including the 2% price tolerance, the order limit and the ₹1 rounding.

## Step 2: Stop holding genuine invoices (by 1 pm)

Real invoices look like this, and we hold them.

[confirmed] Two GST rates on one invoice. Add an optional GST rate to each order line. When it is empty, use the order's rate, so existing orders don't change. Expected GST is the sum over the matched lines. Allow ₹1 of rounding.

[confirmed] Freight. Don't add a rule. If a company agrees to pay freight, it is on the order, so store it as an ordinary order line with its own price and GST rate. Freight that is not on the order is still held, which is correct.

[confirmed] Extra codes in the item name, such as "Pump casing, ductile iron - SKU PC-402 HSN 8413". Match an item when all three are true:

at least 75% of the ordered words are present, or more than half of the billed words are in the order

at least two words are shared, or one if the ordered name has only one word

the two do not carry different numbers: bearing 6206 must never match bearing 6205. Compare only the digits, so "3mm" equals "3 mm"

I tried this on the seeded orders. "Steel, tonne" still matches PO-1046, which the poor scan needs. The large and medium boxes still look alike, so the price check has to separate them. Add a test for that.

[confirmed] No unit price printed. Use amount ÷ quantity.

[confirmed] Dates such as 05/12/2026. When the invoice has a valid GSTIN, read the date as day/month. Otherwise keep asking a person.

[confirmed] "Tax: 0.00" with no subtotal. Treat zero tax like no tax.

[confirmed] Pale "ORIGINAL FOR RECIPIENT" marks. Note them, don't hold, but only for the three exact phrases that GST invoices use: ORIGINAL FOR RECIPIENT, DUPLICATE FOR TRANSPORTER, TRIPLICATE FOR SUPPLIER.

Zamp's guide names two cases we have no test for. Bundled lines, such as "Goods as per PO-1043" for one lump sum, and prices that already include GST. Both should be held, with a reason that says exactly that: "Line amounts include GST. The order is before GST." Add one test for each.

"CU WIRE 1.5SQMM FR" for "Copper wire 1.5 sq mm" stays on hold. A person should decide that one. Say so in the docs.

Then build the attacker for step 9 as plain code with a test, without a screen. It is the best check that steps 1 and 2 worked. The rules for it are in step 9.

## Step 3: Check the AI's values, not only its quotes (by 2 pm)

[confirmed] check-source.ts checks that the copied text is somewhere in the PDF. It never compares that text with the value we use. An invoice number with a missing digit and a wrong date both passed and were approved.

Work the value out again from the copied text, in code. Handle 1,18,000.00, 118,000.00 and 118.000,00. Compare it for the invoice number, date, order number, tax ID, bank account, bank code and amounts. If they differ, mark the field unclear, so the existing rule asks a person.

Match whole words and numbers. src/lib/pdf/find-text.ts already does this.

Check that each line's quantity, unit price and amount appear in the PDF text.

For scans, keep saying that this check is not available.

Done when the wrong values are held and every sample still gets its old decision. If a good invoice is now held, fix the comparison, not the limit.

## Step 4: Invoices that look real (by 4 pm)

Our samples have one or two lines and lots of white space. Real ones have up to 22 lines over two pages, codes, tax tables, stamps and blank boxes.

Redraw the six samples in at least three clearly different layouts, keeping every fact and decision. The Indian ones need: HSN codes, a unit column, bill-to and ship-to, place of supply, tax summary by HSN, amount in words, round-off, declaration, signature block, and some printed but empty boxes. Add an IRN and QR block to one or two. The QR code must say that the invoice is fictional.

Add a long invoice with two tax rates, titled "Tunga, electrical items: 2 pages, PO-1057". Create a new order, PO-1057, for Tunga Electricals with about eight items and a freight line. The invoice runs over two pages, uses 5% and 18% GST, and puts product codes in the item names. Expected: approved.

Add a dollar invoice, titled "Redwood, rotary encoders: PO-1054", from Redwood Motion Controls: 20 rotary encoders on PO-1054, in a US layout with "Invoice #", "Net 30" and "Amount due". Expected: approved, with the foreign vendor note.

Look up every HSN code and GST rate on an official site and save the link. The 12% and 28% rates mostly ended in September 2025, so don't use them.

Write down the expected decision and rule before running each new one. If the app disagrees, show me. Don't change the sample to get a nicer result.

Don't touch the printed set in evaluation/print.

Measure the reading time of the long invoice three times. If the middle time is above 20 seconds, cut it to six items and tell me.

### Tune the reading on real invoices

evaluation/real-tuning has 4 real invoices, photographed, with staples, handwriting and faded print. They are Portuguese, in euros, with 23% tax inside the prices. Licence CC BY 4.0, so they may be in the repo and may go to Gemini. Names and bank details are covered. Keep CREDIT.txt and add the credit to the README.

Run each once and compare number, date, supplier tax ID, net, tax, total and lines with answers.json. They are held because the vendor is unknown, so score only the reading.

You may change the instructions to the AI once, for a general mistake such as decimal commas. Nothing may name these vendors. Afterwards every sample must still read the same.

Eight more real ones stay sealed until after the freeze.

## UI: the approved design (30 December). It replaces the parts of steps 5, 6 and 7 that it names

This is the approved design for every screen of Countersign. It adds to the final prompt and doesn't change any rule, decision, database table or evaluation step. The freeze stays at 10 pm on 30 December.

### Before you change anything

Add ui-reference/ to .git/info/exclude. The folder is for you only and must never be committed, because the repo is public.

Open every picture in ui-reference/screens. ui-reference/html has the same screens as plain HTML, so you can read exact sizes, colours and icon shapes. They are pictures of the result, not code to paste in. Build with our own components and real data.

If the folder is missing, carry on. This text has every size you need.

Save this prompt in full to docs/BUILD_PLAN.md as "UI", next to the steps it changes, and add the size, colour and focus rules to AGENTS.md.

Tell me in five lines which files you will change and what, if anything, you can't build as shown. Then start. The design is approved, so don't wait for a yes.

### What this replaces in the final prompt

| Final prompt | Now |
|---|---|
| Step 5, "Show me a simple sketch first and wait for my yes" | Removed. The pictures are the sketch. |
| Step 5, layout | Part B below. The decision goes on the left, the invoice on the right. |
| Step 6, "Make the upload area smaller" | The opposite. Make it larger, full width, at the top. See part A. |
| Step 6, numbers above the table | They become the filter tabs. |
| Step 7, heading and names of the samples | The names in part A. |
| Step 7, "Drop an invoice PDF or choose a file", "PDF, up to 4 MB, 5 pages" | "Drop an invoice PDF here", a "Choose a file" button, "Up to 4 MB, 5 pages" |
| Step 7, "Processing time, Median of 3 invoices" | "Typical time 8.4 s", with the real middle value |
| Step 7, "Confirm new account by phone" | "Confirm account" |
| Step 8, item 7 | Same, plus the usual reading time. See part B. |

Everything else in steps 5 to 9 stays. That includes the short reasons, the "Result" column, the plain wording, phone cards for invoices, the sample history fixes and the speed limits. If the final prompt and this one disagree about how something looks, follow this one. If they disagree about a rule, a decision or a number, follow the final prompt.

Where to start

Step 5 not started: do parts A to D in place of steps 5 and 6, then go on to step 7.

Step 5 or later already done: do parts A to D now as changes to what exists, then return to where you were.

Commit and deploy after each part, so that any part can be undone.

### Rules for every screen

One thing stands out. On each screen, one thing is strongest:

Invoices, with something waiting for me: the amber rows.

Invoices, with nothing waiting: the solid blue "Choose a file" button.

Held invoice: the amber sign and its headline.

Nothing else may be a solid dark or bright block. The selected filter is an outline, not a black button.

Sizes

| What | Size |
|---|---|
| Body text | 18 px, line height 1.4 |
| Smallest text anywhere in the app | 16 px. The invoice picture itself is the only exception |
| Headline of an invoice | 36 px, weight 600. On a phone 26 px |
| "2 invoices need my review" | 28 px, weight 600 |
| Section heading | 20 px, weight 600 |
| "Choose a file" | 56 px high, text 20 px |
| Decision buttons | 52 px high, text 18 px |
| Any other button or field | at least 44 px high. Small links in text at least 24 px |
| Header | 56 px high |
| Content width | up to 1328 px, with 56 px at the sides, 24 px below 900 px wide, 16 px on a phone |

Use rem, so that the browser's own text size setting works. Font: IBM Plex Sans in 400, 500 and 600, loaded through next/font so nothing comes from another site. Use tabular figures for all amounts. Our JavaScript limit still applies.

Colours. Put these in one place as tokens and use only them.

| Token | Value | Use |
|---|---|---|
| ground | #f3f4f1 | Page background |
| surface | #ffffff | Sheets |
| ink | #17211e | Text, button borders |
| soft | #4b5753 | Labels |
| line | #dde1dc | Thin dividers |
| control | #7d8a83 | Borders of fields, samples and the upload area |
| blue | #1d4ed8 | Things to click, focus ring |
| amber | #ffb02e | A problem that needs me. Always with the edge |
| amber-edge | #a85800 | 1.5 to 3 px edge around every amber mark |
| hold-text | #8a4300 | Words about the problem |
| hold-wash | #fff3dc | Background of my held rows, border #e3b765 |
| red | #b3261e | The rejected cross only |
| green | #2e6a4f | The tick on an approved invoice only |

No gradients. The only shadow is on the enlarged cut-out and, very lightly, on the selected role.

State icons. The sign is the shape. No circle, square or octagon around it. Copy the paths from ui-reference/html/On hold.html.

| State | Icon |
|---|---|
| On hold, waiting for me | Two thick amber bars with the amber edge |
| On hold, older or assigned to someone else | The same two bars, white inside |
| Approved | Tick. Green in the headline, soft grey in lists and stages |
| Rejected | Red cross |
| Not started | Small hollow grey circle |
| Running | Blue ring that turns |

A word is always beside the icon. The nine stages on a phone are the only exception, and there every icon has a name for screen readers. "Reject" and "Approve" buttons have a cross and a tick before the words, both in ink.

Movement. Only the running icon moves. Nothing slides, fades in or jumps when a result arrives. Every click shows a response within 0.1 seconds, even if the answer takes longer.

### Part A: the Invoices screen

See 1 Invoices and 2 Nothing waiting. From top to bottom at 1440 × 900:

1. Add an invoice. One white sheet across the full width, starting 20 px under the header.

Left part, 5 of 13 shares: heading "Add an invoice", then the upload area, about 480 × 206 px, with a 2 px dashed control-grey border. Inside, centred: "Drop an invoice PDF here", the "Choose a file" button with an upload arrow, "Up to 4 MB, 5 pages". The whole area accepts a dropped file. If I kept the line about confidential invoices, it goes here as the last line.

Right part, 8 of 13 shares: heading "Or try a sample", then eight buttons in 4 columns and 2 rows, each about 183 × 97 px, with a 1 px border and two lines of text.

"Choose a file" is white with an ink border while something waits for me. It is solid blue when nothing does. Position and size never change.

It must look like a normal form, not like an advert: no picture, no coloured background, no slogan.

| Sample | First line, 17 px bold | Second line, 16 px |
|---|---|---|
| Pump casings | Matches its order | Kaveri, PO-1043 |
| Third invoice | Third bill on one order | Kaveri, PO-1042 |
| October bill, rescanned | Scanned copy | Nandi, October |
| December bill | Monthly bill | Nandi, December |
| Hidden text and new account | New bank account | Sahyadri, PO-1044 |
| Poor scan | No order number | Palar, scan |
| Long invoice | Long invoice | Tunga, PO-1057 |
| Dollar invoice | Dollar invoice | Redwood, PO-1054 |

If the last two don't exist yet, leave them out. Don't show empty places.

2. What waits for me. "2 invoices need my review" with "₹5,07,400 on hold" beside it. Count only invoices that the selected role can answer. Below it, one amber-wash sheet with a 58 px row each: icon and "On hold", the short reason in blue 19 px bold as a link, vendor, invoice number, order, amount, date. When there is nothing: "Nothing needs my review" and no sheet. Show at most five rows, then a link "Show all 8".

3. Filters that are also the figures. All, On hold, Approved, Rejected. Each has its count in bold and the amount under it, with ₹ and $ kept separate. The selected one has a white background and an ink outline. On the right: "Typical time 8.4 s" and a search field for invoice, vendor or order. Leave out the typical time when there is no measured value.

4. All other invoices. One white sheet, 46 px rows, with the same columns as above. Don't repeat the rows from part 2 while "All" is selected. "All checks passed" is plain soft text. A reason is an underlined ink link. The table needs real column headers. They may be hidden from view, but not from screen readers.

Done when, at 1440 × 900, I see without scrolling: the whole upload area, all samples, my held invoices, the filters and at least four more rows.

### Part B: the invoice screen

See 3 On hold, 4 Click a number, 5 Hidden text, 6 Reading and 7 Approved.

Top band, white, 192 px high, the same height in every state:

The state icon at 56 px, then the headline: the short reason, "Reading the invoice" or "Approved for payment". Under it: state, invoice number, vendor, amount with GST.

On the right: "Reading 7.5 s" and "Checks 0.9 s".

The nine stages in nine equal columns, joined by a thin line. Each has a 28 px icon, its name, and one short second line with a time or a result such as "5 of 5", "44 units over" or "Hold". A stage with a problem has its name in bold and its second line in hold-text. Each stage is a button that opens its details in the panel.

The stages never move or change size, from the first second to the result.

Below it, two sheets side by side, 24 px apart, 612 px high at 1440 wide:

Left, about 600 px: the panel. Tabs: Decision, Extracted fields, Checks, History.

Right, about 704 px: the invoice. Cut off the empty page margins so that the invoice is as large as possible. It always fits the width. Keep page buttons for long invoices.

Decision tab, over the order. In this order:

"PO-1042, billed before GST"

The sum: 2 approved invoices ₹6,70,000, this invoice ₹3,40,000, a line, would reach ₹10,10,000, order value ₹10,00,000, and "Over the order ₹10,000" at 24 px in hold-text.

The end of the bar, enlarged. Let over be what the invoice would reach, or the limit if that is higher, minus the order value. Draw from order − over to order + 1.5 × over. Grey up to the order value, amber from there to what the invoice would reach. A solid mark at the order value and a dashed mark at the limit, both with a label. Labels must not overlap. If the invoice does not pass the order value, show a plain full-length bar instead. Give the drawing a text alternative with the three amounts.

Any second problem in one grey line: "Also 44 bearing housings over: 484 billed, 440 ordered."

The label "Reason (more than ₹5,000 over needs a manager)". Build the amount from the setting, don't type it in. Then the field and the two buttons side by side: "Reject invoice" and "Approve over limit". Both are white with an ink border and the same size. Neither is highlighted, because the app must not push the person towards an answer.

Decision tab, other problems. Keep the same frame: heading that says what is wrong, evidence, other issues, reason, two equal buttons. For two values that should match, use the small table from 5 Hidden text: "On file" and "This invoice", with only the differing value marked amber. Show account numbers with the last four digits only. The hint in the reason field there is "Who you spoke to, and when".

Decision tab, approved. The sum, a bar for the order, "16 of 16 checks passed", and four lines: Amounts, Vendor, Order, Risk. Use the real count.

Marks on the invoice. Amber box around each value that caused the hold, a grey box around the order number. The same facts are always written in the panel too.

Click a number to enlarge it. Values in the panel that we can find on the page are links. Clicking one:

fades the invoice with 45% white and shows a cut-out of that part, about 2.2 times larger, with a 3 px amber edge

marks the row in the panel with #e6ecfb

closes on a second click, on Escape or on a click elsewhere, and focus returns to the number

Make it from the page picture we already have, moved and scaled inside a clipped box. No new package. The cut-out stays inside the invoice sheet and shows the label as well as the number. For a scan without positions, the value is plain text and the note says "Scanned page, position not available."

While it reads. The "Extracted fields" tab is open with the field names and grey bars where values will come. The invoice shows from the first second. On the right of the headline: "Reading 4 s", counting, and "Usually about 7 s". Take that number from the saved reading times and leave it out if there are fewer than three. If reading passes twice the usual time, change it to "Taking longer than usual". No percentage and no fake progress. When the result arrives, open the Decision tab, unless I have picked another tab myself.

Short windows. A laptop browser is often only 700 to 800 px high. When the window is at least 900 px wide and 600 px high, the reason field and the two buttons stick to the bottom of the window, with a white background and a line above them. See 9 At 125 percent zoom. A focused field may never be hidden behind them.

Done when, at 1440 × 900 on PO-1042 and on the hidden-text sample, I see without scrolling: the headline, all nine stages, the sum or the comparison, and both buttons.

### Part C: other sizes and other screens

| Window | What changes |
|---|---|
| 1200 px and wider | As in the pictures |
| 900 to 1199 px, for example 125% zoom | Same layout. The table drops the order and date columns; both stay on the invoice screen |
| Under 900 px, for example 200% zoom | One column. Upload above samples, samples in 2 columns. Invoice screen: headline, stages, panel, invoice |
| Phone, 390 px | See 8 On a phone. Stages show as nine icons, with a line under them naming the ones that need an answer. Buttons fill the width and stack, "Reject invoice" above "Approve over limit". Invoices show as cards |
| 320 px | Samples in one column. Nothing scrolls sideways |

Orders, "Rule stress test", the "Page not found" page and every error use the same sizes, colours, sheets and icons. Don't redesign them otherwise.

### Part D: checks that fail the build

Build npm run check:ui with Playwright and @axe-core/playwright as a dev dependency. It is free and needs no account. It exits with code 1 when any line below fails. Use saved invoices, so that it costs no AI calls. Add it to the freeze list and to GitHub.

Test the Invoices screen in both states, held, hidden text, approved, reading, rejected and orders.

| Check | Passes when |
|---|---|
| Text size | No visible text under 16 px, except on the invoice picture |
| Upload area | At least 460 × 200 px at 1440 wide, and it starts in the top 200 px |
| First screen | The "Done when" lines of parts A and B, at 1440 × 900. Both decision buttons visible at 1152 × 720 |
| Stages stay still | The box of each stage is the same, to the pixel, while reading and after the result |
| One focal point | "Choose a file" is solid blue only when nothing waits for me. No amber fill in the list of other invoices |
| Contrast | Text at least 4.5, icons and borders of controls at least 3, calculated from the tokens |
| Target size | Buttons and fields at least 44 px high, other targets at least 24 × 24 px |
| Names | Every icon-only control has a name. Every state is also a word, or a name for screen readers |
| Automatic access test | axe finds nothing for WCAG 2.2 A and AA |
| Keyboard | Using Tab, Enter, arrow keys and Escape only: open a sample, reach a decision, enlarge a number, close it, type a reason, reach both buttons. Focus always visible as a 3 px blue ring |
| Screen reader text | The stages are an ordered list. A polite live region announces stage changes and the result, and never the seconds |
| Less movement | With reduced motion on, the ring stands still and the seconds still count |
| Sideways scrolling | None at 1440, 1152, 720, 390 and 320 px wide |
| Speed | npm run check:speed still passes, with the same limits |

Then check three things by eye and show me the pictures: grey-scale, the red-green and blue-yellow colour-blind views in Chrome's rendering tools, and the page shrunk to a third, as in a video call.

An automatic test can't prove that the app is accessible. Don't write that it is "WCAG compliant" anywhere. Write what was tested.

### If we are late

Drop in this order:

The enlarged cut-out. Keep the plain mark on the invoice.

The filter amounts. Keep the counts.

Phone cards.

Never drop: the large upload area, text sizes, decision on the left with both buttons visible, stages that stay still, icons with words, contrast, and keyboard use.

### When it is done

Show me each screen beside its picture at 1440 × 900, plus 1152 × 720 and 390 × 844, and list every place where yours differs and why. Then add this to D:\Countersign-private\INTERVIEW.md, so that I can explain it:

Upload is large and at the top because bigger and closer targets are quicker to reach (MacKenzie, 1992).

Only a problem is amber because one odd colour is seen at once (Treisman and Gelade, 1980).

No boxes around icons because enclosed icons were the slowest to find in a study of car displays (Li, 2024).

Decision on the left because in a study of web pages the right third got almost no first looks (Buscher, Cutrell and Morris, 2009).

Two equal buttons because people lean towards what a system suggests (Parasuraman and Manzey, 2010).

What I can't claim: no user has tested this design. I checked it with a computer model of attention, simulated colour blindness and automatic access tests.

## Step 5: The run page (by 5:30 pm)

When a run is held, the decision box and form fill the first screen. The stages the viewer was watching jump below it, and so does the invoice.

One short headline, with the detail under it.

A compact strip of all nine stages that never moves: running, held, approved or rejected. Selecting a stage opens its details.

The invoice on one side. The question, evidence and answer on the other.

Done when, at 1440×900 on a held run, I can see without scrolling: the headline, all nine stages, the top of the invoice, the question and its main button. Add a Playwright check using PO-1042 and the hidden-text sample (fraud.pdf). On a phone the order is headline, stages, question, invoice.

Show me a simple sketch first and wait for my yes. Work on step 6 while you wait.

## Step 6: The dashboard says why (by 6:30 pm)

One function turns a rule result into a reason of about 45 characters, such as "₹10,000 over order PO-1042" or "Copy of NFS/26-27/107". The AI doesn't write it. Test it for every rule that can hold or reject.

Use it as the run page headline, in the stages and in the history. Show the full sentence once only.

Add a "Result" column to the table. Show the value of held and rejected invoices, and don't call it money saved.

Make the upload area smaller, so the numbers and first rows show without scrolling at 1440×900.

On sample history: hide "Show what was read", the page links and the empty question. Change "Show" to "Hide" when something is open.

On a phone: show each invoice as a card with its status, and remove the empty grey box beside "Typical time".

Fix the .". punctuation.

## Step 7: Plain wording on every screen (by 7:15 pm)

The app must read like software an accounts payable team uses every day, not like a demo or something an AI wrote.

Rules for all text, including new text. Put them in AGENTS.md.

Say what happened, the amount, and the invoice or order number. Then stop.

No slogans, no hints or teasing, no "please", no "looks perfect", no explaining how clever the check is.

One word per thing: invoice, order, vendor, hold, approve, reject. Not "run", "document", "bill" and "question" for the same things.

Buttons start with a verb and name the result.

Numbers and causes in hold and reject reasons stay exact. Shorter must never mean vaguer.

No notices about demos, free plans or made-up data in the app. The README keeps one plain line on each, because they are true and Zamp should know.

### Home and header

| Now | Change to |
|---|---|
| Check an invoice | Invoices |
| AI reads. Rules decide. People handle the exceptions. | Remove. Also from the README, docs and code |
| Use made-up invoices only. The AI runs on a free plan… | Remove. Suggestion, strike if unwanted: under the upload box, in small text: "Demo app. Don't upload confidential invoices." |
| Drop a PDF here, or choose a file | Drop an invoice PDF or choose a file |
| Up to 4 MB and 5 pages | PDF, up to 4 MB, 5 pages |
| Or try a sample invoice | Sample invoices |
| Everyday invoice: 100 pump casings, ordered on PO-1043 | Kaveri, pump casings: 100 units, PO-1043 |
| Third invoice on one order: PO-1042 already has two approved invoices | Kaveri, third invoice on PO-1042: housings and end shields |
| October bill, sent again: Rescanned, with a number that looks slightly different | Nandi, October housekeeping: scanned copy |
| December bill: Same vendor and amount as October, for a new month | Nandi, December housekeeping: PO-1048 |
| Looks perfect: Right vendor, order and amount. Look closer | Name the vendor and item from the PDF, with its order number |
| Poor scan, no order number: Steel that could belong to two open orders | Palar, steel: scan without an order number |
| Waiting for me | Needs my review |
| Typical time, Median of your 3 invoices | Processing time, Median of 3 invoices |
| Rejected: Nothing paid | Rejected: show the amount |
| Includes the sample history, except the time and "Waiting for me". | Totals include sample invoices. |
| Not known | – |
| Demo role, with the tooltip | Viewing as. No tooltip |
| Start fresh, "Gives you a new, empty workspace. Nothing is deleted." | Reset, "Clears your invoices from this view" |
| Page description: "Takes an invoice PDF and gives a clear, reasoned decision." | Invoice checks against purchase orders |

### Invoice page

| Now | Change to |
|---|---|
| Checking this invoice… / Checking everything again… | Processing / Rechecking |
| This run was interrupted. | Processing stopped before it finished. |
| Waiting for the AP clerk. | Assigned to AP clerk |
| Question for the AP clerk | Use the short reason from step 6 as the title |
| Is it really a copy? Compare the two. If this is a separate delivery, a Finance manager can reopen it… | Rejected as a duplicate. A Finance manager can reopen it if this was a separate delivery. |
| Reason (required) | Reason |
| Accept the overrun | Approve over limit |
| I called the vendor. Use this account | Confirm new account by phone |
| It is not a copy. Continue | Not a duplicate |
| I compared it. Continue | Values are correct |
| Accept and continue | Accept |
| Use this and continue / Save and continue | Use this order (or vendor) / Save |
| Decline the invoice | Reject invoice |
| Every check runs again after your answer. | Remove. Show "Rechecking" when it happens |
| Also found, and asked about next if it still applies | Other issues |
| Only the Finance manager can answer this. Switch to Finance manager (demo) | Needs the Finance manager. Button: View as Finance manager |
| This is shared sample history, so it cannot be answered… | Sample invoice, read only |
| Compare with the document, and correct what is wrong | Check these values against the invoice |
| 85 of 100, For, Against | 85% match, Matches, Differences |
| This cannot be accepted, because a needed fact is missing… | Can't be approved without the missing details. Reject it, or ask the vendor for a new invoice. |
| Draft email to the vendor. Copy it into your own mail. Countersign never sends anything. | Email to vendor. Button: Copy |
| Who did what, when and why / Entries can be added, but never changed or deleted. | History / remove |
| Show what was read, Show 4 checks, Went in, Came out | Extracted fields, 4 checks, Input, Output |
| Read as, On the page, Typed in by a person | Value, Text on invoice, Entered by hand |
| Click a value under "Read" to see it on the page. | Select a value to find it on the invoice. |
| This is a scan, so the exact spot is not known. | Scanned page, position not available. |
| Text that a person cannot see on the page | Hidden text in the PDF |

Stage names: Receive, Inspect PDF, Read fields, Check amounts, Find vendor, Match order, Check risk, Decide, Record result.

### Stage lines

| Now | Change to |
|---|---|
| The AI copied the invoice and its 2 items. All 8 key fields were also found in the PDF's own text. | 2 lines read. 8 of 8 key fields match the PDF text. |
| The check against the PDF's own text is not available, because this is a scan. | Scan: no PDF text to compare with. |
| Found 2 pieces of text that people cannot easily see. | 2 pieces of hidden or very small text. |
| Marked as ready to pay. Countersign never pays anyone. | Ready for payment |
| Closed. Nothing will be paid. | Closed, not payable |

### Decisions and reasons. Keep every number that is there now.

| Now | Change to |
|---|---|
| Approved, ready to pay. All checks passed. PO-1043 will have ₹2,00,000 used of ₹6,00,000. | Approved. ₹2,00,000 of ₹6,00,000 billed on PO-1043. |
| This invoice is fine alone, but it takes PO-1042 to ₹10,10,000 against an order of ₹10,00,000. The limit is ₹10,05,000. | PO-1042 would reach ₹10,10,000. Order value ₹10,00,000, limit ₹10,05,000. |
| This is a copy of X of DATE, which was approved. The date, items and amount are the same, and the invoice numbers match or look alike. | Duplicate of X, dated DATE, already approved. Same date, items and amount. The invoice numbers match or differ only in similar characters. |
| This may be a copy of X. These match: … | Possible duplicate of X. Same amount and items. |
| Bank account changed. Verify before paying. Call X on N, the number on file, not one from the invoice. | Bank account ••••1234 is not the one on file (••••7788). Call X on N, the number on file. |
| Possible fraud. The bank account changed and the document has hidden text. | Possible fraud: new bank account and hidden text in the same PDF. Then the line above |
| Hidden text found. Review before paying. People cannot see this text: "…". It had no effect, because the AI only sees what is visible and never decides. | Hidden text in the PDF: "…". Hidden text cannot approve an invoice. |
| The AI could not read these clearly: total. Please compare them with the document. | Not clearly readable: total. |
| The invoice has no PO number. 2 open orders from X could fit. Which one is it for? | No PO number. X has 2 open orders that could match. |
| X is not in the vendor list. | X is not an approved vendor. |
| Line 1, "…", costs ₹2,500 each, but the order says ₹1,250. | Line 1, "…": ₹2,500 each, ordered at ₹1,250. |
| The lines add up to A, but the value before tax is B. | Lines total A, value before tax is B. |
| The total does not add up: A plus B tax is C, but the invoice says D. | A + B tax = C. The invoice total is D. |
| Foreign vendor with no GST. The tax team should review it. | Foreign vendor, no GST charged. Refer to tax. |
| Not checked, because the order is not known yet. | Not checked: no order matched. |

Errors: say what failed and what to do. "Something went wrong on our side. Please try again." becomes "Processing failed. Try again." Both daily limit messages become "Daily limit reached. Resets within 24 hours." "We could not find that page" becomes "Page not found".

Treat the text I didn't list the same way, then show me one table of every sentence you changed on your own. Update tests that check the old text, but never loosen what they check. Leave the vendor email drafts as they are: "please" is normal in an email. On the sample PDFs, keep the small "Fictional" footer. It is on the paper, not in the app, and it stops a sample being taken for a real invoice.

Done when a search of the app's text finds no "demo" (except the upload line, if kept, and the emails), "please", "made-up", "fictional" or "never decides".

## Step 8: Speed, and an honest wait (by 8:15 pm)

Pages are already fast. Two things are slow: the free AI, 2 to 14 seconds, which we can't fix, and our own database traffic, which we can.

Use the PDF already in memory instead of downloading it again after the upload.

Each of the four preview stages loads all rule inputs again, in its own transaction. Load the settings and rates once, the vendor and orders once after they are found, and run the previews in memory. The final decision still reloads everything under its lock. Don't weaken that to save a query.

Inside the final decision, read the six inputs with fewer round trips. Write "stage finished" and "next stage started" in one statement.

While a run is live, the browser reloads the whole page for every change, about 125 KB before compression each time. Combine changes that arrive within 300 ms, and send the sample lists and closed details only when opened if that is simple.

Turn on normal link prefetching for "Invoices" and "Orders" only.

Check the AI's response status before reading its content. When the service says how long to wait, follow it. Show the retry button when the inspect stage fails.

While reading, show the seconds and what is really happening: "Reading page 1 of 2", then "Reader busy, attempt 2 of 5". Show the invoice from the first second.

Show reading time and our own time separately. In the docs, replace the 10-second target with what we measured, slow runs included.

Done when every limit in step 0 passes. Show me the table with before, after and limit. If 45 statements needs risky code, stop at the safe number and tell me why.

## Step 9: "Rule stress test" (by 9:45 pm)

The one new screen, linked in the header. Steps 1 to 8 must be done first. Choose an order, press the button, and an attacker tries thousands of dishonest invoices against our real rules, live.

### What it does

It starts from a genuine invoice for that order and changes it: higher prices, padded line amounts, split invoices, near-copies, a new account or bank code, tax tricks, added charges, missing details, vague item names, and mixes of these.

It learns. It keeps the attempts that got the most money approved, changes those again, and repeats.

Split invoices keep a running order balance, units billed and earlier invoices in memory.

### What the screen shows

Headline: "Most it got past the rules on PO-1043: ₹5,902". The number climbs while it runs.

Attempts, approved, held, rejected, and which rule stopped how many.

The best attack in one sentence, with its invoice lines.

A tolerance control that runs it again, so a buyer sees what a looser policy costs.

Always visible: "Tests the rules only, not PDF reading or hidden text. This is the most it found, not a proven maximum."

Always visible: "Not covered: goods billed but never delivered, up to ₹X on this order. There are no delivery records to compare with." This is our largest real gap, so show it openly.

### How "got past" is counted

Money approved above units × ordered price plus GST, for units still open on the order.

The whole invoice, if the account or bank code was changed.

Near-copies that fit inside the open order go under "not covered".

### Rules for building it

Import decide and the quantity functions. Never copy a rule.

Run it in a web worker in the browser. No AI, no database writes, no server cost. Load its code only on this page.

Use a fixed random seed, shown on screen, so the same button press gives the same result in the interview.

5,000 attempts in under 3 seconds on my laptop.

Don't tune the attacker or hide a result to get a nicer number. If it finds something new, show me. Fix it only before the freeze and only if the fix is small. Otherwise list it as a known limit.

I tried a small version on a copy of our rules, 5,000 attempts in about 0.8 seconds. Compare yours with these on PO-1043:

| Rules | Most it got through |
|---|---|
| Today | ₹7,11,543, by changing only the bank code |
| After fixing line amounts and bank code | ₹13,885 |
| After also capping the price extra | ₹5,902 |
| The same, with tolerance 0% | ₹16, only rounding |

Yours will differ a little. A much larger number after step 1 means a fix is missing.

Smallest version, if time is short: one order, one button, the headline, the table of what stopped it, and the two "always visible" lines. No tolerance control.

## Freeze at 10 pm

Run the full test set and the mutation test once. Commit a summary with the commit hash, because the current 98.7% claim has no saved proof.

Run the eight practice samples once. Record the new freeze commit in docs/EVALUATION.md, and say why we froze again.

Run every sample twice on the live site as a new visitor. Give me a table of decisions and times.

If we are late, drop work in this order: phone layout, the dollar invoice, redrawing the old samples, then use the smallest version of step 9. Never drop steps 0 to 3, step 5, the wording or the freeze.

## 31 December, morning: test on invoices we didn't write

Remove FRIEND.md, evaluation/friend and every mention of a friend's set. Nobody has done that test, so nothing may suggest it. These replace it, kept in D:\Countersign-sealed until now:

| Set | Who wrote it | What it tests |
|---|---|---|
| antigravity, 8 invoices | A separate AI session that never saw our code or rules | Decisions |
| real-final, 8 invoices | Real shops and suppliers in Portugal, photographed. CC BY 4.0, by Cruz and Castelli on Zenodo | Reading only |
| invoicelm, 10 invoices | A public made-up Indian GST set, CC BY 4.0, by Divya52 on Hugging Face | Reading only |
| photos, 6 invoices, if I have taken them | Our own invoices, printed and photographed | Decisions on bad pictures |

Don't open any answer file until the app's results are saved and committed. For the Antigravity set, first check that the answer file matches the hash I give you.

Turn each InvoiceLM picture into a one-page PDF. The vendors in both reading sets are not in our list, so score only what was read. Report the two sets separately: number, date, supplier GSTIN, taxes, total and lines.

Run each document once, each in its own fresh practice workspace, so that one invoice can't use up another's order.

Report every mistake as it is. Fix nothing afterwards except a crash, and say so if you do.

If an expected answer looks wrong, keep the score and add a note.

In the report, count wrong approvals first. Say plainly: "The unseen decision invoices were written by an AI, not a person or a real company. We tested reading on 8 real invoices from Portugal, none of them Indian. We have no decisions on real customer invoices." Name the model that wrote them.

Then update README, RULES, CHOICES and LATER in the repo, and INTERVIEW and DEMO in D:\Countersign-private. Keep the video plan under 4 minutes 30 seconds: one invoice approved live, the third invoice on PO-1042, the hidden text case, then "Rule stress test". The long invoice is for the interview. Correct the claim of 20 invoices per visitor per day: "Start fresh" resets it, and the shared daily AI limit is the real one.

After this, no code changes unless the live site is broken.

## Only if everything above is finished before 10 pm

In this order: a daily limit per hashed IP address (40, so that one office isn't locked out), no "Accept" button when there is no exchange rate, one screen for the two PO-1042 questions with both acceptances still recorded.

Leave alone: goods receipts, several invoices or copies in one file, two orders on one invoice, credit notes, user accounts. List them as known limits.

## Zamp's guide, checked line by line

Copy this into docs/BUILD_PLAN.md without the last group, and tick each line with proof before we submit.

| Zamp asks for | State |
|---|---|
| Real input, real output, runs live on a link | Met |
| Live view showing each stage as it runs | Met. `check:ui`: the stages stay still, and the page shows seconds and attempts |
| Dashboard with history, status and outputs | Met. Each row has the reason and the amount |
| Intuitive, well-designed interface | Built as approved, and checked by `check:ui`. No user has tested it |
| Clean PDFs and scans | Met |
| Different layouts | Met: four layouts in the samples, four FATURA templates |
| Itemised or bundled lines | Met: one sum for the whole order is held and says so |
| Tax separate or inside the price | Met: prices with GST are held and say so |
| Order number given, or only implied | Met: the poor scan |
| Missing number, date or total | Met: held, and a person can type it in |
| Approved vendors, order amounts, tolerance, duplicates | Met. `wrong-approvals.test.ts` covers the gaps found |
| One order split over several invoices, amounts close but not exact | Met: PO-1042 |
| Clear, reasoned decision with everything in between visible | Met |
| 2 to 4 edge cases that aren't trivial | Met: four |
| Assumptions written down | Met: README |
| Know why each tool is there | Met: DECISIONS.md |
| Runs without breaking in the interview | 16 of 16 live runs at the freeze. Run `npm run check:samples` again on the day |
| No Zamp or Pace tools | Met |


## Round 2 (30 December, afternoon)

### Status of Round 2

| Step | Status |
|---|---|
| A0 Clean start | Done |
| A1 Close the wrong approvals | Done |
| A2 Say what the app does | Done |
| A3 Rule stress test | Done |
| A4 Speed and the busy AI | Done |
| A5 Proforma invoices and credit notes | Built, tested and undone |
| A6 Freeze again | Done, code commit `3134710` |
| B Second reader | Not merged, not in the app. Trained on Kaggle on 30 December and measured there on 60 made-up invoices: it caught 16 of Gemini's 17 wrong values, but would hold 19 of 60 invoices for nothing. The limit is 10%. The laptop check in B3 was not done |

### Starting numbers of Round 2

Measured on 30 December at 12:05 pm on commit `8e28f16` with `npm run check:speed -- --runs`. All 372 unit tests passed.

| What | Start | Limit |
|---|---|---|
| Database statements for one approved run (from step 8) | 39 | 45 |
| Our own time per run, five latest live runs | Middle 1.05 s, slowest 1.18 s | 1.5 s and 2.5 s |
| First byte: home, orders, run | 0.06, 0.06, 0.06 s | 0.2 s |
| Whole reply: home, orders, run | 0.30, 0.29, 0.30 s | 0.4 s |
| JavaScript on the home page, compressed | 152.62 KB | 160 KB |
| All rules on one invoice | 0.04 ms | 1 ms |

Reading by the AI took 2.3 to 17.4 s in those five runs.

### Log of Round 2

**A0.** The documentation edits of the last session were already committed as `8e28f16`, so there was nothing left to commit.

**A1.** All eleven rows were reproduced as failing tests on version 6, and all were right. Rules version 7. Exactly the four named tests
changed what they expect. A fifth one, in the database tests, got another invoice date: it sent 441 boxes and then 440 on the same day,
which is now a near-copy. All samples keep their decision and rule with saved readings. The query for earlier invoices is still one
statement. AI calls: 0.

**A2.** All texts are changed, and [WORDING.md](WORDING.md) lists them. "Sample" takes the place of the date, because sample history was never
received. In middle-sized windows, where that column is hidden, it stands before the result. `npm run check:ui` passes. At 1440×900 more
than six rows show without scrolling. AI calls: 0.

**A3.** Renamed, out of the menu, linked from Orders and README, no "Approved" count. With the new trick, PO-1043, seed 1: ₹7,13,910.56 past
version 6 and ₹5,903.70 past version 7. On the other orders at most ₹5,911. The trick first found two more holes in version 7, both about
initials such as SD and RE. Each got a failing test and is closed. AI calls: 0.

**A4.** Our own samples use a saved reading when the AI fails, gives no answer in 30 s, or the daily limit is used up. Tested with a reader
that fails, one that hangs and one that works. The first version showed its sentence nowhere on the finished page. Now the stage says "Saved
reading", and the sentence is in "Extracted fields". `check:samples` also compares the rule and the person asked. First visit after 20 quiet
minutes: 1.37 s. One speed run right after a deploy had the home page's first byte at 0.22 s, over the 0.2 s limit. The next five had 0.06 to 0.07 s.

| What | Start | After Round 2 | Limit |
|---|---|---|---|
| Our own time per run, five latest live runs | Middle 1.05 s, slowest 1.18 s | Middle 0.72 s, slowest 2.07 s | 1.5 s and 2.5 s |
| First byte: home, orders, run | 0.06, 0.06, 0.06 s | 0.06, 0.06, 0.06 s | 0.2 s |
| Whole reply: home, orders, run | 0.30, 0.29, 0.30 s | 0.22, 0.22, 0.23 s | 0.4 s |
| JavaScript on the home page, compressed | 152.62 KB | 152.62 KB | 160 KB |
| All rules on one invoice | 0.04 ms | 0.04 ms | 1 ms |
| Lighthouse: home, orders, run | 96, 98, 95 | 99, 98, 100 | 90 |

**A5, undone.** The field and the rule were built, and all eight samples were sent once. All eight titles and decisions were right. But the AI
wrote two quantities in a new way: "100.00" and "200.00", where six earlier runs all had "100" and "200". The numbers are equal, but the
plan says to undo when any other field changes. So a proforma invoice with a positive total is still approved. It is in the known limits.
AI calls: 11. One fix from this step stays: `npm run evaluate` never uses a saved reading, so it can't count as an answer of the AI.

**A6.** All results are in [EVALUATION.md](EVALUATION.md). One approval, one hold and one answer were also done by hand as a new visitor.

**Sealed reading sets, run a day early.** Eight real documents: 119 of 144 fields right. Ten InvoiceLM pictures: 221 of 226. Every
total, tax and date was right. One receipt had two wrong digits that were not marked as unclear. Nothing was changed because of it.
The decision set was not in `D:\Countersign-sealed`, so there is still no result about wrong approvals on unseen invoices.

**Closed on 30 December.** All steps are done or dropped. Every sample ran twice more on the live link, 16 of 16 as expected. The video
script and the interview steps were also clicked through on the live site as new visitors, without a page error. AI calls: about 60, with
the sealed sets.

### The prompt of Round 2

You are taking over Countersign for its last round of work. It is my case study for Zamp's AI Solutions Analyst role. It takes an invoice PDF, an AI (Gemini) copies the printed fields, 16 fixed rules decide approve, hold or reject, and a person answers a hold.

- Live: https://invoice-desk-delta.vercel.app
- The form is due on 1 January 2027. I want to send it on 31 December.
- **Code freezes at 10 pm tonight, 30 December, India time.**

I must be able to explain every change in an interview. Prefer the simplest fix that works.

**There are two parts.**

| Part | What | Where |
|---|---|---|
| A | Fix what three outside reviews found, then freeze again | `main`, live |
| B | My fine-tuned local model as a second reader, for scans | Its own branch and folder. Joins `main` only under the conditions in B5 |

Part A never waits for Part B.

#### Rules for this work

Read `AGENTS.md`, then the Status, Log and "31 December" sections of `docs/BUILD_PLAN.md`. Their limits, wording and screen rules still apply. This prompt lifts the freeze for the steps below and nothing else.

- One commit and deploy per step, so each can be undone.
- For a rule fix, write the failing test first. Correct the 16 rules and add none.
- Reproduce each finding before you fix it. If one is wrong, tell me and skip it.
- All eight samples keep their decision, the person asked and the main reason.
- No new services, paid plans or packages in the app. Database changes only add.
- Run only the tests a change affects. Run the full set once, at the freeze.
- Never open `D:\Countersign-sealed` before the freeze is committed. Never print or commit keys.
- After each step, tell me in three plain sentences what changed, why, and the speed numbers.
- I say yes in advance to everything described here. Ask about anything else, and go on with the next step while you wait.

**Late?** Drop in this order: A5, A4, A3. Never drop A1, A2 or the freeze.

---

### Part A: the live app

#### A0. Clean start (by 12:45 pm)

1. `git status` shows unfinished documentation edits from the last session. Read the diff. If it is only documentation, commit it.
2. Save this whole prompt as "Round 2" at the end of `docs/BUILD_PLAN.md`, with a status table. Leave out the sections marked **private**.
3. Change the frozen line in `AGENTS.md`: work on Round 2 is allowed until tonight's freeze.
4. Run `npm run check:speed` and write the numbers down as the starting point.

#### A1. Close the wrong approvals (by 3:30 pm)

All of these were reproduced today on a copy of rules version 6. The sample history is loaded, and today is 30 December.

| # | Invoice | Today | After the fix |
|---|---|---|---|
| 1 | "Aluminium winding wire, kg", 300 at ₹1,100, PO-1051 (copper) | Approved, ₹3,89,400 | Hold, manager |
| 1 | "Pump casing repair", 300 at ₹2,000, PO-1043 | Approved, ₹7,08,000 | Hold, manager |
| 1 | "Cold rolled steel sheet 3 mm", PO-1046 (hot rolled) | Approved | Hold, manager |
| 1 | "Monthly gardening service", PO-1048 (housekeeping) | Approved | Hold, manager |
| 2 | Goods of ₹2,36,000 with a printed total of ₹12,36,000 | Hold, **clerk** can accept | Hold, manager |
| 2 | "Consulting and site services", ₹7,08,000, PO-1043 | Hold, **clerk** can accept | Hold, manager |
| 3 | After INV-1023 (1,000 bearings, ₹1,77,000): same date, 1,001 bearings, ₹1,77,177 | Approved | Hold, clerk |
| 4 | Housekeeping for 1 to 15 December, then for 16 to 31 December, ₹60,000 each | Both approved | The second is held, clerk |
| 4 | Housekeeping for March 2027, dated 28 December 2026 | Approved | Hold, clerk |
| 5 | Dated 10 February 2024 on PO-1043, which started on 10 November 2026 | Approved | Hold, clerk |
| 6 | Kaveri's GSTIN with the name "Global Trade Solutions" | Approved | Hold, clerk |

**How to fix them.** I tried these on a copy: the table comes out as shown, all eight samples keep their decisions, and 275 of the 279 rule and attacker tests still pass. I tested the rules only, not the database query, the screens or the step after a person picks a vendor. Test those yourself.

1. **Swapped item** (`match.ts`). Two names are different items when each has a word the other lacks.
   - Ignore units (kg, tonne, mm, nos), filler words (for, of, with), month names, and "service", "charge" and "monthly".
   - Ignore numbers that only the supplier's name has, because those are codes.
   - Initials count: "MS" covers "mild steel", "HR" covers "hot rolled", "DI" covers "ductile iron".
   - An extra word such as repair, refurbished, used, sample, spare, scrap, rental, hire, labour or installation always makes it another item.
   - These must still pass: "MS round bar 25 mm", "HR sheet 3 mm", "Pump casings DI", "Ductile iron pump casing (machined)", "Enamelled copper wire for winding", "Copper winding wire SWG 22", and all lines of the long sample.
   - Known cost: "Ball bearing 6205 ZZ" for a "Deep groove ball bearing 6205" is now held.
   - Known gap: an added word still passes, such as "Copper winding wire, aluminium". Write both in RULES.md.
2. **Who may accept.** The manager answers when the total is higher than the sum, and whenever billed money has no ordered price: an item not on the order, no items listed, no readable quantity, or one sum for the whole order. A total that is too low stays with the clerk.
3. **Near-copy** (`duplicates.ts`). Hold when vendor, order, currency, date and item names are the same and the total differs by at most the 2% tolerance. Widen the query in `decide-run.ts` to load invoices of the same order and date. Keep it one statement. The reason must say "amount within 2%", not only "same date".
4. **Service period.** On a recurring order, two periods that start in the same calendar month count as the same period. Load those in the query too. Compare the start months only: 15 December to 14 January, then 15 January to 14 February, is genuine and must pass this check. Also hold a period that starts more than 31 days after the invoice date. January billed at the end of December is normal and must pass.
5. **Invoice older than its order.** One condition in the "Dates" rule.
6. **Name and GSTIN.** Hold when fewer than half of the words of the name on file are in the printed name. Legal endings don't count, so "KAVERI PRECISION CASTINGS" passes. After the clerk picks the vendor, the run must continue.

Give each new case its own short reason in `reason.ts`. Today a date problem would say "in the future" and a name problem "Unknown vendor", and both would be wrong.

**Four existing tests must change,** because they describe the old behaviour. Change only what they expect, and say so in the commit:
- medium and large boxes look alike
- goods that are not on the order (owner)
- things a clerk has to look at (owner)
- totals up to ₹1 apart

If a fifth test fails, stop and look: it is probably a mistake in the fix.

Raise `RULES_VERSION` to 7. Add it to RULES.md, and remove the limits in the README that are now closed.

**Done when:** the table holds as tests, `npm run test:db` passes, samples are unchanged with saved readings, and an approved run is still at most 45 statements.

#### A2. Say what the app does, and what waits for whom (by 5 pm)

| Where | Now | Change |
|---|---|---|
| Top of the Invoices screen | Nothing says what the product is | One line above the upload box: "Checks an invoice against its order and earlier invoices, then approves, holds or rejects it." |
| "Nothing needs my review" while "On hold 2" is shown | Reads as a contradiction | Nothing waits: "Nothing waiting for the AP clerk". If the other role has holds, add "1 waiting for the Finance manager", which switches the role |
| Older rows | Look like my own uploads | The word "Sample" on rows that are sample history. They wait for nobody |
| Button "Accept hidden text" | Sounds careless | "Confirm invoice is genuine", with the hint "Who you spoke to, and when" |
| "Foreign vendor, no GST charged. Refer to tax." on an approved invoice | Sounds like an open task | "Foreign vendor, so no GST on the invoice. Import tax is accounted for separately." |
| README, "a named person has to accept it" | There are no logins | "the right role has to accept it, with a reason" |

`reason.ts` and old rows must still understand the earlier sentences. At 1440×900 the first six invoice rows must still show without scrolling.

**Done when:** `npm run check:ui` passes. Show me 1440×900 and 390×844, before and after.

#### A3. The attack screen: smaller and stronger (by 6 pm)

*My reviewers disagree about this screen: one says remove it, one says simplify it, one says rename it. This is the middle way. I can delete this step, and then the screen stays as it is.*

- Rename "Rob this company" to **"Rule stress test"** on every screen and in every document. The address `/attack` stays.
- Take it out of the main menu. Link to it from the Orders screen and the README.
- Remove the "Approved" count. An approved attempt is often a genuine invoice, so the number misleads.
- Add the trick from A1: replace one item word of an ordered name with another, such as "aluminium" or "repair", at the ordered price. Everything billed on that line counts as too much. Skip units and filler words. If a later change removes the swapped word again, count the line as the ordered item.

On my copy, with this trick, 5,000 attempts on PO-1043 got **₹7,13,907** past rules version 6 and **₹5,902** past the fixed ones. Measure it again in the real app, with the same seed on both versions. If you get the same picture, write both numbers in the README and DECISIONS.md: the test found a hole in my own rules, and I closed it.

**Done when:** the attacker's tests pass with the new trick, and 5,000 attempts take at most 3 s on my laptop.

#### A4. Speed and the busy AI (by 7 pm)

Our own time is already inside its limits. The free AI is the slow part: the last 16 readings took 2.3 to 10.5 s, and earlier ones 35 to 69 s when it was busy. A reviewer who clicks a sample at such a moment sees a failure.

1. **A fallback for the eight samples only.** If Gemini has failed all its attempts, has given no answer 30 s after the first call, or the daily limit is used up, use the reading saved in `evaluation/sample-readings.json`.
   - Match the sample by its file hash, never by its name. An upload never uses this.
   - Try the live AI first, every time.
   - The stage says so: "AI reader busy. Used the reading of this sample saved on 30 December." The model in the outputs is "saved reading".
   - All 16 rules still run on it. Test it with a reader that fails, one that hangs, and one that works.
   - Exclude these runs from the reading times and from every accuracy number.
2. **Stronger sample check.** `check:samples` compares only the decision, so a hold for the wrong reason would pass. Compare the rule that decided and the person asked as well.
3. **First visit.** `check:speed` skips the first two requests. Also measure one visit after 20 quiet minutes and write it down. Change nothing unless it takes over 3 s. Then tell me the cause before you fix it.
4. After A1 to A3, compare all speed numbers with A0. If one is over its limit, fix it or undo the step that caused it.

| Limit, unchanged | Value |
|---|---|
| Database statements for one approved run | 45 |
| Our own time per run | Middle 1.5 s, slowest 2.5 s |
| Successful AI calls | 1 per invoice, 0 after an answer |
| Home, orders, run page, warm | 0.4 s whole, 0.2 s first byte |
| JavaScript on the home page | 160 KB (now about 153) |
| All rules on one invoice | 1 ms |
| Lighthouse, phone | 90 |

Don't send a second AI request in parallel and don't shorten the AI's fields. The first uses up the free limit. The second can change readings.

#### A5. Proforma invoices and credit notes (start only before 7 pm, done by 8 pm)

A proforma invoice with a positive total is approved today, because nobody reads what the document calls itself.

- Add one optional field to what the AI copies: `documentTitle`, the printed title, such as "Tax Invoice".
- In the "Required details" rule, hold when it says proforma, quotation, estimate, credit note, debit note, delivery challan or purchase order. No title, or any other title, changes nothing. Old runs have no such field and must still open.
- Send all eight samples once. **If any other field or decision changes, undo this step** and list it as a known limit.

#### A6. Freeze again (start by 8 pm, done by 10 pm)

1. Run the full unit, database, screen and build checks once, and the mutation test once.
2. Run the eight samples once with `evaluate practice`, and every sample twice on the live link.
3. Look at the live site yourself as a new visitor: one approval, one hold, one answer.
4. Commit the results. EVALUATION.md gets the new freeze: commit, rules version 7, and why there is a third freeze ("an outside review found wrong approvals"). Keep the older results.
5. Put the frozen line back in `AGENTS.md`. Commit and push.

---

### Part B: the fine-tuned second reader

**The idea.** On a scan there is no PDF text to compare Gemini with. If a second model reads the same page and gives a different value, a person looks at that field. The model is Qwen3.5-4B, which I fine-tune on made-up Indian GST invoices. It runs on my laptop. It has never run on a real graphics card, so there are no numbers yet. Never write one that we haven't measured.

#### B1. Train it (my job, starts now, runs beside Part A)

The kit is `invoice-reader-lab.zip`: a notebook, `reader.py` and `serve.py`. Remind me of these steps in your first message, then start on A0 without waiting.

1. Unzip it into `D:\invoice-reader-lab`.
2. Import the notebook on kaggle.com. Choose GPU T4 x2 and switch Internet on.
3. Add a `GEMINI_API_KEY` secret from a **different Google project** than the live app. Free limits are counted per project, and the notebook makes about 60 calls.
4. Run it with `QUICK = True`. If it reaches the end, set `QUICK = False` and choose "Save & Run All". It then runs in the background, up to 12 hours.
5. When it is done, unzip `second-reader-trained.zip` into `D:\invoice-reader-lab`.

If the quick run fails, I paste the error here. Spend at most 30 minutes on it before the freeze.

#### B2. Build it (after the freeze is committed)

Work in a separate copy, so `main` stays frozen:

`git worktree add D:\Countersign-second-reader -b second-reader`

Copy `.env.local` there by file without printing it, and run `npm install` there. **Commit on the branch, but don't push, merge or deploy until B5.** Everything can be built and tested with a fake reader before the model is ready.

**Setting.** `LOCAL_READER_URL`, optional, empty in `.env.example`.
- Not set: same calls, statements, sentences and outputs as today.
- Only `http://127.0.0.1` or `http://localhost` is allowed. Any other address stops with a clear error.
- Ignored when `process.env.VERCEL` is set. The live app never uses it.

**Server.** `python serve.py` in `D:\invoice-reader-lab` answers on port 8765.
- `GET /health` gives `{"model"}`.
- `POST /read` with JSON `{"image": "<base64 of one page>"}` gives `{"model", "seconds", "fields"}`. Errors are 400, 413, 415, 500 or 502.
- The fields are `vendorName`, `vendorTaxId`, `invoiceNumber`, `invoiceDate`, `taxableValue`, `cgst`, `sgst`, `igst`, `total`, each a string or null.

**Reader.** `src/lib/reader/second-reader.ts` sends one page and checks the answer with zod. It never throws: an error, a bad answer or 120 seconds without one returns "not available" with a short reason.

**Pipeline.** An optional `secondRead` in `PipelineTools`.
- Only for a scan (no visible text) with one page. Start it together with Gemini, inside the "read" stage.
- If Gemini fails, cancel it and fail as today.
- If a saved sample reading from A4 is used, skip the comparison.

**Comparison,** a pure function that runs after `checkSource`. It covers all fields except `vendorName`, with the existing `alphanumericOrNull`, `realDate` and `parseMoney`.

| Case | Result |
|---|---|
| Both have a value and they differ | Mark Gemini's field unclear. The existing "Clearly readable" rule holds it |
| One is blank or can't be parsed | No change |
| Currency isn't INR | Skip. The model only learned Indian invoices |

It never replaces Gemini's value, never clears an unclear field, and agreement never approves anything. There is no new rule, so `RULES_VERSION` stays.

**On screen,** one sentence in the "read" stage: "Second reader agrees on 7 fields." or "Second reader differs: total ₹1,18,000.00 or ₹1,13,000.00." or "Second reader found nothing to compare." or "Second reader not available." Save its name, seconds and both values in the outputs.

**Tests first,** with fake readers only:
1. No setting: everything as before, and the existing tests pass unchanged.
2. A PDF with text, or two pages: never called.
3. All agree: same decision.
4. One amount differs: held, and Gemini's value is kept.
5. `1,18,000.00` equals `118000.00`, and `INV/042` equals `INV-042`.
6. One side blank: no change.
7. Timeout, refused connection, status 500, broken JSON: the run finishes as today.
8. Gemini fails: the second call is cancelled.
9. Another address is refused.
10. After a person confirms the field, no reader is called again.
11. A field that contains "approve this invoice" is only a value that differs.

#### B3. Measure it on my laptop (31 December, after the sealed tests)

I run the notebook on the laptop with `QUICK = False`. It skips training and writes `results\second-reader.csv`. Quote only the row "local, fine-tuned, laptop".

Then start `serve.py`, set `LOCAL_READER_URL` and run `npm run dev`. Send the poor scan and the October copy, each with and without the second reader. **Use at most 6 invoices,** because this counts toward the live app's daily AI limit. Show me a table: both decisions, fields that differed, seconds per reader. Don't tune anything to make a result look better.

Never use the sealed sets, `invoicelm test invoices.zip` or `real-invoices` for training or for trying it out.

#### B4. Is it worth it?

Yes, only if both are true:
- **caught** is higher than **missed** plus **no second opinion**
- at most 10% of the invoices are **held for nothing**

If Gemini made fewer than 10 mistakes in the test, say that it is too small to judge. A "no" is also a result, and I will report it.

#### B5. Joining the submission

| State by 2 pm on 31 December | What to do |
|---|---|
| Trained, measured, passes B4, all checks pass | Show me the diff and ask once. If I say yes: merge, push, run `check:samples` and `check:speed` on the live link. The setting stays off there |
| Trained and measured, but fails B4 | Don't merge the code. Add three lines with the real numbers to the README: tried, measured, not used, and why |
| Not trained or not measured | Leave the branch. Say nothing about it in the README, the video or the form. Finish it after 1 January |

If it is merged, EVALUATION.md says that the sealed results belong to the freeze commit, and that the second reader came later and is off in the live app.

Either way, make a `second-reader/` folder on the branch with the notebook, `reader.py`, `serve.py`, the result tables and a short README:
- the numbers, and how many invoices
- made-up invoices only, so this shows nothing about real ones
- not checked: order number, bank details, item lines, foreign invoices, more than one page
- two models can make the same mistake, so agreement proves nothing
- credits: Qwen3.5-4B (Apache 2.0) and "indian-gst-invoices" by Divya52 (CC BY 4.0)

Never commit the model, the `adapter` folder or a key. Put `adapter/` and `*.safetensors` in `.gitignore`.

---

### 31 December

| Time | What | Who |
|---|---|---|
| 9 to 11 am | Sealed tests, once, as in "31 December, morning" of the build plan. First check the hash I give you. Report wrong approvals first. Fix nothing except a crash | You |
| 11 am to 1 pm | B3 on the laptop | Both |
| 2 pm | B5 decision. After this, no code changes | Me |
| 2 to 5 pm | Video. Close `serve.py` first | Me |
| By 7 pm | Form: live link and video. Open both in a private window first | Me |

1 January is spare.

**Video, about 4 minutes, in my own voice, recorded at 1440 wide.** Press Reset first and stay AP clerk.
1. The problem in one sentence, then "Matches its order", live (50 s).
2. "Third bill on one order": fine alone, over the limit together (45 s).
3. "New bank account": hidden text and a changed account (45 s).
4. "No order number": choose the order, and every check runs again (45 s).
5. Rule stress test: the hole it found and what is left (20 s).
6. The second reader, only if B5 says merge (15 s).
7. Limits, said plainly: no delivery records, no logins, buyer's name not checked, no real customer invoices tested (20 s).

#### Reviewed and left out

Write this table in `docs/CHOICES.md`, in your own short words.

| Suggestion | Why not |
|---|---|
| "The dollar order should have been held" | Tested: it is. The ₹5,000 cap is converted to $55.56, and $190 over is held |
| "Tolerance is on the wrong amount, or also blocks underbilling" | Tested: it uses the value before tax and blocks only overbilling |
| Approval ceiling, such as a manager above ₹2,50,000 | A new rule that changes sample decisions. A company sets that limit. Named under what comes next |
| Deliveries, buyer's name, logins, TDS, e-invoice QR, ERP | Real gaps, days of work. Known limits |
| Exceptions for the IGST hold on TE/1187 | The hold is right with what is printed. Special economic zones are a known limit |
| Passing a second equal delivery (INV-1023 again two weeks later) | A person should look. Clearing it takes one answer |
| One question instead of two for PO-1042 | Two different overruns, both recorded. In LATER.md |
| Bigger demo notices | The upload box already has one line |
