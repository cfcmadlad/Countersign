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
| 15 | 20 runs per visitor and 400 AI calls a day | Use the full 500 free calls | Leaves some for the demo. The limits are stored with the settings. "Reset" starts a new count per visitor, so the shared limit is the real one |
| 16 | **Dropped on 30 December.** Run-time target of 10 seconds. Now only our own steps have a limit | Not weighed | Most of the time is the free AI service, which we don't control |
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
| 40 | **Changed.** Our own simple page viewer, which can mark a field in yellow | The browser's own viewer (first version) | The browser's viewer cannot be told to mark a word |
| 46 | The home page is both the upload page and the dashboard | Two pages | A first-time visitor sees what to do and what it leads to without a click |
| 47 | Replaced on 30 December by names that say what the invoice is. Before: the six samples have plain names that hint at the story ("Looks perfect") | Name them after the answer ("Fraud case") | The visitor should wonder, then see the app find it |
| 48 | "Waiting for me" and the typical time leave out the shared sample history. The other numbers include it, and the page says so | Count everything; count only own runs | Nobody can answer a sample hold, and its times are not real. Without samples the first visit would show only zeros |
| 49 | Typical time is the median of the app's own work, without the wait for a person | Average, start to finish | One slow run would distort an average, and a night's sleep is not processing time |
| 50 | If a field's text appears twice on the page, both places are marked | Mark the first | The first may be the wrong one |
| 51 | The side-by-side table marks each difference with a colour and the word "Different" | Colour only | Not everyone sees the colour |
| 52 | A finished step that found a problem shows "Hold" or "Reject", not "Done" | "Done" for every finished step | The eye goes straight to the step that matters |
| 53 | Hidden text and a changed account are shown together, though they are answered one after the other | Show each with its own question | They are one story, and the brief asks to see both |
| 54 | On a phone the document loads only when you scroll to it or click a field | Load it at once | It is the largest part of the page, and is below the first screen |

## Running an invoice

| # | Choice | Other options | Why |
|---|---|---|---|
| 41 | An exact copy of an approved file is rejected before the AI reads it. This one cannot be cleared by a manager | Read it, then let the duplicate check decide | The same file twice is never a second delivery, and it saves an AI call |
| 42 | A date such as 03/04/2026 is marked unclear | Assume day first, as in India | Some vendors are American |
| 43 | Uploads stop when 800 MB is stored | Delete old files | Nothing is deleted without asking |
| 44 | A run counts as stalled after 3 minutes without progress, and then offers "Try again" | Not weighed | Longer than five AI tries can take |
| 45 | Unexpected errors show "Something went wrong on our side" | Show the technical message | It could reveal internal details, and it helps nobody |

## Answering a hold

| # | Choice | Other options | Why |
|---|---|---|---|
| 55 | Each question offers only the answers that make sense for it | The same three buttons everywhere | "Accept" means nothing when the total is missing |
| 56 | A clerk may type in a missing or unclear field, but never a bank account | Allow every field; allow none | Typing a new account is exactly what a fraudster wants somebody to do |
| 57 | Declining ends in "Rejected" with the person's name and reason in the sentence | A fourth status, "Declined" | The brief has three outcomes, and the reason tells them apart |
| 58 | A button on the question switches to the right role, marked "demo" | Only the switch at the top | Reviewers would otherwise get stuck. It is not a login and says so |
| 59 | Draft emails are written by code from the facts, not by the AI | Ask the AI to write them | Same facts, same text, and no second AI call |
| 60 | For possible fraud, the draft does not say what we found | Explain the reason | It might go to the fraudster. The advice is to call the number on file |

## Speed and upkeep

