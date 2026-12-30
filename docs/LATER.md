# Ideas for later

These ideas do not fix a wrong decision, so they wait.

- Ask about an overrun in money and in units as one question, not two.
- Let a clerk link an unmatched item to an order line, so its units are counted.
- A separate tolerance for quantity, as Oracle has.
- The hidden-text sentence can end in `.".` when the hidden text has its own full stop.
- Let a clerk type in a corrected line, tax or bank code. Today they can only confirm it or decline.

- A daily limit per hashed IP address, because "Reset" starts a new count.
- No "Accept" button when there is no exchange rate.
- One screen for the two questions on PO-1042, with both answers still recorded.
- Speed: about half of our own time is drawing and checking the PDF, on a small free server. A larger one might help, we have not measured it.

## Known limits

- No credit notes, several invoices in one file, or one invoice for two orders. No user accounts.
- "Copper wire" written as "CU WIRE" stays on hold. Only a person can know that it is the same.
- The mutation test leaves 176 of 1,980 changes unnoticed. We have not examined each.

- Hidden text that crosses a table line or a picture is missed, because the line itself makes that spot look printed.
- Units per approved invoice are stored, but nobody records deliveries, so goods that never arrived cannot be noticed.
- "Powered by TCPDF", which a common PDF program adds as invisible text, is held since version 4 of the rules.
