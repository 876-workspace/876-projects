# Phase 7: Quotes and invoices have agreed, tested rules

## Goal
The first module book is true. The owner can explain how quotes and invoices work, and a test proves each important rule.

## Input
`research/invoice-understanding-survey.md` is a draft. The orchestrator checks every row marked high risk against the code before loading it.

## Confirmed before starting
Five survey findings were read in code and filed on 2026-11-24: draft credit-note void, approval fingerprint, fixed late-fee currency, uncalled expense recovery, quote-editing setting. The other 19 questions are unverified until checked.

## Work
1. Load modules, settings, lifecycles, relations and observed statements for quotes and invoices with commit and code links. Everything starts `undecided` or `proposed`.
2. Owner round: at most 25 questions over five days, riskiest first, each with the recommended answer and a worked example in the owner's currency.
3. Every agreed rule of high or critical risk gets a test in `apps/billing-api` or `apps/invoice`: totals, rounding, discount, tax, currency, numbering, editing after sending, voiding, deleting, sending. Table-driven from the examples. Link the test by binding.
4. Property tests with generated inputs for totals, allocation of discounts and taxes, rounding, balances and tenant isolation (add `fast-check` as a development dependency of Billing; check first that nothing equivalent is installed). A failing case becomes a fixed example.
5. Every settings test uses two organizations and proves the second is unchanged after the first changes.
6. A difference becomes an INV Issue linked to the statement. Fixes are separate work, except where the owner says otherwise.
7. One walkthrough on a demo organization: create, send, part-pay, credit and void, with screenshots; each step has "This surprised me", which files an Issue.

## Done when
No high or critical rule is undecided; each agreed one is proven or has an Issue; the owner has marked the module reviewed.

## Report
`reports/07-quotes-and-invoices-report.md`
