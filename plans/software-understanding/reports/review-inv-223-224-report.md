Verdict: NEEDS FIXES (0 Blockers, 2 Should fix, 4 Nits) — commit `5d88bce79` is sound on Billing API project time rounding, tenancy, `allocateDiscount`, and the `NumberFormat` type re-export, with two Should-fix gaps patched and verified against `5d88bce79` at `/root/backups/876-inv-223-224-review-fixes.patch`.

# Review: INV-224 and INV-223 (rounding setting in project time pricing; import guard)

Reviewed commit: `5d88bce79356f775458f0a6e279030d7fc56a1ce` (parent `d9d4247e2e5092496653634684f187e284d864bc`) on branch `feature/invoice-agreed-rules` in `/root/projects/876`. The `/root/projects/876` checkout was not modified; verification and patch generation ran in a temporary detached worktree (`/tmp/inv-review`) that was removed afterwards.

## Outcome

Audited all 9 files in `5d88bce79` plus all callers across `/root/projects/876` against the five review criteria (Money, Tenancy, INV-223 import guard, Tests, Code quality and scope). Found **0 Blockers**, **2 Should fix** findings (**SF-1**, **SF-2**), and **4 Nits** (**N-1** through **N-4**). Both Should-fix findings were fixed with failing-first tests in `/root/backups/876-inv-223-224-review-fixes.patch` and verified cleanly with `git apply --check`, Vitest, ESLint, and TypeScript.

## Findings

### Blockers

None.

### Should fix

#### SF-1: Invoice-from-time wizard preview still duplicates `divideRoundHalfUp` and ignores `general.rounding-mode` (INV-224, Money / Duplicate helper) — **Patched**
- **Location:**
  - `apps/invoice/src/app/(app)/time-tracking/projects/[id]/_lib/project-pricing.ts:55-57` and `:128-139`
  - `apps/invoice/src/app/(app)/time-tracking/projects/[id]/_components/billing-project-detail-data.tsx:103-179`
- **Issue:** `project-pricing.ts` still defines a private `divideRoundHalfUp(numerator, denominator)` helper (the last remaining `divideRoundHalfUp` in the repository) and hardcodes half-up in `previewUnbilledEntryPricing` for both hourly and daily time billing previews. On the project `Invoices` tab (`BillingProjectDetailData`), `UnbilledTimePanel` displays Billing API's `unbilledTimeSummary` (which now applies the organization's `general.rounding-mode`), while the `InvoiceFromTimeWizard` immediately below it renders per-entry amounts from `previewUnbilledEntryPricing` without reading or passing `general.rounding-mode`.
- **Failure scenario:** An organization configures `general.rounding-mode = 'half-even'` (or `'truncate'`). A project has an hourly bill rate of `101` minor units/hr (`US$1.01/hr`) and one unbilled 30-minute entry (exact `50.5` minor units), or a daily bill rate of `333` minor units/day (`US$3.33/day`) with 240 minutes (exact `166.5` minor units). `UnbilledTimePanel` shows `US$0.50` / `US$1.66`, the wizard review step directly underneath shows `US$0.51` / `US$1.67`, and clicking "Create invoice" creates an invoice for `US$0.50` / `US$1.66` — contradicting the preview on the same screen and violating agreed rule 5.

#### SF-2: `packages/invoice/src/session/import-guard.test.ts` permits import-path bypasses (INV-223, Import guard) — **Patched**
- **Location:** `packages/invoice/src/session/import-guard.test.ts:18-37` and `:55-99`
- **Issue:** While `5d88bce79` properly fixed `resources/currencies.ts` via a type-only re-export from `packages/invoice/src/types.ts` without widening the guard's allowlist, the guard test itself has three bypass holes and no negative self-tests:
  1. `files()` only scans `.ts` files (`entry.name.endsWith('.ts')`), ignoring `.tsx`, `.mts`, `.cts`, `.js`, `.mjs`, and `.cjs` even though `packages/invoice/tsconfig.json` includes `src/**/*.tsx` and enables `"allowJs": true` under `"moduleResolution": "bundler"`.
  2. `files()` skips `*.test.ts` / `*.spec.ts`, while `allowed()` allows any relative import under `src/session/` — including production files importing `./something.test` or `./something.spec.ts`.
  3. The AST visitor ignores `ts.isImportEqualsDeclaration` (`import money = require('@876/core/money')`).
