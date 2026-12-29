# Twenty likely questions

Short answers, from what is really built. Put them in your own words.

**1. Why not let the AI decide?**
You could not explain or repeat its decision, and text in an invoice could influence it. Rules give the same answer every
time and show their numbers. The AI does the one thing rules are bad at: reading any layout.

**2. What if the AI misreads an amount?**
Four nets. The characters it says it copied must be in the PDF's own text. The arithmetic must add up. Everything is compared
with the order. And it can mark a field as unclear, which holds the invoice. On a scan the first net does not exist, and the
app says "not available", never "passed".

**3. So can a misread still get through?**
Yes. On a scan, a wrong value that still adds up and fits the order would pass. It would still be within what was ordered. A
second reading by another model would shrink that risk.

**4. How do you stop hidden instructions in a PDF?**
Three ways. The AI gets pictures of the pages, so it never receives invisible text. Our own code looks for text whose place on
the page is blank. And the AI has no power to approve, so even visible instructions gain nothing.

**5. What hidden text would you miss?**
Text placed exactly over other visible text or a photo. The AI still would not see it.

**6. Why hold the overrun, when each invoice is correct?**
Because the order is a promise about the total. ₹10,10,000 is above ₹10,00,000 plus the allowance, which is 2% but never more
than ₹5,000. A manager may accept it, by name and with a reason.

**7. Two invoices arrive at the same second. Can both use the last of the balance?**
No. We lock the order, add up, decide and save, then unlock. A test runs them together. With the lock removed, that test fails.

**8. How do you tell a duplicate from a monthly bill?**
A copy matches in number (look-alikes such as O and 0 count as equal), date, items and total. A monthly bill has a new service
period on a recurring order. If the evidence is mixed, a person decides.

**9. Why reject a copy of an approved invoice, but only hold a copy of a held one?**
The held one may be the fake. Otherwise a fraudster who sends a fake first could get the real vendor rejected.

**10. After a person answers, why run every check again?**
Things may have changed, and one answer must not clear another problem. An accepted overrun covers only the numbers the person
saw. If they change, we ask again.

**11. Why do the checks run in stages 4 to 7 and again in 8?**
The first time is so people can follow along. Stage 8 repeats them with the order locked, and only that result counts.

**12. How accurate is it?**
Look at EVALUATION.md for the latest figures. On 10 documents every field was right, but six of those we tuned on and four are
clean pages. The unseen photos and a friend's invoices are the real test. Even zero wrong approvals there would show only
that the true rate is probably below about 31%.

**13. How fast is it?**
The checks take less than a second. The AI takes 2 to 14 seconds for the same page, because the free service is often busy. Our
target of 10 seconds is often missed, and DECISIONS.md says so. A paid plan is the fix.

**14. What does an invoice cost?**
Nothing today, everything is on free plans. One AI call reads about 1,200 tokens and writes about 600. Multiply by the price on
the provider's page for a paid plan.

**15. Could a real company use this tomorrow?**
No. It needs login and real roles, a paid AI plan so that data is not used by Google, delivery records, and a test on their own
invoices.

**16. Why no three-way match?**
We have no delivery records, so we compare the invoice with the order only. It is the first thing I would add. We say this
instead of pretending.

**17. Where do the rules come from?**
Some from the brief, some from Oracle's published invoice holds and India's CGST Rule 46, and some are our policy. RULES.md
marks which is which, and lists what we left out.

**18. How do you know the tests are good?**
We changed the rules on purpose in 1,174 small ways, and the tests noticed 1,159. The rest cannot change a decision, and each is
explained. One honest detail: an early version approved double prices, and a review found it, not the tests. We
then wrote nine failing tests first and fixed the rules after.

**19. The link is public. What about abuse?**
20 invoices per visitor per day, 400 AI calls a day in total, 4 MB and 5 pages per file. Keys stay on the server, and only
the server writes to the database. A browser can read one thing directly: the live progress of the stages, one sentence each.
Anyone could read those sentences, which is fine for made-up data and would need a login for real data. The visitor workspace
separates demos. It is not security.

**20. What was the hardest mistake?**
The live page once hung on "Working". The database service lost replies when one connection sent several questions at once. We
now send one at a time: before, 5 of 84 test jobs finished, after, all 84. Also be ready to say **what you used AI for** in
building this, and which decisions were yours.
