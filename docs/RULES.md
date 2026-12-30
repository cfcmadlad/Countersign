# The rules

**Version 7, 30 December 2026.** Earlier versions and what changed are at the end. A rule changes only if it gives a wrong decision. Other ideas
go into [LATER.md](LATER.md).

The code is [src/lib/rules/rules.ts](../src/lib/rules/rules.ts), in this order.

Every rule runs on every invoice. **Reject** beats **hold**, and hold beats approve. A check that could not run
holds the invoice. If several rules hold, the most serious question is asked first, then the order below.

"Our policy" means we chose it. The other sources are compared further down.

| Rule | Condition | Outcome | Who answers | Can a person accept it? | Comes from |
|---|---|---|---|---|---|
| Hidden text | Invisible text in the file | Hold | Manager | Yes | Our policy |
| | Only very small or off-page text, or only the copy marks of a GST invoice: "Original for recipient", "Duplicate for transporter", "Triplicate for supplier" | Note | | | Our policy; Rule 48 for the marks |
| Bank details | Account or bank code is not the one on file, also when only the code is printed. With any hidden text other than a copy mark, it says "Possible fraud" | Hold | Manager | Yes | Our policy |
| | No bank account on the invoice | Note | | | Our policy |
| Known vendor | Not in the vendor list, or the name matches but the tax ID does not. Or the tax ID matches, and fewer than half of the words of the name on file are in the printed name. Legal endings such as Pvt Ltd don't count | Hold | Clerk | No, choose a vendor | Our policy |
| Required details | Number, date, currency, value before tax or total is missing, or an amount is not above zero | Hold | Clerk | No, it must be supplied | Rule 46 (b), (c), (k); brief |
| Duplicate check | Number, date, items and total match an **approved** invoice, and the service periods do not differ | Reject | Manager can clear it | Only against that one invoice, with a reason | Rule 46 (b): numbers are unique within a year |
| | The same full match with a **held** invoice | Hold | Clerk | Yes | Our policy: the held one may be the fake |
| | Same number but something differs. Or same total, up to 1.00 apart, with the same date or items. Or the same period on a recurring order: periods that overlap or start in the same month | Hold | Clerk | Yes | Our policy |
| | Same order, currency, date and item names, and the total is at most 2% apart | Hold | Clerk | Yes | Our policy |
| | Recurring order and a new service period | Pass | | | Our policy |
| Purchase order found | No PO number, an unknown one, or one of another vendor | Hold | Clerk | No, choose an order | Oracle: Invalid PO, Matching Required |
| Clearly readable | A field is marked unclear by the AI, its copied text or line number is not in the PDF, or its value does not follow from that text | Hold | Clerk | Yes | Our policy |
| Dates | Invoice date in the future or before the order started, a period that starts more than 31 days after the invoice date, a period that ends before it starts or lies outside the order's dates, or a recurring order without a period | Hold | Clerk | Yes | Our policy |
| Line amounts | Quantity × price is not the line amount, the lines do not add up, or they already include GST. Allowance 1.00 | Hold | Clerk | Yes | Oracle: Dist Variance (similar idea) |
| Total | The total is lower than value before tax plus tax. Allowance 1.00 | Hold | Clerk | Yes | Our policy |
| | The total is higher. It is what gets paid, and no other rule limits it | Hold | Manager | Yes | Our policy |
| GST number | Missing, wrong format or wrong check digit, for Indian vendors | Hold | Clerk | Yes | Rule 46 (a) |
| GST charged | Wrong type for the state, unequal halves, none from an Indian vendor, or GST from a foreign one | Hold | Clerk | Yes | Rule 46 (l), (m), (n) |
| | GST is not the ordered rate × the value before tax. An order line can have its own rate. Allowance 1.00 | Hold | Manager | Yes | Oracle: Tax Variance, Tax Amount Range |
| | Any other tax | Hold | Manager | Yes | Our policy |
| | Foreign vendor with no GST | Note: import tax is accounted for separately | | | Brief |
| Order is open | The order is closed | Hold | Manager | Yes | Oracle: Final Matching (similar idea) |
| Order balance | Approved so far plus this invoice is above the order plus 2%, at most ₹5,000 | Hold | Manager | Yes | Oracle: AMT ORD, MAX AMT ORD |
| | Everything billed on the order is more above its ordered prices than that same 2%, at most ₹5,000 | Hold | Manager | Yes | Our policy |
| Items match the order | Money without an ordered price: an item that is not on the order, no items, no readable quantity, or one sum for the whole order | Hold | Manager | Yes | Oracle: Matching Required (similar idea) |
| | A line has no readable amount, or is a credit | Hold | Clerk | Yes | Oracle: Matching Required (similar idea) |
| | Unit price or line amount is more than 2% above the ordered price. Without a unit price, only the amount is compared | Hold | Manager | Yes | Oracle: Price |
| | Quantity on this invoice plus quantity already on approved invoices is above the ordered quantity | Hold | Manager | Yes | Oracle: Qty Ord |
| Currency | Invoice and order currencies differ | Hold | Manager | Yes, if there is a rate | Oracle: No Rate, for a missing rate |