- **Failure scenario:** Placing `import { roundQuotient } from '@876/core/money'` in `packages/invoice/src/session/resources/helper.tsx` (or `.js` / `.mts`) and importing `'./helper'` from `currencies.ts`, or importing a helper from `'./currencies.test'` inside `currencies.ts`, compiles under `tsconfig.json` and passes `import-guard.test.ts` undetected.

### Nits (not patched)

#### N-1: Stale worker report disagrees with commit `5d88bce79` on daily half-day rounding
- **Location:** `/root/projects/876-projects/plans/software-understanding/reports/fix-inv-223-224-report.md:21`, `:26`, `:30`
- **Issue:** The worker's report claims `daily 120m @ 1000n/day = 0.5 half-days -> 0n under half-even and truncate` and states all three `divideRoundHalfUp` calls were replaced with `roundQuotient(..., moneyRoundingMode)`. In reality, commit `5d88bce79` (`apps/billing-api/src/modules/projects/projects.pricing.ts:91-96` and `projects.pricing.test.ts:201-205`) keeps `halfDays` as `'half-up'` (`500n` across all money rounding modes) and applies `moneyRoundingMode` only to the final money amount. The committed code is right; only the earlier report text is stale.

#### N-2: `billing-engine/calculations.ts:allocateDiscount` remains a zero-caller wrapper
- **Location:** `apps/billing-api/src/modules/billing-engine/calculations.ts:42-46`, `apps/billing-api/src/modules/billing-engine/index.ts:4`
- **Issue:** `allocateDiscount` now delegates directly to `allocateDocumentDiscount` and has no production callers (only `calculations.test.ts` and `python-financial-parity.test.ts`). `fix-inv-223-224.md` item 2 explicitly allowed delegating instead of removing it, so it is within task instructions, though `/root/projects/876/AGENTS.md` prefers removing pre-launch aliases outright once those two tests import `allocateDocumentDiscount` directly.

#### N-3: `projects.service.test.ts` tests rounding mode on a single tenant and hourly basis only
- **Location:** `apps/billing-api/src/modules/projects/__tests__/projects.service.test.ts:639-755`
- **Issue:** All 9 new service rounding-mode tests pass the same `TENANT` with `mockResolvedValue(mode)` and test only `HOURLY` projects. `expect(mocks.resolveRoundingMode).toHaveBeenCalledWith(TENANT)` is asserted in every case, and `projects.pricing.test.ts` covers `DAILY` basis, so production behavior is verified; adding a two-organization isolation test and a `DAILY` service test would make regressions harder to miss.

#### N-4: Pre-existing `repository.prisma` access in `projects.service.ts`
- **Location:** `apps/billing-api/src/modules/projects/projects.service.ts:70-249`, `:444`
- **Issue:** `projects.service.ts` accesses `repository.prisma.*` directly in 15 pre-existing CRUD/write-off sites. Commit `5d88bce79` did **not** add any Prisma access outside repositories (`resolveRoundingMode` routes through `module-state.repository.ts`), so this is pre-existing and out of scope for INV-224.

## Checklist Audit Summary

