Verdict: NOT APPROVED YET. Three B1 blockers and three rounding gaps were found and fixed in code with tests written, but no test, typecheck, boundaries or contract command could run on this host (`876-host-busy`), so none of the fixes is verified.

# Second review of Phase 7 step B

Repository `/root/projects/876`, branch `feature/invoice-agreed-rules`. No commits, pushes or Git state changes.

## Findings

### Blockers (rule 3, approval integrity)

1. **Mileage edits skipped the approval cancellation.** `apps/billing-api/src/modules/mileage/mileage.service.ts` (`updateMileageEntry`) rewrites the backing expense (amount, customer, dates) in its own transaction and never cancelled an `APPROVED` request. An approved draft mileage expense stayed approved after its amount changed.
2. **Workflow rules rewriting `terms` skipped it.** `workflow-rules.repository.ts` `applyDocumentFieldUpdate` updates `terms` on invoices, quotes and credit notes. `terms` is a hashed field, so the document changed while the request stayed `APPROVED`.
3. **Subscription billing into an existing draft invoice skipped it.** `subscriptions/repositories/bill.ts` (consolidation branch) appends lines and increments totals on an existing invoice without cancelling.

Paths checked and fine: invoice update (3 branches), quote update, expense update, expense-billing append/remove. Credit notes have no edit path. Sales orders, recurring templates and imports create new documents and are not approvable types. Cancellation is scoped by `tenantId`, hash-based, so a notes-only edit keeps the approval.

### Should fix (rule 5, rounding mode)

4. **`captureExchangeSnapshot` ignored the organization's rounding mode for about 13 callers** (payments, refunds, credit-note issue and record, finalize-invoice, transition-quote, sales receipts, subscription charges and credits, payment intents, recurring invoices, customers). Only late fees and subscription billing passed it, so `baseCurrencyTotal` was half-up under half-even or truncate.
5. **`expenses.service.ts` hardcoded half-up** when re-converting `baseCurrencyTotal` on an exchange-rate change.
6. **Mileage `calculateAmount` hardcoded half-up.**

### Nits (not changed)

- `billing-engine/calculations.ts:allocateDiscount` is a second allocation helper beside `allocateDocumentDiscount`, with the old last-line-remainder behaviour. It has no production caller and is pinned by `calculations.test.ts` and `python-financial-parity.test.ts`. Removing it means changing pinned expectations; the owner should decide.
- `projects/projects.pricing.ts:divideRoundHalfUp` hardcodes half-up for project time amounts. Not changed: project time billing is outside the five rules' modules and would need the mode threaded through `projects.service.ts`.
- `expense-totals.ts:roundMinorUnit` is a Decimal-based rounding helper beside `roundQuotient`. Acceptable for Decimal inputs.
- `quotes/billing-stages.ts` uses a cumulative floor for milestone splits (pinned by tests).

Reviewed and found right: B2 (late fee skips on a missing rate and records the skip once), B3, B5, S1 to S6 as described in the first report. Tenancy: every new query carries `tenantId`.

## Fixes and their tests

| # | Fix | Test |
| --- | --- | --- |
| 1 | `cancelStaleApprovedRequestsTx(tx, tenantId, 'EXPENSE', expenseId, now)` inside the mileage transaction | `mileage/__tests__/mileage-approval-and-rounding.test.ts` |
| 2 | Same call after each invoice, quote and credit-note field update | `workflow-rules/__tests__/workflow-document-update-approval.test.ts` |
| 3 | Same call after the consolidation update in `bill.ts` | `subscriptions/__tests__/bill.test.ts` (new case; approvals mock added) |
| 4 | `captureExchangeSnapshot` takes an optional mode and falls back to `resolveRoundingMode(tenantId)` (not looked up for same-currency snapshots) | `currencies/__tests__/exchange-rates.test.ts` (two new cases; module-state mock added) |
| 5 | `roundMinorUnit(..., await resolveRoundingMode(tenantId))` | `expenses/__tests__/expenses.routes.test.ts` (PATCH with truncate; rounding row made a hoisted mock, reset in `setupDefaults`) |
| 6 | `calculateAmount(distance, rate, roundingMode)` through `roundQuotient`; both entry points read the organization mode | same mileage test file |

Failing-first was **not demonstrated**. The tests were written before the production edits for fixes 3 to 5, but the first run could not start, and fixes 1, 2 and 6 were edited before any run. No test was deleted, skipped or loosened. Existing mileage tests that call the service (`mileage-payment-account.test.ts`) now reach `resolveRoundingMode` and the approvals call and may need mock additions; not yet run.

## Commands

| Command | Result |
| --- | --- |
| `eight76 heavy --class test -- pnpm --filter @876/billing-api exec vitest run <new and touched suites> --maxWorkers=1` (first run) | could-not-run-here: host busy (`876-host-busy ... waited=1200s`, exit 75) |
| same suites plus `modules/approvals`, run 2 | could-not-run-here: host busy (`876-host-busy ... waited=1200s`, exit 75; `-146 MB available, 2704 MB required`) |
| `@876/invoice-app` and `@876/billing-api` typechecks (6144 MB heap), `boundaries` (baseline 158), `api:contract:check` | not run |

## Not done

Everything under Commands. Until the suites, typechecks, `boundaries` and `api:contract:check` run green, treat fixes 1 to 6 as unverified. Possible breakage to check first: existing tests that mock `@/db/client` and call the real `captureExchangeSnapshot` or mileage service now hit `resolveRoundingMode`.
