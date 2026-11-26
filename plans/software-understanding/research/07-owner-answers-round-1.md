# Owner answers, round 1 (26 November 2026)

The owner accepted the recommended answer for all five Round 1 questions in `07-owner-questions.md`. The owner's words: "I will go with your recommendations … some of these are like settings that organizations would be able to like toggle or modify. And so I'd want to keep it open as agreeing to the default behavior."

So a rule that an organization could reasonably choose differently is agreed as the **default** of an organization setting. A rule that protects the ledger or the approval itself is agreed as a fixed rule. In Projects, each statement is loaded as `proposed` with this answer; the owner marks it agreed from the module page (decision D02: only a signed-in person sets agreed).

| # | Question | Agreed answer | Kind |
|---|---|---|---|
| 1 | Voiding a draft credit note | Draft and pending-approval credit notes cannot be voided; they can be deleted. Voiding an issued credit note writes the reversal entry. | Fixed rule (ledger integrity) |
| 2 | Fixed late fee currency | A fixed late fee stores its currency, defaulting to the organization's base currency, and is converted to the invoice currency at the current rate. | Setting: fee currency, default the base currency; conversion on |
| 3 | Approval and later edits | Any change to customer, lines, quantities, prices, discounts, taxes, dates or terms after approval cancels the approval. | Fixed rule (approval integrity) |
| 4 | Document discounts and tax | A document discount applies before tax, spread across the lines in proportion to their net amounts, and never exceeds the net subtotal after line discounts. An accountant confirms this for GCT. | Setting: discount before or after tax, default before; the cap is a fixed rule |
| 5 | Rounding | One rounding rule everywhere: half-up to the currency's minor unit. | Setting: rounding mode, default half-up, applied the same in every module |

Not decided here: the other 19 questions (rounds 2 to 5).