1. **Money (Billing API):** Verified. All money values in `projects.pricing.ts`, `projects.service.ts`, and `billing-engine/calculations.ts` remain `bigint` minor units. `roundQuotient` is applied once per money amount: hourly computes `roundQuotient(billableMinutes * rateMinor, 60n, moneyRoundingMode)`; daily computes `halfDays = roundQuotient(billableMinutes * 2n, BigInt(hoursPerDayMinutes), 'half-up')` (time quantity) and then `roundQuotient(halfDays * rateMinor, 2n, moneyRoundingMode)` once. Under `half-up`, `roundQuotient(n, d, 'half-up')` equals `(n + d / 2n) / d` for every `n >= 0n` and positive `d > 0n` (even and odd), preserving all prior `half-up` results identically. Default stays `DEFAULT_ROUNDING_MODE` (`'half-up'`). Every `calculateTimeAmount` caller in `apps/billing-api` (`unbilledTimeSummary`, `createProjectInvoice`, `projectProfitability` for both `labourCost` and `unbilledWip`) threads `resolveRoundingMode(tenantId)`. `createProjectInvoice` sums exact `bigint` allocations into line `unitAmount` with `quantity: '1'`, so `createInvoiceInTransaction` does not double-round. No reporting/export modules compute project time amounts. One duplicate UI preview (`apps/invoice/.../project-pricing.ts`) was missed and is fixed in **SF-1**.
2. **Tenancy:** Verified. `unbilledTimeSummary`, `createProjectInvoice`, and `projectProfitability` each call `resolveRoundingMode(tenantId)` with the same `tenantId` used to query `BillingProject` and `BillingTimeBilling` (which share composite FK `(tenantId, projectId)`). Both tenant routes and `/integrations/organizations/:organizationId/...` routes bind `getPrincipal(req).tenantId` to the authorized organization's tenant. `retrieveRoundingModeRow(tenantId)` filters strictly by `tenantId`.
3. **INV-223 import guard:** `packages/invoice/src/types.ts` adds `export type { NumberFormat } from '@876/core/money'` (type-only, matching existing `export type * from '@876/billing'`), and `packages/invoice/src/session/resources/currencies.ts` imports `type NumberFormat` from `'../../types'`. `@876/core/money` was not added to the guard's allowlist, and `src/session` emits zero runtime imports of `src/types.ts` or `@876/core/money`. Three bypass paths in `import-guard.test.ts` itself are closed in **SF-2**.
4. **Tests:** Verified. No tests were deleted, skipped, or loosened. Mocks in `projects.service.test.ts` match real signatures (`resolveRoundingMode(tenantId): Promise<RoundingMode>`, returning lowercase `'half-up' | 'half-even' | 'truncate'`; `createInvoiceInTransaction(tenantId, body, tx)`). `calculations.test.ts` and `python-financial-parity.test.ts` update only the pinned `allocateDiscount` expectation from `[16, 33, 52]` to largest-remainder `[17, 34, 50]` with explanatory comments and add a trailing-zero-line assertion. No new Prisma calls were added outside repositories.
5. **Code quality and scope:** `5d88bce79` stays tightly scoped to INV-224 and INV-223 across 9 files, with no dead code introduced (aside from pre-existing N-2/N-4 and the missed UI duplicate in SF-1).

## What the Patch Fixes

Patch file: `/root/backups/876-inv-223-224-review-fixes.patch` (applies cleanly to `5d88bce79` via `git apply --check`).

| Finding | Summary of Fix | Patched Files |
| --- | --- | --- |
| **SF-1** | Deleted private `divideRoundHalfUp` in `project-pricing.ts`; switched `previewUnbilledEntryPricing` to `@876/core/money`'s `roundQuotient` with optional `moneyRoundingMode?: RoundingMode` (default `DEFAULT_ROUNDING_MODE`, keeping daily half-day count `'half-up'`). Threaded `loadDocumentGeneralPreferences(orgId).roundingMode` in `BillingProjectDetailData` (`tab === 'invoices'`). Added unit tests (`project-pricing.test.ts`) and multi-organization integration tests (`billing-project-detail-data.test.tsx`). | `apps/invoice/src/app/(app)/time-tracking/projects/[id]/_lib/project-pricing.ts`, `apps/invoice/src/app/(app)/time-tracking/projects/[id]/_lib/project-pricing.test.ts`, `apps/invoice/src/app/(app)/time-tracking/projects/[id]/_components/billing-project-detail-data.tsx`, `apps/invoice/src/app/(app)/time-tracking/projects/[id]/_components/billing-project-detail-data.test.tsx` |
| **SF-2** | Hardened `import-guard.test.ts` to scan all non-declaration, non-test JS/TS source extensions (`.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.mjs`, `.cjs`), block relative imports targeting `*.test` / `*.spec` files from production session files, and inspect `ts.isImportEqualsDeclaration` (`import x = require(...)`). Added negative/bypass regression tests verifying `@876/core/money`, runtime `../../types`, relative escapes, `.test`/`.spec` imports, `import = require`, and non-`.ts` files are all caught while type-only `../../types` remains allowed. | `packages/invoice/src/session/import-guard.test.ts` |

