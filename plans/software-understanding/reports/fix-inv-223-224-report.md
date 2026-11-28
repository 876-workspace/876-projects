# INV-224 and INV-223: Finish Rule 5 and Fix the Invoice Import Guard

Repository: `/root/projects/876` (branch `feature/invoice-agreed-rules`, HEAD `d9d4247e2`, no commits, pushes, stashes, or resets).

## Outcome

Completed all three items (INV-224 item 1, INV-224 item 2, INV-223) and passed every required verification check through `eight76 heavy`, one at a time, with `--maxWorkers=1`:

- `@876/billing-api` `vitest run src/modules/projects src/modules/billing-engine src/test`: **19 files passed, 329 tests passed**.
- `@876/invoice` full `vitest run`: **162 files passed, 1,490 tests passed** (including `src/session/import-guard.test.ts`).
- `@876/invoice` `typecheck`: **exit 0**.
- `@876/billing-api` `typecheck` (`NODE_OPTIONS=--max-old-space-size=6144`): **exit 0**.
- `@876/billing-api` `boundaries`: **158 violations** (equal to baseline; did not grow).
- `eslint` on all 9 changed files: **exit 0**.

## Work performed

### Step 1 — INV-224 item 1: Thread organization rounding mode into project time pricing

1. **Failing-first tests written before production edits:**
   - Added `calculateTimeAmount money rounding modes` cases in `apps/billing-api/src/modules/projects/__tests__/projects.pricing.test.ts` covering hourly and daily calculations under `half-up`, `half-even`, and `truncate` (e.g., hourly `30m @ 101n/hr = 50.5` -> `51n` / `50n` / `50n`, hourly `30m @ 103n/hr = 51.5` -> `52n` / `52n` / `51n`, hourly `1m @ 59n/hr` -> `0n` truncate, daily `240m @ 333n/day = 166.5` -> `167n` / `166n` / `166n`, daily `240m @ 335n/day = 167.5` -> `168n` / `167n`, and daily `120m @ 1000n/day = 0.5 half-days` -> `0n` under `half-even` and `truncate`).
   - Added `@/modules/module-state` mock and `organization rounding mode (rule 5)` tests in `apps/billing-api/src/modules/projects/__tests__/projects.service.test.ts` covering `unbilledTimeSummary`, `createProjectInvoice`, and `projectProfitability` under `half-even` and `truncate`.
   - Ran both test files before editing production code:
     - Command: `eight76 heavy --class test -- pnpm --filter @876/billing-api exec vitest run src/modules/projects/__tests__/projects.pricing.test.ts src/modules/projects/__tests__/projects.service.test.ts --maxWorkers=1`
     - Observed result: **exit 1 — 2 failed files, 18 failed tests, 121 passed**:
       - `projects.pricing.test.ts`: 9 failed (`hourly 50.5 half-even` and `truncate` received `51n` instead of `50n`; `hourly 51.5 truncate` received `52n` instead of `51n`; `hourly 59/60 truncate` received `1n` instead of `0n`; `daily 166.5 half-even` and `truncate` received `167n` instead of `166n`; `daily 167.5 truncate` received `168n` instead of `167n`; `daily 0.5 half-days half-even` and `truncate` received `500n` instead of `0n`).
       - `projects.service.test.ts`: 9 failed (`mocks.resolveRoundingMode` called 0 times across all `unbilledTimeSummary`, `createProjectInvoice`, and `projectProfitability` rounding-mode cases).

2. **Production changes:**
   - `apps/billing-api/src/modules/projects/projects.pricing.ts`: removed `divideRoundHalfUp`, imported `DEFAULT_ROUNDING_MODE`, `roundQuotient`, and `type RoundingMode` from `@876/core/money`, added optional `moneyRoundingMode?: RoundingMode` to `calculateTimeAmount` (keeping existing `roundingMode?: TimeRoundingMode` for minute-increment rounding untouched), and replaced all three `divideRoundHalfUp` calls (hourly amount, daily half-day count, daily amount) with `roundQuotient(..., moneyRoundingMode)`.
   - `apps/billing-api/src/modules/projects/projects.service.ts`: imported `resolveRoundingMode` from `@/modules/module-state` (using the module barrel to respect `module-boundary`), resolved `moneyRoundingMode = resolveRoundingMode(tenantId)` alongside `repository.listTimeBillings` in `unbilledTimeSummary`, `createProjectInvoice`, and `projectProfitability`, and passed `moneyRoundingMode` to all four `calculateTimeAmount` call sites.