If one rule finds problems for both roles, the manager answers. All problems are listed in one question, so
accepting one can never hide another.

## Compared with Oracle's invoice holds

Source: Oracle Fusion Cloud Financials 26C,
[Types of Holds](https://docs.oracle.com/en/cloud/saas/financials/26c/fappp/types-of-holds.html), read on
29 December 2026. The 25C address no longer opens.

| Oracle hold | Us | Note |
|---|---|---|
| Price | Covered | Oracle compares an average price. We compare every line |
| Qty Ord | Covered | Per order line, added up across approved invoices |
| Max Qty Ord | Left out | We allow no extra quantity at all |
| AMT ORD, MAX AMT ORD | Covered | Order balance, added up across invoices |
| Invalid PO, Matching Required | Covered | Purchase order found, items match the order |
| Tax Variance, Tax Amount Range | Covered | GST charged |
| Tax Difference | Partly | We compare the rate, not a tax code |
| No Rate | Covered | Without a rate the invoice can never be approved |
| Dist Variance | Partly | We have no accounting entries. We check that the lines add up |
| Final Matching, Can't Try Final Close | Partly | We hold invoices on a closed order |
| Max Rate Amount, Max Ship Amount, Max Total Amount | Left out | We hold every currency difference instead of allowing a variance |
| Qty Rec, Max Qty Rec, AMT REC, MAX AMT REC, Quality, Rec Exception, Can't Close PO | Left out | They need delivery records. We match two ways, invoice to order |
| MILESTONE, Pay When Paid, PO Deliverable | Left out | For projects and subcontractors |
| Amount, Supplier, All Payments, and the supplier site options | Left out | Limits per vendor. A useful next step |
| Withholding Tax, Natural Account Tax | Left out | Belongs to the tax team |
| Prepaid Amount | Left out | No prepayments |
| Funds Check, Insufficient Funds | Left out | Budgets are outside this process |
| Dist Acct Invalid, ERV Acct Invalid | Left out | We do not post to the accounts |
| Installment holds | Left out | We never pay |

Oracle's list has no hold for hidden text, a changed bank account or a duplicate. That does not mean Oracle
lacks those checks, only that they are not on this page.

## Compared with CGST Rule 46

Source: [Rule 46, tax invoice](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter6/rule46_v1.00.html),
read on 29 December 2026. This is a list of what we check, not tax advice.

| Item | Us | Note |
|---|---|---|
| (a) Supplier's name, address and GSTIN | Partly | GSTIN format and check digit, and the vendor on file. Not the address, and not whether the GSTIN is active |
| (b) Invoice number, at most 16 characters, unique in a year | Partly | Must be present, and is compared with earlier ones. Length and characters are not checked |
| (c) Date of issue | Covered | Present, a real date and not in the future |
| (d) Recipient's name, address and GSTIN | Left out | Known limit: we do not check that the invoice is addressed to us |
| (e), (f) Unregistered recipients | Not relevant | The buyer is registered |
| (g) HSN code | Left out | |
| (h) Description | Covered | Compared with the order |
| (i) Quantity and unit | Partly | Quantity is compared. The unit is not |
| (j) Total value of supply | Covered | Checked by adding up |
| (k) Taxable value | Covered | |
| (l) Rate of tax | Partly | Worked out from the amounts, with one rate per order line. The printed rate is not read |
| (m) Amount of tax | Covered | |
| (n) Place of supply | Partly | We assume it is our state. The printed place is not read |
| (o) Delivery address | Left out | |
| (p) Reverse charge | Left out | Such an invoice shows no GST, so it is held for a person |
| (q) Signature | Left out | |
| (r) QR code, (s) declaration | Left out | A useful next step: the QR code can prove an e-invoice is genuine |

## Versions

| Version | Date | What changed |
|---|---|---|
| 1 to 3 | 29 December 2026 | First rules, then nine wrong decisions corrected, then a running count of units per order line |
| 4 | 30 December 2026 | Eight kinds of invoice that were approved are now held: ₹1 added to each of many cheap lines, a new bank code without an account number, a regular bill with ₹0.50 more or no period or a period outside the order, one shared word taken for the same item, 2% extra on fewer units past the ₹5,000 cap, and invisible text below 3 points. The tests are in [wrong-approvals.test.ts](../src/lib/rules/wrong-approvals.test.ts) |
| 5 | 30 December 2026 | Genuine invoices that were held now pass: two GST rates, the supplier's own codes in item names, no unit price, "Tax: 0.00" without a subtotal, and pale copy marks. With a valid GSTIN, 05/12/2026 is read as 5 December. Lump sums and prices with GST are still held, and now say so. The tests are in [genuine-invoices.test.ts](../src/lib/rules/genuine-invoices.test.ts) |
| 6 | 30 December 2026 | Shorter sentences only. No condition and no number changed. The new texts are in [WORDING.md](WORDING.md) |
| 7 | 30 December 2026 | Found by outside reviews. Now held: another item at the ordered price (aluminium for copper wire), a near-copy with an amount within 2%, a month billed in two parts, a period far ahead, an invoice older than its order, and a name that does not belong to the GSTIN. Money without an ordered price, and a total that is too high, now go to the manager. The tests are in [outside-review.test.ts](../src/lib/rules/outside-review.test.ts) |

Item names: a billed line is an ordered item when all four are true. At least 75% of the ordered words are there, or more
than half of the billed words are in the order. At least two words are shared, or one if the ordered name has only one word.
No number in the ordered name is replaced by another, so bearing 6206 is never bearing 6205. And no word is swapped: when each name has
a word that the other lacks, they are different items, so aluminium wire is never copper wire. If two
ordered items fit, the one with the longer name wins, or else the cheaper one. "CU WIRE 1.5SQMM FR" for "Copper wire 1.5 sq mm"
stays on hold: only a person can know that it is the same thing.

For swapped words we ignore units, filler words, months, and "service", "charge" and "monthly", and numbers that only the supplier's
name has. Initials count: "MS" is "mild steel", "HR" is "hot rolled". But not for a word that both names have: the SD of "Servo drive SD-200" is a code. A word such as repair, refurbished, used, spare, hire or
installation always makes it another item.

- Known cost: "Ball bearing 6205 ZZ" for "Deep groove ball bearing 6205" is held, because "ZZ" is new and "deep groove" is missing.
- Known gap: an added word alone still passes, such as "Copper winding wire, aluminium".

Freight has no rule of its own. If we agreed to pay it, it is a line on the order with its own price and GST rate. If it is
not on the order, it is held like any other item.