## Work performed

1. Inspected `5d88bce79` (`git show 5d88bce79`) and its parent `d9d4247e2`, read `fix-inv-223-224.md`, `fix-inv-223-224-report.md`, and `/root/projects/876/AGENTS.md` plus matching finance/time-tracking rules.
2. Grepped the entire repository at `5d88bce79` for `calculateTimeAmount`, `divideRoundHalfUp`, `allocateDiscount`, `allocateDocumentDiscount`, `resolveRoundingMode`, `NumberFormat`, and all `billingTimeBilling`/`billingProject` consumers (including reporting, exports, documents, and `apps/invoice`).
3. Audited `packages/invoice/src/session/import-guard.test.ts`, `packages/invoice/src/types.ts`, and all imports across `packages/invoice/src/session/` for boundary bypasses.
4. Built and verified the patch for **SF-1** and **SF-2** in a temporary detached worktree (`/tmp/inv-review` at `5d88bce79`, reusing read-only `node_modules` links without `pnpm install`), verified failing-first tests before fixes and green tests + ESLint + TypeScript after fixes, exported `/root/backups/876-inv-223-224-review-fixes.patch`, verified `git apply --check`, and removed `/tmp/inv-review`.

## Changes

- Created `/root/backups/876-inv-223-224-review-fixes.patch` (patch against `5d88bce79` fixing **SF-1** and **SF-2** across 5 files; `/root/projects/876` checkout untouched).
- Created `/root/projects/876-projects/plans/software-understanding/reports/review-inv-223-224-report.md`.

## How it works now

- With `5d88bce79` plus `/root/backups/876-inv-223-224-review-fixes.patch` applied:
  - Both Billing API (`projects.pricing.ts` + `projects.service.ts`) and the Invoice app's invoice-from-time wizard preview (`project-pricing.ts` + `billing-project-detail-data.tsx`) compute project time amounts via `@876/core/money`'s `roundQuotient` using the owning organization's `general.rounding-mode` (`half-up` default), keeping daily half-day counts `half-up` and applying money rounding once per amount. No `divideRoundHalfUp` helper remains anywhere in the repository.
  - `packages/invoice/src/session/import-guard.test.ts` enforces the session boundary across all JS/TS extensions, blocks production imports of `.test`/`.spec` files and `import = require(...)`, and explicitly tests both allowed (`import type { ..., NumberFormat } from '../../types'`) and disallowed (`@876/core/money`, runtime `../../types`, relative escapes) paths.

## Verification