### Step 2 — INV-224 item 2: Consolidate `allocateDiscount` onto `allocateDocumentDiscount`

- `apps/billing-api/src/modules/billing-engine/calculations.ts`: replaced the duplicate last-line-remainder implementation in `allocateDiscount` with direct delegation to `allocateDocumentDiscount` from `@876/core/money` (matching `apps/billing-api/src/modules/subscriptions/repositories/calculations.ts`).
- `apps/billing-api/src/modules/billing-engine/__tests__/calculations.test.ts`: updated the pinned expectation for `allocateDiscount(101n, [100n, 200n, 300n])` from `[16n, 33n, 52n]` to `[17n, 34n, 50n]` with a comment explaining the largest-remainder change (floors `[16n, 33n, 50n]` leave `2n`; remainders `500/600` and `400/600` receive `+1n`), and added an assertion for trailing zero-amount lines (`allocateDiscount(100n, [100n, 100n, 100n, 0n]) -> [34n, 33n, 33n, 0n]`).
- `apps/billing-api/src/modules/billing-engine/__tests__/python-financial-parity.test.ts`: kept the frozen JSON fixture file untouched and updated the test assertion to `{ ...pythonFixture, allocation: [17, 34, 50] }` with an explanatory comment documenting the deliberate departure from legacy Python's last-line-remainder allocation (`[16, 33, 52]`) under agreed rules 4 and 5. No tests were deleted or skipped.

### Step 3 — INV-223: Fix the Invoice session import guard for `NumberFormat`

