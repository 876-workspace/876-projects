# Credit notes: answers to the five questions (27 November 2026)

The owner approved the recommended answer on every open decision ("You have authorization approval for any open decisions. I want you to go with the best recommendations possible.", 27 November). These answers come from `12-credit-notes-book.md` section 9. Load them as `agreed` with this quote as the source; the owner can still change any of them.

| # | Question | Answer | Issue |
|---|---|---|---|
| 1 | Edit and delete draft credit notes? | Both. A material edit cancels an existing approval. Pending approval stays read-only until it is recalled or rejected. | INV-227 |
| 2 | A credit note linked to an invoice? | Only an issued invoice. Non-void linked credit notes together cannot exceed the invoice total. Standalone credit notes stay uncapped. | INV-230 |
| 3 | Unapply one allocation without voiding? | Yes. Needs an open period and `credit-notes:write`, and recomputes the invoice status. | INV-234 |
| 4 | Draft or issue straight away in the Invoice app? | Offer both. The primary action becomes "Save as draft" when an approval rule matches. | INV-228 |
| 5 | Refund from the credit note, and return stock? | Wire Refund now. Optional stock return is a follow-up. | INV-234 |

Defects found by the book: INV-225 (the create form is always refused) and INV-226 (void restores a stale invoice status), both urgent. Also INV-229, 231, 232, 233. Expense recovery is INV-221 (lane A). INV-218 was already fixed on main in c4ea4fd8b.
