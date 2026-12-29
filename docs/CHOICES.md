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
| 6 | Same items and amount under a new number is held, unless it is a recurring bill for a new period | Let it pass; hold only within a set number of days | A question costs less than a double payment. It will hold some honest repeat deliveries |
| 7 | A rejected copy is final. Nobody can accept it | Let a manager override it | An override would make double payment one click away |
| 8 | Missing facts cannot be accepted, only supplied | Let a manager accept any hold | There is no amount to approve if the amount is missing |
| 9 | A key field the AI marks as unclear is held | Only show a warning | A misread amount could be paid |
| 10 | A check that could not run holds the invoice | Ignore it; show a note | Silence would look like a pass |
| 11 | An Indian vendor charging no GST is held | Note only | Every Indian vendor in the sample data is GST registered |
| 12 | An invoice with no tax and only a total uses the total as its value before tax | Hold it as incomplete | Common on foreign invoices, and it is the same number |

## Numbers I picked

| # | Choice | Other options | Why |
|---|---|---|---|
| 13 | Rounding allowance of 1.00 in either currency | Exact match; one allowance per currency | Indian invoices are often rounded to the rupee. It is generous in dollars |
| 14 | Match score: items 40, amount 25, currency 20, date 15 | Equal weights | Items say most about which order it is. The score only sorts the choices |
| 15 | 20 runs per visitor and 400 AI calls a day | Use the full 500 free calls | Leaves some for the demo. The limits are stored now and enforced in phase 2 |
| 16 | Run-time target of 10 seconds | Not weighed | Reading took 3 to 5 seconds in the first test |

## Wording and sample world

| # | Choice | Other options | Why |
|---|---|---|---|
| 17 | Sentences say what happened, then the numbers, with no rule codes | Codes such as "R-07 failed" | A buyer who is not technical should understand it when read aloud |
| 18 | Bank and hidden-text holds say "Possible fraud" | "Bank mismatch"; "Fraud detected" | Urgent, but it does not accuse a real vendor who changed banks |
| 19 | Accounts show only the last 4 digits | First and last digits | Enough to compare, and the familiar form |
| 20 | Rupees use Indian grouping (₹10,10,000), dollars use US grouping | One style for both | Each is how its reader writes it |
| 21 | The buyer is Nilgiri Motion Works, a motor parts maker in Bengaluru. Vendors are named after rivers, hills and places | Generic names such as "Vendor A" | Feels real in a demo while staying made up |
| 22 | Phone numbers, emails and bank codes are visibly fake (`00000`, `.example`, `DEMO`) | Realistic values | Realistic ones could belong to someone |
| 23 | Past decisions come from running the real rules | Type in the wanted results | Typed-in results would be a mock-up |
| 24 | The history includes two holds and one rejection | Approvals only | The dashboard should show all three outcomes on first visit |

## Look and layout

Nothing yet. The current page is a placeholder. Entries start with the first real screen in phase 2.
