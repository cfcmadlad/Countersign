# Choices that were not in the brief

A running list, added to as the app is built. "Not weighed" means I took the obvious option without
comparing others. Technical reasons are in [DECISIONS.md](../DECISIONS.md).

## Product behaviour

| # | Choice | Other options | Why |
|---|---|---|---|
| 1 | Each visitor gets a private workspace on top of shared sample history | One shared set of data; a login | One visitor's approvals would use up the next visitor's order balance. A login breaks "opens without login" |
| 2 | An accepted exception covers only the numbers the person saw | Accept the rule for the whole run | The balance can change between the question and the approval |
| 3 | Ask one question at a time, most serious first | Show all questions as one form | Later answers often depend on earlier ones, such as which order it is |
| 4 | Fraud questions come before every other question | Order by stage in the process | Nobody should spend time fixing arithmetic on a fake invoice |
| 5 | Without a PO number a person always chooses, even with one clear match | Link automatically above a score | A wrong link uses up the wrong order without anyone noticing |
| 6 | The same total with the same date or the same items is held under a new number, unless it is a recurring bill for a new period | Let it pass; hold only within a set number of days | A question costs less than a double payment. It will hold some honest repeat deliveries |
| 7 | **Changed in rules version 2.** A manager can mark a rejected copy as "not a duplicate", with a written reason. It clears only the duplicate check, and only against that one earlier invoice | A rejected copy is final (version 1) | A wrong rejection had no way back. Every other check still runs again, and the action is in the audit trail |
| 8 | Missing facts cannot be accepted, only supplied | Let a manager accept any hold | There is no amount to approve if the amount is missing |
| 9 | A key field the AI marks as unclear is held | Only show a warning | A misread amount could be paid |
| 10 | A check that could not run holds the invoice | Ignore it; show a note | Silence would look like a pass |
| 11 | An Indian vendor charging no GST is held | Note only | Every Indian vendor in the sample data is GST registered |
| 12 | An invoice with no tax and only a total uses the total as its value before tax | Hold it as incomplete | Common on foreign invoices, and it is the same number |
| 25 | A rule names every problem it finds in one question | Report the first problem only (version 1) | Accepting "line 1 is not on the order" used to accept an overpriced line 2 without showing it |
| 26 | If one question holds problems for both roles, the manager answers | Ask the clerk first, then the manager | One person sees the whole picture |
| 27 | Quantities are added up per ordered item within an invoice | Check each line alone | Splitting 700 housings over two lines would pass |
| 28 | Credits, discounts and zero amounts go to the clerk | Subtract them | A negative line could hide a quantity that is too high |
| 29 | GST that is too low is held as well as too high | Hold only when too high | The brief for this rule said "isn't that share". Too little GST is also wrong on a tax invoice |
| 30 | When a clerk says "not a copy", that also covers one earlier invoice only | Clear the whole duplicate check | A second, stronger match would stay hidden |
| 35 | If an invoice breaks both the order total and the ordered quantity, the total is asked about first | Quantity first; one joint question | The money is the bigger question. It does mean two answers for one overrun |
| 36 | A line a clerk accepted although it is not on the order uses up money but no units | Let the clerk pick the order line | There is no order line to count it against |

## Numbers I picked

| # | Choice | Other options | Why |
|---|---|---|---|
| 13 | Rounding allowance of 1.00 in either currency | Exact match; one allowance per currency | Indian invoices are often rounded to the rupee. It is generous in dollars |
| 14 | Match score: items 40, amount 25, currency 20, date 15 | Equal weights | Items say most about which order it is. The score only sorts the choices |
| 15 | 20 runs per visitor and 400 AI calls a day | Use the full 500 free calls | Leaves some for the demo. The limits are stored now and enforced in phase 2 |
| 16 | Run-time target of 10 seconds | Not weighed | Reading took 3 to 5 seconds in the first test |
| 31 | A billed item matches an order line when more than half of its words are in it | Half or more; exact text; ask the AI | "Monthly security guard service" shares exactly half its words with "Monthly housekeeping service" |
| 32 | A final "s" is ignored when comparing words | Compare words exactly | "Housings" and "housing" are the same item |
| 33 | If a vague description fits two order lines equally, the cheaper one is used | The first one; ask a person | "Box" must not be paid at the price of the large box without a question |
| 34 | No tolerance on quantity | The same 2% as for price | The brief set a tolerance for price only. Extra units are easy to count |

## Wording and sample world

| # | Choice | Other options | Why |
|---|---|---|---|
| 17 | Sentences say what happened, then the numbers, with no rule codes | Codes such as "R-07 failed" | A buyer who is not technical should understand it when read aloud |
| 18 | **Changed in rules version 2.** A bank change alone says "Bank account changed. Verify before paying." Invisible text alone says "Hidden text found. Review before paying." Both together say "Possible fraud." | "Possible fraud" for each one (version 1) | Vendors do change banks, and software leaves odd text in files. Together they are hard to explain innocently |
| 19 | Accounts show only the last 4 digits | First and last digits | Enough to compare, and the familiar form |
| 20 | Rupees use Indian grouping (₹10,10,000), dollars use US grouping | One style for both | Each is how its reader writes it |
| 21 | The buyer is Nilgiri Motion Works, a motor parts maker in Bengaluru. Vendors are named after rivers, hills and places | Generic names such as "Vendor A" | Feels real in a demo while staying made up |
| 22 | Phone numbers, emails and bank codes are visibly fake (`00000`, `.example`, `DEMO`) | Realistic values | Realistic ones could belong to someone |
| 23 | Past decisions come from running the real rules | Type in the wanted results | Typed-in results would be a mock-up |
| 24 | The history includes two holds and one rejection | Approvals only | The dashboard should show all three outcomes on first visit |

## Look and layout

| # | Choice | Other options | Why |
|---|---|---|---|
| 37 | The upload box is the first thing on the home page, with a sample button under it | Not weighed | A visitor without a PDF can still see a full run |
| 38 | All nine stages are visible from the start, the later ones as "Not started" | Add each stage when it begins | The page does not jump, and people see what is coming |
| 39 | Blue is the one accent colour. Green, amber and red are only for decisions | Not weighed | Colour then always means something |
| 40 | The PDF is shown by the browser's own viewer for now | Our own viewer | Enough for the first run. Our own viewer comes with "click a field to see its source" |

## Running an invoice

| # | Choice | Other options | Why |
|---|---|---|---|
| 41 | An exact copy of an approved file is rejected before the AI reads it. This one cannot be cleared by a manager | Read it, then let the duplicate check decide | The same file twice is never a second delivery, and it saves an AI call |
| 42 | A date such as 03/04/2026 is marked unclear | Assume day first, as in India | Some vendors are American |
| 43 | Uploads stop when 800 MB is stored | Delete old files | Nothing is deleted without asking |
| 44 | A run counts as stalled after 3 minutes without progress | Not weighed | Longer than three AI tries can take |
| 45 | Unexpected errors show "Something went wrong on our side" | Show the technical message | It could reveal internal details, and it helps nobody |