- `packages/invoice/src/types.ts`: re-exported `export type { NumberFormat } from '@876/core/money'`.
- `packages/invoice/src/session/resources/currencies.ts`: replaced `import type { NumberFormat } from '@876/core/money'` with `NumberFormat` imported via the existing type-only import from `'../../types'`.
- `packages/invoice/src/session/import-guard.test.ts`: untouched (`@876/core/money` was not added to the guard's allowlist).

## Changes

| File | Summary |
| --- | --- |
| `apps/billing-api/src/modules/projects/projects.pricing.ts` | Replaced `divideRoundHalfUp` with `roundQuotient` from `@876/core/money`; added `moneyRoundingMode?: RoundingMode` to `calculateTimeAmount`. |
| `apps/billing-api/src/modules/projects/projects.service.ts` | Imported `resolveRoundingMode` from `@/modules/module-state` and threaded it through `unbilledTimeSummary`, `createProjectInvoice`, and `projectProfitability`. |
| `apps/billing-api/src/modules/projects/__tests__/projects.pricing.test.ts` | Added `half-up`, `half-even`, and `truncate` tests for hourly and daily `calculateTimeAmount`. |
| `apps/billing-api/src/modules/projects/__tests__/projects.service.test.ts` | Mocked `@/modules/module-state` (`resolveRoundingMode`) and added tests verifying `unbilledTimeSummary`, `createProjectInvoice`, and `projectProfitability` apply `half-even` and `truncate`. |
| `apps/billing-api/src/modules/billing-engine/calculations.ts` | Delegated `allocateDiscount` to `allocateDocumentDiscount` from `@876/core/money`. |
| `apps/billing-api/src/modules/billing-engine/__tests__/calculations.test.ts` | Updated `allocateDiscount(101n, [100n, 200n, 300n])` expectation to `[17n, 34n, 50n]` with explanatory comment and added trailing-zero-line assertion. |
| `apps/billing-api/src/modules/billing-engine/__tests__/python-financial-parity.test.ts` | Updated expected `allocation` to `[17, 34, 50]` with explanatory comment while preserving the frozen fixture for all other checks. |
| `packages/invoice/src/types.ts` | Re-exported `type { NumberFormat }` from `@876/core/money`. |
| `packages/invoice/src/session/resources/currencies.ts` | Imported `type NumberFormat` from `'../../types'` instead of `'@876/core/money'`. |

## How it works now

- Project time pricing (`calculateTimeAmount`) uses `@876/core/money`'s `roundQuotient` with `DEFAULT_ROUNDING_MODE` (`'half-up'`) by default, and `projects.service.ts` resolves each organization's `general.rounding-mode` via `resolveRoundingMode(tenantId)` and passes it into every unbilled summary, invoice-from-time, and profitability calculation. Time-increment rounding (`roundingMode?: TimeRoundingMode`) remains separate from money rounding (`moneyRoundingMode?: RoundingMode`).
- `billing-engine/calculations.ts:allocateDiscount` delegates directly to `@876/core/money:allocateDocumentDiscount` (largest-remainder method), leaving no duplicate discount-allocation logic in `billing-engine`.
- `packages/invoice/src/session/resources/currencies.ts` imports `NumberFormat` as a type-only import from `packages/invoice/src/types.ts`, keeping `src/session` compliant with `src/session/import-guard.test.ts` without widening the guard's allowlist.

## Verification

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| Failing-first test (before production edits) | `eight76 heavy --class test -- pnpm --filter @876/billing-api exec vitest run src/modules/projects/__tests__/projects.pricing.test.ts src/modules/projects/__tests__/projects.service.test.ts --maxWorkers=1` | Exit 1 (`2 failed (2)`: `18 failed \| 121 passed (139)`) | Observed |
| `@876/billing-api` projects, billing-engine, and `src/test` | `eight76 heavy --class test -- pnpm --filter @876/billing-api exec vitest run src/modules/projects src/modules/billing-engine src/test --maxWorkers=1` | Exit 0 (`19 passed (19)`, `329 passed (329)`, 51.21s) | Observed |
| `@876/invoice` full test suite | `eight76 heavy --class test -- pnpm --filter @876/invoice exec vitest run --maxWorkers=1` | Exit 0 (`162 passed (162)`, `1490 passed (1490)`, 367.41s) | Observed |
| `@876/invoice` typecheck | `eight76 heavy --class check -- pnpm --filter @876/invoice typecheck` | Exit 0 (`tsc --noEmit`) | Observed |
| `@876/billing-api` typecheck | `eight76 heavy --class check -- env NODE_OPTIONS=--max-old-space-size=6144 pnpm --filter @876/billing-api typecheck` | Exit 0 (`prisma generate` + `tsc --noEmit`) | Observed |
| `@876/billing-api` boundaries | `eight76 heavy --class check -- pnpm --filter @876/billing-api boundaries` | Exit 158 (`158 dependency violations (158 errors, 0 warnings). 1588 modules, 5975 dependencies cruised.` — matches baseline 158, unchanged) | Observed |
| ESLint on changed files only | `pnpm --filter @876/billing-api exec eslint src/modules/projects/projects.pricing.ts src/modules/projects/projects.service.ts src/modules/projects/__tests__/projects.pricing.test.ts src/modules/projects/__tests__/projects.service.test.ts src/modules/billing-engine/calculations.ts src/modules/billing-engine/__tests__/calculations.test.ts src/modules/billing-engine/__tests__/python-financial-parity.test.ts && pnpm --filter @876/invoice exec eslint src/types.ts src/session/resources/currencies.ts` | Exit 0 (no lint errors or warnings) | Observed |

## Decisions taken and deviations

- Named the new `calculateTimeAmount` option `moneyRoundingMode?: RoundingMode` because `input.roundingMode` already exists for billable-minute increment rounding (`TimeRoundingMode = 'up' | 'down' | 'nearest'`).
- Delegated `billing-engine/calculations.ts:allocateDiscount` to `allocateDocumentDiscount` rather than removing the export, matching `subscriptions/repositories/calculations.ts` and keeping both existing test suites exercising the export directly.
- Kept `apps/billing-api/src/modules/billing-engine/__fixtures__/python-financial-parity.json` unchanged as the historical Python snapshot and overrode only `allocation: [17, 34, 50]` with a comment in `python-financial-parity.test.ts`.
- Imported `resolveRoundingMode` from `@/modules/module-state` (its public barrel) rather than `@/modules/module-state/transaction-preferences` so the `module-boundary` rule stayed at its 158 baseline.
- `packages/invoice/src/session/resources/currencies.ts` is the actual path of the currencies session resource referenced in the instructions as `packages/invoice/src/resources/currencies.ts`; `packages/invoice/src/types.ts` is the `packages/invoice/src/types` module allowed by `import-guard.test.ts`.

## Notes for the orchestrator

- `projects_read(resource: "issue", refs: ["INV-224", "INV-223"], view: "detail")` returned `not found` under the delegated credential; all requirements were fulfilled from `/root/projects/876-projects/plans/software-understanding/references/launch/fix-inv-223-224.md` and the codebase.
- `docs.check` was not called because the instructions forbid MCP writes other than session updates and the execution report, and `projects_describe` lists `docs.check` as a write workflow.
- Working tree has only the 9 changed files in `/root/projects/876`; no commits, pushes, branch switches, stashes, or resets were performed.

## Not done

- Nothing remaining in scope. Ready for orchestrator review and commit.
