# Ideas for later

These ideas do not fix a wrong decision, so they wait.

- Ask about an overrun in money and in units as one question, not two.
- Let a clerk link an unmatched item to an order line, so its units are counted.
- A separate tolerance for quantity, as Oracle has.
- The hidden-text sentence can end in `.".` when the hidden text has its own full stop.
- Compare each amount's value with the characters it was copied from, not only the characters with the PDF.

## Known limits

- Hidden text that crosses a table line or a picture is missed, because the line itself makes that spot look printed.
- Units per approved invoice are stored, but nobody records deliveries, so goods that never arrived cannot be noticed.
- "Powered by TCPDF", which a common PDF program adds as invisible text, is held since version 4 of the rules.