All checks ran in temporary worktree `/tmp/inv-review` (at `5d88bce79`) without `pnpm install`, then `/tmp/inv-review` was removed cleanly.

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| SF-2 failing-first (before guard hardening) | `(cd /tmp/inv-review/packages/invoice && ./node_modules/.bin/vitest run src/session/import-guard.test.ts --maxWorkers=1 --config /tmp/inv-review-pkg-vitest.mjs)` | Exit 1 (`2 failed \| 1 passed (3)`: `./currencies.test` allowed; `.tsx`/`.mts`/`.js`/`.mjs` ignored by `files()`) | Observed |
| SF-1 failing-first (final tests against `5d88bce79` prod files) | `(cd /tmp/inv-review/apps/invoice && ./node_modules/.bin/vitest run "src/app/(app)/time-tracking/projects/[id]/_lib/project-pricing.test.ts" "src/app/(app)/time-tracking/projects/[id]/_components/billing-project-detail-data.test.tsx" --maxWorkers=1)` | Exit 1 (`2 failed (2)`: `6 failed \| 9 passed (15)` — 5 rounding-mode failures in `project-pricing.test.ts` + `US$0.50` missing under `half-even` in `billing-project-detail-data.test.tsx`) | Observed |
| SF-1 passing (after fix) | Same command as above | Exit 0 (`2 passed (2)`, `15 passed (15)`) | Observed |
| SF-2 passing (after fix) | `(cd /tmp/inv-review/packages/invoice && ./node_modules/.bin/vitest run src/session/import-guard.test.ts --maxWorkers=1 --config /tmp/inv-review-pkg-vitest.mjs)` | Exit 0 (`1 passed (1)`, `3 passed (3)`) | Observed |
| ESLint on all 5 patched files | `(cd /tmp/inv-review/packages/invoice && ./node_modules/.bin/eslint src/session/import-guard.test.ts)` and `(cd /tmp/inv-review/apps/invoice && ./node_modules/.bin/eslint "src/app/(app)/time-tracking/projects/[id]/_lib/project-pricing.ts" "src/app/(app)/time-tracking/projects/[id]/_lib/project-pricing.test.ts" "src/app/(app)/time-tracking/projects/[id]/_components/billing-project-detail-data.tsx" "src/app/(app)/time-tracking/projects/[id]/_components/billing-project-detail-data.test.tsx")` | Exit 0 (0 errors, 0 warnings) | Observed |
| `@876/invoice` typecheck | `(cd /tmp/inv-review/packages/invoice && ./node_modules/.bin/tsc --noEmit)` | Exit 0 (0 errors) | Observed |
| `@876/invoice-app` typecheck | `eight76 heavy --class check -- env NODE_OPTIONS=--max-old-space-size=6144 /tmp/inv-review/apps/invoice/node_modules/.bin/tsc --noEmit -p /tmp/inv-review/apps/invoice/tsconfig.json` | Exit 2 — 0 errors in all patched files and `time-tracking/`; only 7 pre-existing `Cannot find name 'RouteContext'` errors in unrelated `src/app/api/*requests*` routes because `.next/types` is not generated in a clean worktree | Observed |
| `@876/billing-api` touched unit suites (baseline verification of `5d88bce79`) | `(cd /tmp/inv-review/apps/billing-api && ./node_modules/.bin/vitest run src/modules/projects/__tests__/projects.pricing.test.ts src/modules/projects/__tests__/projects.service.test.ts src/modules/billing-engine/__tests__/calculations.test.ts src/modules/billing-engine/__tests__/python-financial-parity.test.ts --maxWorkers=1)` | Exit 0 (`4 passed (4)`, `147 passed (147)`) | Observed |
| Patch cleanliness | `git -C /tmp/inv-review apply --check /root/backups/876-inv-223-224-review-fixes.patch` | Exit 0 (`PATCH APPLY CHECK OK`) | Observed |
| Cleanup | `git -C /root/projects/876 worktree remove --force /tmp/inv-review && fleet-reap` | Exit 0 (`/tmp/inv-review` removed; no worker leftovers) | Observed |

## Not done

- Full `@876/invoice-app` `next typegen` + full monorepo test suites were not run in the temporary worktree (to avoid `pnpm install` and Next.js build generation in `/tmp/inv-review`); the orchestrator should run `apps/invoice` typecheck (after `next typegen`) and tests after applying `/root/backups/876-inv-223-224-review-fixes.patch` on branch `feature/invoice-agreed-rules`.

Reported to 876 Projects via `execution.report` (status `final`, result `completed`) and `projects_session` `end` for execution `agex_8a167e15bc444a6ba0b219c6d2254240` on Brief `impbrf_b354fc29df384ff6bade5b26f0529b3d`.
