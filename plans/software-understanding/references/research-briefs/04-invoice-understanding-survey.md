# What 876 Invoice does today and what nobody has decided

## Goal
A source-verified inventory of Invoice that can seed the module books. Report: `plans/software-understanding/research/invoice-understanding-survey.md`. Documentation must not turn a bug into a rule: record what the code does and, separately, what is undecided.

## Work
1. In `/root/projects/876`, list every Invoice module from `packages/billing/src/modules.ts`, `packages/invoice/src/modules.ts` and the Invoice routes in `apps/invoice`. For each module: records, owning service and table, permissions, pages and toolbar actions, settings with default and scope (organization, user, customer), and modules it depends on.
2. Draw the status list and allowed moves for quotes, invoices, recurring invoices, payments, credit notes and expenses, citing the function that enforces each move.
3. Quotes and invoices in depth: every rule for totals, rounding, discounts, taxes, currency, numbering, editing after sending, voiding, deleting and sending. One row each: rule in plain words | code path and symbol | test path or none | worked example.
4. Look for module-level or global mutable state and any setting read or written without an organization filter, the class of bug where one organization's currency change reached others. List each suspicion as confirmed by reading or unsure. Do not call it a bug unless the code shows it.
5. Questions for the owner: at most 25, ordered by risk, each with what the code does now, why it may surprise, and a recommended answer.
6. Compare the 39 Invoice page titles implied by recent pull requests (git log since 2026-11-22) with the modules: which modules have no page of their own?
