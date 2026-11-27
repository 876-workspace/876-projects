Verdict: VERIFIED, with one failing test outside these fixes. Fixes 1 to 6 each fail without their production change and pass with it; the billing-api, core money and invoice-app suites, all four typechecks, `boundaries` (158, unchanged) and `api:contract:check` are green. `@876/invoice` has one failing test (`src/session/import-guard.test.ts`) that comes from committed code (#1046), not from these fixes.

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

## Verification

All heavy commands ran through `eight76 heavy`, one at a time, `--maxWorkers=1`. No commit, stash, checkout or reset. Production files were backed up to `/tmp`, edited, and restored byte for byte (`cmp` checked).

### Failing first (production change undone, test run, change restored)

| # | Undone change | Test | Result without the fix |
| --- | --- | --- | --- |
| 1 | `cancelStaleApprovedRequestsTx` removed from `updateMileageEntry` | `mileage-approval-and-rounding.test.ts` | red: "cancels an approved expense approval in the same transaction" (`expected vi.fn() to be called 1 times, but got 0 times`) |
| 2 | three `cancelStaleApprovedRequestsTx` calls removed from `applyDocumentFieldUpdate` | `workflow-document-update-approval.test.ts` | red: 3 tests (invoice, quote, credit_note) |
| 3 | cancel call removed from `bill.ts` | `subscriptions/__tests__/bill.test.ts` | red: "cancels an approved request when billing adds lines to an existing draft invoice" |
| 4 | `roundingMode ?? resolveRoundingMode(tenantId)` replaced with the default | `currencies/__tests__/exchange-rates.test.ts` | red: "converts at the organization's rounding mode when the caller passes none" |
| 5 | `roundMinorUnit(..., resolveRoundingMode)` replaced with `'HALF_UP'` | `expenses/__tests__/expenses.routes.test.ts` | red: "re-converts the base currency total at the organization's rounding mode when the rate changes" |
| 6 | `calculateAmount` rounding forced to `DEFAULT_ROUNDING_MODE` | `mileage-approval-and-rounding.test.ts` | red: "rounds 1.005 x 100 with half-even", "... with truncate", "uses the organization rounding mode when the trip amount is recalculated" |

Fix 1 was run alone. Fixes 2 to 6 were undone together, each in its own file, and run in one invocation: 9 failures, each in the test for its own fix; the other 101 tests in those files passed. With all six changes restored, those suites are green.

### Commands

| Command | Result |
| --- | --- |
| `@876/billing-api` full `vitest run --maxWorkers=1` | first run: 4758 passed, 3 failed (2 files); mock fixes below |
| `vitest run src/modules/mileage src/modules/documents/workflows/invoice-workflows.test.ts` after the mock fixes | 4 files, 88 tests passed |
| `@876/core` `vitest run src/lib/money/` | 3 files, 159 tests passed |
| `@876/invoice` full `vitest run` | 161 files passed, 1 failed (1489 tests passed, 1 failed); see below |
| `@876/invoice-app` full `vitest run` | 328 files, 2442 tests passed |
| typechecks `@876/billing`, `@876/invoice`, `@876/invoice-app` (6144 MB heap), `@876/billing-api` (6144 MB heap) | all exit 0 |
| `@876/billing-api` `boundaries` | 158 violations, equal to the baseline (not grown) |
| `@876/billing-api` `api:contract:check` | exit 0 (729 frozen, 783 Express operations, no mismatches). Needs test env values (from `vitest.config.ts`) and a `postgresql://` placeholder URL; no database was contacted |

The full billing-api suite ran once, before the two mock fixes. Afterwards only the touched files were re-run.

### Failures fixed (test mock setup only)

- `mileage/__tests__/mileage-payment-account.test.ts` (2 tests): added mocks for `@/modules/module-state` (`resolveRoundingMode`) and `@/modules/approvals` (`cancelStaleApprovedRequestsTx`).
- `documents/workflows/invoice-workflows.test.ts` ("keeps the issue-date FX snapshot when a newer rate arrives"): added a `@/modules/module-state` mock; finalize now reaches `resolveRoundingMode` through `captureExchangeSnapshot`, which tried a real database.

No test was deleted, skipped or loosened.

### Not fixed

`packages/invoice/src/session/import-guard.test.ts` fails with `resources/currencies.ts: @876/core/money`. That file has a type-only `import type { NumberFormat } from '@876/core/money'` from #1046 (commit 494d6c910) and is unchanged in the working tree. The guard allows only `@876/core/client`, `zod` and a short type-only list. Fixing it means either adding `@876/core/money` to that type-only allowlist (loosens the guard) or moving `NumberFormat` into `packages/invoice/src/types`. Both are boundary decisions, so I left it for the orchestrator.

### Nits (re-read, unchanged, for the orchestrator)

The four nits above stand as written: the second allocation helper `allocateDiscount` (pinned by tests), `divideRoundHalfUp` in project time pricing, `roundMinorUnit` beside `roundQuotient`, and the cumulative floor in `quotes/billing-stages.ts`.

## Not done

The `@876/invoice` import-guard failure above needs an owner decision. The full billing-api suite was not re-run after the two mock fixes.