| # | Choice | Other options | Why |
|---|---|---|---|
| 61 | The AI leaves out empty fields and "page 1", and our code fills them in | Ask for every field every time (first version) | Writing the answer takes most of the time. This halved its length |
| 62 | Five tries, with waits of 1, 2, 4 and 8 seconds, when the AI is busy | Three tries with waits of 2 and 8 seconds (first version); switch to another model | About a third of the calls were refused as "busy" on 29 December. The other free model allows only 5 calls a minute |
| 63 | A small daily job asks the database one question | Nothing | A free database is paused after about a week without use |
| 64 | The browser tests run against the live link by hand, not on every commit | Run them in GitHub Actions | They use the real AI, which is limited and sometimes busy. A red mark for that would teach us to ignore red marks |
| 65 | Only four small interface parts were kept from the shadcn/ui kit | Keep the whole starter | The rest was unused code and three more packages |
| 66 | The ₹1 allowance also stays where an invoice's own quantity × price is compared with its line amount | Allow nothing there | Suppliers round unit prices. It cannot raise a payment, because the line amount is now compared with the order as well |
| 67 | An amount up to ₹1 apart counts as "the same" for a hold, but only an exact copy is rejected | Reject both | A rejection closes the invoice, so it needs certainty. A person looks at the rest |
| 68 | A regular bill without a period, or outside the order's dates, is held by the dates rule | Put it in the duplicate check | It is a fact missing from the invoice itself, true even for the first bill |
| 69 | Bills below the ordered price reduce the extra counted on that order | Count only prices above | The cap is about what the whole order costs, and this never lets the total pass it |
| 70 | The part of earlier approvals outside the order is taken from the comparison saved with each decision | A new column | It is already stored, so old approvals count correctly without a database change |
| 71 | One real AI reading of each sample is saved and replayed in the tests | Check the samples with the AI after each step | Costs no AI calls, and tells apart a change in the rules from a change in the reading |
| 72 | An invoice taxed at several rates is checked with one expected GST for all of it | Compare every line's own tax | Most invoices print the tax once, at the bottom |
| 73 | The attacker sends at most six invoices with six lines each | No limit | Each extra invoice adds only ₹2 of rounding, and the search has to finish within three seconds |
| 74 | The attacker counts a line as the cheapest ordered item it names in full | Count it as what the thief really delivers | The rules only see paper. Goods that differ from the paper belong to "not covered" |
| 75 | The value is compared with its copied text on scans too | Only on PDFs with text | It needs no PDF text, and catches the AI contradicting itself. The other half stays "not available" on a scan |
| 76 | An amount such as 118.000 with three digits after the separator is read as thousands | Ask a person | Our currencies have two decimals, so three digits are never cents |
| 77 | The PDF check uses its own whole-word search, not `find-text.ts` | Use the same function | That one works on pieces with positions, and refuses "INR2,000", where letters touch the amount |
| 78 | Freight is a line of the order, with the service code 9965 | A freight rule | An ordered line already has a quantity, price and limit. A rule of its own would be a seventeenth rule |
| 79 | Three Indian layouts: boxed form, colour band, letterhead. A fourth for the dollar invoice | One layout per vendor | These are the common shapes, and the scans need the larger print of the letterhead |
| 80 | The samples have their own drawing code. The printed test set keeps the old one | Change the old one | The printed set must not change before it is photographed |
| 81 | The QR code is drawn by a small library that only the scripts use | Draw a fake pattern | A fake pattern cannot say that the invoice is fictional |
| 82 | The short reason is worked out when it is shown, from the saved result | Save it with each result | It works for the invoices already in the history, and needs no database change |
| 83 | On a phone each invoice is a card made of the same table cells | A second list for phones | One set of cells, so the two can never differ, and the page stays small |
| 84 | "All checks passed" is the result of a normal approval | The amount used on the order | The table already has a total and an order column |
| 85 | The invoice is drawn once, and the enlarged part is cut from the same picture | Draw the page again at a larger size | It appears at once, and needs no new package |
| 86 | A coloured band that reaches the paper's edge does not count when the margins are cut off | Cut only white space | The invoice with a blue letterhead would stay small |
| 87 | A row on the Invoices screen is one link: the reason, or the invoice number when all checks passed | A link in every cell | One stop with the Tab key per invoice |
| 88 | When the same amount is printed twice, the one next to its label is marked | Mark every place | One box says where the problem is |
| 89 | The line above the decision buttons shows only when something is behind them | Always show it | On a large window it would divide a sheet that has room for everything |
| 90 | The screen checks use the real app with stand-ins for storage and AI | Test pictures of the screens | The checks follow the same path as a visitor, without using the AI limit |
| 91 | When an AI limit is reached, the wait that the service asks for is followed, up to 30 seconds. When it is only busy, we try again after 1, 2, 4 and 8 seconds | Follow every wait | "Busy" always asks for 30 seconds, but the next call was answered within seconds. Waiting made one reading 69 s |
| 92 | The page count is shown while reading, not "page 1 of 2" | Show a page number | All pages go to the AI in one call, so there is no current page |
| 93 | The attack screen has a control for the cap next to the one for the tolerance | Only the tolerance, as planned | With today's cap a looser tolerance costs nothing more, so the tolerance alone would show no difference |
| 94 | Bank details are replaced before the attack screen gets an order | Send the real ones | The rules only need to see that an account differs. The browser does not need the number |
| 95 | Changing a choice after the first attack starts the next one | Wait for the button | A result next to other settings would be wrong |
| 96 | A swapped word makes another item only when a word of the ordered name is also missing | Hold every added word | Suppliers add their own words and codes, and genuine invoices would be held |
| 97 | Sample history shows "Sample" in place of its date | A label next to the date | The invoices were never received, and there is no room for both |
| 98 | A saved reading is found by the hash of the file, in a list in the code | A flag sent with the sample button | A flag comes from the browser, and anyone could send it with another file |
| 99 | When a sample's reading is given up after 30 s, the call that is running still counts toward the daily limit, and no other is made | Not count it | It was sent, so it uses up the free limit |

## Reviewed and left out

Three outside reviews suggested these on 30 December 2026.

| Suggestion | Why not |
|---|---|
| Hold the dollar order | Tested: it is held. The ₹5,000 cap becomes $55.56, and that invoice was $190 over |
| The tolerance uses the wrong amount, or also stops an invoice that bills too little | Tested: it uses the value before tax, and only stops billing too much |
| A ceiling, such as a manager for everything above ₹2,50,000 | A new rule that changes sample decisions. Each company sets its own limit. It comes with real roles |
| Deliveries, the buyer's name, logins, TDS, the QR code of e-invoices, a link to the accounting system | Real gaps, but each takes days. The main ones are known limits in the README |
| Approve TE/1187, which charges IGST in place of CGST and SGST | The hold is right for what is printed. Special economic zones have other rules, and we don't cover them |
| Approve a second equal delivery, such as INV-1023 two weeks later | A person should look. One answer clears it |
| Ask one question in place of two on PO-1042 | The money and the units are both over, and each answer is recorded |
| Larger notices that this is a demo | The upload box has one line about it |
| Read the title of the document, to hold a proforma invoice | Built, tested and undone. With it the AI wrote two quantities in a new way |
