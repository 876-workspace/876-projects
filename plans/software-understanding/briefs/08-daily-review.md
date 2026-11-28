# Phase 8: The owner gets a daily review

## Goal
Five minutes a day tells the owner what changed in the product and what needs an answer.

## Work
0. Before coding: a plan or Brief that touches a module with agreed rules carries a short "Behaviour change" list (added, changed, removed, unchanged on purpose). Risky lines go to the owner's questions; work continues on the recommended answer. Afterwards the recorded changes are compared with this list and any extra one is flagged.
0b. A pull request check lists rules and pages whose bound files changed (`software.reconcile.ts`, `docs.reconcile.ts` already compute this). It reports; it does not block, except a failing test of an agreed critical rule.
1. Every pull request or Run completion records zero or more behaviour changes: what users or records will notice, before and after, entity, risk. Drafted by the finishing agent from the diff and report; internal-only work records none and says so. A check asks for it when paths under a bound entity changed.
2. Always for review: money, tax, security, tenancy, permissions, deletion, customer-visible behaviour. The server decides from the entity and statement risk, not from the agent's label.
3. `Review` page and one daily inbox item: **Changed** (grouped by module), **Needs you** (at most five questions, with the recommended answer, "Use recommendation", "Answer", "Later"), **Differs from what was agreed**, **Worth reading** (at most three links), **Waiting** (count only).
4. Reviewed state per change, separate from tests passing. "This surprised me" files an Issue and lowers the statement to undecided.
5. Page reads counted by day. A monthly line lists page kinds nobody opened, with Stop generating.
6. Nothing here blocks a merge.

7. Build on `software.change-tour.ts` and `docs.changes.ts`.

## Verification
Question cap and ranking tests; risk cannot be lowered by an agent; second organization isolation; empty day says "Nothing changed". Browser, phone and desktop. The orchestrator runs it for 22 to 24 November and compares it with the real pull requests.

## Report
`reports/08-daily-review-report.md`
