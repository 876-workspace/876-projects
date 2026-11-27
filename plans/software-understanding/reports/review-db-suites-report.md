Verdict: APPROVED AFTER FIXES (initial audit: REQUEST CHANGES — 2 Blockers and 3 Should-fixes resolved with failing-first tests; 3 Nits noted)

# Review of the Database Suite Fixes (PROJ-171, PROJ-172)

## Outcome

Reviewed all 10 uncommitted files named in `plans/software-understanding/reports/fix-db-suites-report.md` against `plans/software-understanding/references/launch/fix-db-suites.md`, git history, callers, tenant scoping, usage totals, and test integrity, leaving all Phase 11 access/route files untouched.

- All 11 failure classifications in `fix-db-suites-report.md` were confirmed accurate (Items 1–2 code bugs; Items 3–11 stale test bugs), and no tests were deleted, skipped, or loosened.
- The audit uncovered **2 Blockers** (`B1`, `B2`), **3 Should-fixes** (`S1`–`S3`), and **3 Nits** (`N1`–`N3`) in the uncommitted fixes.
- Every Blocker and Should-fix was paired with a test that failed before the fix, fixed, and verified across targeted unit tests, scoped ESLint, and all three clean-database suites (`test:delivery-db`, `test:issues-db`, `test:projects-db`) through `eight76 heavy` on `127.0.0.1:55438` with zero failures and zero skipped tests.

## Work performed

1. Inspected `git diff` across all 10 files listed in `reports/fix-db-suites-report.md` (`delivery.usage.ts`, `delivery.repository.ts`, `delivery.usage.test.ts`, `delivery.model-guidance.integration.test.ts`, `delivery.publication-refresh.integration.test.ts`, `delivery.reports.integration.test.ts`, `backfill-execution-reports.ts`, `issue-filter.integration.test.ts`, `project-p4-fixes.integration.test.ts`, `linear-import-goals.integration.test.ts`) and confirmed Phase 11's concurrent hunk in `delivery.usage.ts` (lines 554–695, `readableProjectIds` scoping) and all Phase 11 access/route files were left untouched.
2. Verified each of the 11 failure classifications against the originating commits and production owners:
   - **Item 1 (`ai-catalog.integrity.integration.test.ts` — Code bug):** Confirmed `recomputeExecutionUsage` spread `cacheWriteTokens` into `upsertExecutionUsage` (which lacked `cacheReads` and spread `...update` directly into Prisma) and `recordClientUsage` clobbered omitted fields on partial updates. Identified `B1`, `B2`, and `S1` in the fix.
   - **Item 2 (`delivery.foundation.integration.test.ts` — Code bug):** Confirmed `bindExecutionRuntime`'s allowlist of the 12 immutable binding columns fixes the `accountRef` false-conflict regression for all callers (`delivery.runtime-service.ts`). Identified `S2` (missing `tenantId` predicate on secondary queries/writes).
   - **Items 3–5 (`delivery.model-guidance.integration.test.ts`, `delivery.publication-refresh.integration.test.ts` — Test bug):** Verified via `git show d5188a71` that commit `d5188a71` accidentally find-and-replaced `'brief_context'` in the three DB exposure assertions while `delivery.context-service.ts:1995` and `delivery.brief-context.test.ts:432,469` intentionally persist `'brief_context'`.
   - **Item 6 (`delivery.reports.integration.test.ts`, `backfill-execution-reports.ts` — Test bug):** Verified stale `src/server/scripts/...` path left over from API extraction (`6b2bdbf2`).
   - **Items 7–8 (`delivery.reports.integration.test.ts` — Test bug):** Verified via `git show 52ae4ded` that `createExecutionReport` intentionally appends `withDocumentationSection` to `implementation` reports omitting a documentation heading when the Software/Docs module is enabled. Exact equality assertions were kept (not loosened).
   - **Item 9 (`issue-filter.integration.test.ts` — Test bug):** Verified via `git show 9d05f846` and `5f507359` that `tenants.ensure(org, { onboarding: true })` is the real onboarding service entry point for work-item types and workflow states.
   - **Item 10 (`project-p4-fixes.integration.test.ts` — Test bug):** Confirmed `{ onboarding: true }` and `docsReadiness` (`52ae4ded`, `sdk/src/docs-readiness.ts:23-28`) require published content (`publishedRevisionId !== null`). Identified `S3` (260 dangling `publishedRevisionId` values with no backing `DocsRevision` rows).
   - **Item 11 (`linear-import-goals.integration.test.ts` — Test bug):** Verified via `git show c342efc2` that Linear CSV now maps `Team` to an active 876 Team and `Project` to an 876 Project by name, and `issues.service.ts:755` requires the Team to be attached to the Project. Confirmed seeds go through real services (`tenants.ensure`, `teamsService.create`, `projectsService.create`, `teamsService.attachProjectTeam`).
3. Audited every Prisma read/write in `delivery.usage.ts` and the modified functions in `delivery.repository.ts` for tenant scoping and rollup total correctness (`selectObservations` exclusion of `client-report` when direct sources exist, `cacheReads`/`cacheWrites` mapping, Decimal precision, and `reportedCurrency` lifecycle).
4. Added failing-first tests for `B1`, `B2`, `S1`, `S2`, and `S3`, observed every test fail on the unfixed code, implemented the fixes, and re-verified with targeted unit tests, scoped ESLint, and all three clean-DB suites via `eight76 heavy`.

## Findings

### Blockers

1. **B1 — Non-atomic read-modify-write & concurrent `P2002`/lost-update race in `recordClientUsage`, plus a mock-driven `findMany` + `.find(...)` workaround** (`apps/api/src/modules/delivery/delivery.usage.ts:373-411` prior to fix)
   - **Failure scenario:** Two concurrent `createExecution` retries or `updateExecution` calls carrying disjoint partial usage payloads (for example, `{ inputTokens: 1000, reportedCost: 0.12345678, reportedCurrency: 'EUR' }` and `{ outputTokens: 350 }`) both read `existingRows` outside `prisma.$transaction`, then ran `deleteMany` + `createMany` without a row lock or `skipDuplicates`, followed by an unserialized `recomputeExecutionUsage`. Under PostgreSQL `READ COMMITTED`, concurrent calls on the same `(tenantId, 'client-report', 'client:<executionId>')` crashed with `P2002` (`Unique constraint failed on the fields: (tenant_id, source, source_event_id)`) or dropped each other's fields and produced stale `ExecutionUsage` rollups. Additionally, `findMany` + `.find((row) => row.source === 'client-report')` existed only to filter out the `'live-event'` row returned by `delivery.usage.test.ts`'s default mock.

2. **B2 — `recordClientUsage` silently dropped `usage.cacheReads`** (`apps/api/src/modules/delivery/delivery.usage.ts:381-383` prior to fix)
   - **Failure scenario:** `ExecutionUsageInput` (`sdk/src/ai-execution-runtime.ts:183`) accepts `cacheReads`, and `recomputeExecutionUsage` maps `totals.cachedInputTokens` to both `ExecutionUsage.cachedInputTokens` and `ExecutionUsage.cacheReads`. Because `recordClientUsage` only read `usage.cachedInputTokens`, any caller reporting `{ inputTokens: 1000, cacheReads: 400, outputTokens: 100 }` via `createExecution` or `updateExecution` silently recorded `cachedInputTokens: 0` and `cacheReads: 0`, and `observationCost` overbilled those 400 cached tokens at `inputPerMillion` instead of `cachedInputPerMillion`.

### Should fix

3. **S1 — `recomputeExecutionUsage` overwrote non-USD `reportedCurrency` with `'USD'` on partial updates and left stale `reportedCurrency` when `reportedCost` became `null`** (`apps/api/src/modules/delivery/delivery.usage.ts:245-246`, `apps/api/src/modules/delivery/delivery.repository.ts:3618,3655` prior to fix)
   - **Failure scenario:** (a) After recording `{ inputTokens: 1000, reportedCost: 1.25, reportedCurrency: 'EUR' }`, a partial update `{ outputTokens: 350 }` preserved `reportedCost: 1.25` and passed `reportedCurrency: undefined` into `recomputeExecutionUsage`, where `extra.reportedCurrency ?? (reportedCost !== null ? 'USD' : undefined)` coerced the stored currency from `'EUR'` to `'USD'`. (b) When a direct `live-event` observation later superseded the `client-report` without a `reportedCost`, `reportedCost` became `null` while `reportedCurrency: undefined` left `'EUR'` stale on `projects_execution_usage`.

4. **S2 — Missing `tenantId` predicate on secondary queries/writes in `bindExecutionRuntime` and `recordLimitSnapshots`** (`apps/api/src/modules/delivery/delivery.repository.ts:2557,2587,2602,2623`, `apps/api/src/modules/delivery/delivery.usage.ts:455` prior to fix)
   - **Failure scenario:** After the initial tenant-scoped lookup, `bindExecutionRuntime` queried/updated `executionRuntimeBinding` by `{ executionId }` instead of `{ tenantId_executionId: { tenantId, executionId } }` and updated `executionLaunchProvenance` without `tenantId`. Similarly, `recordLimitSnapshots` ran `agentLimitSnapshot.updateMany` with `{ id: existing.id, observedAt }` instead of including `tenantId` (unlike its `P2002` branch). Any refactor omitting the preliminary lookup would read or mutate across tenant boundaries.

5. **S3 — `project-p4-fixes.integration.test.ts` seeded 260 dangling `publishedRevisionId` values with no backing `DocsRevision` rows** (`apps/api/src/modules/projects/__tests__/project-p4-fixes.integration.test.ts:326` prior to fix)
   - **Failure scenario:** Bulk-seeded `DocsPage` rows set `publishedRevisionId: generateId('docsRevision')` with zero corresponding `DocsRevision` records (`state: 'published'`), leaving orphaned revision references in `projects_docs_pages` while `getProjectDocsReadiness` queries `page.revisions`. Any foreign key or published-revision existence check would break the fixture.

### Nits

6. **N1 — Unscoped test queries in `linear-import-goals.integration.test.ts`** (`apps/api/src/modules/imports/__tests__/linear-import-goals.integration.test.ts:82-90`): Pre-existing verification queries (`prisma.goal.findMany({ where: { projectId } })`, `prisma.issue.findMany({ where: { projectId } })`) omit `tenantId`, and the file does not include a second-organization isolation check.
7. **N2 — `project-p4-fixes.integration.test.ts` `beforeAll` omits `teamAuditEvent` cleanup** (`apps/api/src/modules/projects/__tests__/project-p4-fixes.integration.test.ts:99-100`): Unlike `afterAll:112` and `project-foundations.integration.test.ts:184-192`, `beforeAll` calls `prisma.tenant.deleteMany` without clearing `teamAuditEvent` first (harmless while this file creates teams directly via Prisma rather than `teamsService`).
8. **N3 — Concurrent hunk line-range note**: `apps/api/src/modules/delivery/delivery.usage.ts` carries Phase 11 review's `readableProjectIds` scoping hunk (now lines `554-695`); left untouched per brief instructions.

## Fixes

- **B1 (`apps/api/src/modules/delivery/delivery.usage.ts:73-96, 150-163, 183-274, 382-442`; `apps/api/src/modules/delivery/delivery.repository.ts:3620-3680`):**
  - **Failing-first tests:** Added real-PostgreSQL concurrency test `serializes concurrent partial client usage updates without P2002, lost fields, currency drift or cross-tenant writes` in `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.integrity.integration.test.ts:936-1030` (failed before fix with `PrismaClientKnownRequestError` `P2002` on `(tenant_id, source, source_event_id)` at `delivery.usage.ts:406`) and updated `apps/api/src/modules/delivery/delivery.usage.test.ts:334-370` to assert `FOR UPDATE` locking and `findFirst` (failed before fix with `m.queryRaw` called `0` times).
  - **Fix:** Validate `usage` and build base observation metadata via `buildObservationRows` outside the lock, then execute an interactive `prisma.$transaction(async (tx) => ...)` locking `projects_executions` with `SELECT id FROM projects_executions WHERE tenant_id = $1 AND id = $2 FOR UPDATE`, reading `existing` via `tx.usageObservation.findFirst({ where: { tenantId, executionId, source: 'client-report' } })`, merging omitted fields (preserving exact `Prisma.Decimal` `reportedCost`), replacing the observation, and running `recomputeExecutionUsage(..., tx)` (with `db`-threaded pricing and `upsertExecutionUsage`) inside the same transaction.
- **B2 (`apps/api/src/modules/delivery/delivery.usage.ts:389-424`):**
  - **Failing-first tests:** Added unit test `records cacheReads when cachedInputTokens is omitted` in `apps/api/src/modules/delivery/delivery.usage.test.ts:372-399` and verified `cacheReads: 200` in the PostgreSQL integration test above (failed before fix).
  - **Fix:** Resolve `const cachedReadsInput = usage.cachedInputTokens ?? usage.cacheReads` so `cacheReads` is validated, merged into `UsageObservation.cachedInputTokens`, and rolled up into both `ExecutionUsage.cachedInputTokens` and `ExecutionUsage.cacheReads`.
- **S1 (`apps/api/src/modules/delivery/delivery.usage.ts:183-274`; `apps/api/src/modules/delivery/delivery.repository.ts:3633`):**
  - **Failing-first tests:** Added unit assertions in `apps/api/src/modules/delivery/delivery.usage.test.ts:349-369` (`EUR` preserved on partial update) and `401-413` (`clears stale reportedCurrency when direct observations supersede reportedCost with null`, failed before fix with `reportedCurrency: undefined` instead of `null`), plus `reportedCurrency: 'EUR'` in the real-DB concurrency test.
  - **Fix:** Load existing `ExecutionUsage.reportedCurrency` (scoped by `{ tenantId, executionId }`) in `recomputeExecutionUsage`, compute `reportedCost === null ? (extra.reportedCurrency ?? null) : (extra.reportedCurrency ?? existingUsage?.reportedCurrency ?? 'USD')`, and widen `upsertExecutionUsage`'s `reportedCurrency` type to `string | null`.
- **S2 (`apps/api/src/modules/delivery/delivery.repository.ts:2557-2639`; `apps/api/src/modules/delivery/delivery.usage.ts:483-491`):**
  - **Failing-first tests:** Added `bindExecutionRuntime` test in `apps/api/src/modules/delivery/__tests__/delivery.runtime-repository.test.ts:147-249` (failed before fix because `findUnique`, `update`, and `executionLaunchProvenance.updateMany` lacked `tenantId`) and strengthened `recordLimitSnapshots` assertions in `apps/api/src/modules/delivery/delivery.usage.test.ts:451,495` to require `tenantId: 't1'` (both failed before fix).
  - **Fix:** Switched `bindExecutionRuntime` lookups/updates to `tenantId_executionId: { tenantId: params.tenantId, executionId: execution.id }`, added `tenantId: params.tenantId` to `executionLaunchProvenance.updateMany`, and added `tenantId` to `agentLimitSnapshot.updateMany` in `recordLimitSnapshots`.
- **S3 (`apps/api/src/modules/projects/__tests__/project-p4-fixes.integration.test.ts:317-357`):**
  - **Failing-first test:** Added `expect(await prisma.docsRevision.count({ where: { tenantId, projectId: project, state: 'published' } })).toBe(260)` in `docs readiness counts > does not derive counts from capped rows` (failed before fix: received `0`, expected `260`).
  - **Fix:** Paired the 260 `DocsPage` rows with 260 matching `state: 'published'` `DocsRevision` rows in `prisma.docsRevision.createMany`.

## Changes

Files edited during this review-and-fix pass (no Phase 11 access/route files touched):

- `apps/api/src/modules/delivery/delivery.usage.ts`
- `apps/api/src/modules/delivery/delivery.repository.ts`
- `apps/api/src/modules/delivery/delivery.usage.test.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.runtime-repository.test.ts`
- `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.integrity.integration.test.ts`
- `apps/api/src/modules/projects/__tests__/project-p4-fixes.integration.test.ts`
- `plans/software-understanding/reports/review-db-suites-report.md` (this report)

## How it works now

- `recordClientUsage` pre-validates partial usage (including `cacheReads` as a fallback for `cachedInputTokens`), resolves observation metadata outside the lock, and runs read-merge-replace-rollup inside a single `FOR UPDATE` transaction on `projects_executions(tenant_id, id)` using `findFirst` instead of `findMany`, preventing concurrent `P2002` crashes, lost field updates, and stale rollups.
- `recomputeExecutionUsage` preserves existing non-USD `reportedCurrency` on partial updates, defaults to `'USD'` only when `reportedCost !== null` and no prior currency exists, and clears `reportedCurrency` to `null` when `reportedCost` becomes `null` without an explicit currency.
- Every secondary read/write in `bindExecutionRuntime` and `recordLimitSnapshots` explicitly scopes `where` by `tenantId`.
- `project-p4-fixes.integration.test.ts` seeds matching published `DocsRevision` rows for all 260 published `DocsPage` fixtures.

## Verification

### Failing-first tests (before fixes)

| Check | Command | Result | Observed |
|---|---|---|---|
| Unit tests (B1, B2, S1, S2) | `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.usage.test.ts src/modules/delivery/__tests__/delivery.runtime-repository.test.ts` | Exit `1` | `delivery.usage.test.ts`: 5 failed (B1 `queryRaw`, B2 `cacheReads`, S1 `reportedCurrency`, S2 `tenantId` x2); `delivery.runtime-repository.test.ts`: 1 failed (S2 `tenantId_executionId`) |
| DB concurrency test (B1/B2/S1) | `eight76 heavy --class test --key projects:review-db-b1-before -- env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID pnpm --filter @876/projects-api exec vitest run --config vitest.delivery-db.config.ts --maxWorkers=1 -t "serializes concurrent partial client usage updates" src/modules/ai-catalog/__tests__/ai-catalog.integrity.integration.test.ts` | Exit `1` | 1 failed (`P2002` `Unique constraint failed on the fields: (tenant_id, source, source_event_id)` at `delivery.usage.ts:406`) |
| DB docs revision integrity test (S3) | `eight76 heavy --class test --key projects:review-db-s3-before -- env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID pnpm --filter @876/projects-api exec vitest run --config vitest.projects-db.config.ts --maxWorkers=1 -t "does not derive counts from capped rows" src/modules/projects/__tests__/project-p4-fixes.integration.test.ts` | Exit `1` | 1 failed (`AssertionError: expected +0 to be 260`) |

### After fixes

| Check | Command | Result | Observed |
|---|---|---|---|
| Targeted unit tests | `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.usage.test.ts src/modules/delivery/__tests__/delivery.runtime-repository.test.ts src/modules/delivery/__tests__/delivery.accounts.test.ts` | Exit `0` | `Test Files 3 passed (3)`, `Tests 35 passed (35)` (13.20s) |
| Scoped ESLint | `pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs src/modules/delivery/delivery.usage.ts src/modules/delivery/delivery.repository.ts src/modules/delivery/delivery.usage.test.ts src/modules/delivery/__tests__/delivery.runtime-repository.test.ts src/modules/ai-catalog/__tests__/ai-catalog.integrity.integration.test.ts src/modules/projects/__tests__/project-p4-fixes.integration.test.ts` | Exit `0` | `0 errors` (2 pre-existing warnings on untouched lines `_rawModel` and `_name`) |
| `test:issues-db` | `eight76 heavy --class test --key projects:review-db-issues-2 -- env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID pnpm --filter @876/projects-api test:issues-db --maxWorkers=1` | Exit `0` | `Test Files 4 passed (4)`, `Tests 22 passed (22)` (33.64s) |
| `test:projects-db` | `eight76 heavy --class test --key projects:review-db-projects-3 -- env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID pnpm --filter @876/projects-api test:projects-db --maxWorkers=1` | Exit `0` | `Test Files 9 passed (9)`, `Tests 49 passed (49)` (63.54s) |
| `test:delivery-db` | `eight76 heavy --class test --key projects:review-db-delivery-4 -- env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID pnpm --filter @876/projects-api test:delivery-db --maxWorkers=1` | Exit `0` | `Test Files 21 passed (21)`, `Tests 183 passed (183)` (184.41s) |

*Note on earlier `test:delivery-db` attempts:* Two earlier runs encountered `eight76 heavy` lease drops (`Operation lease or daemon connection lost; stopping command.`, exit 75) and one transient 5000ms default Vitest timeout (`5237ms`) on `ai-catalog.integrity.integration.test.ts > persists all provider controls under concurrent seed invocations` during a host CPU spike (`load average: 9.7–11.4`). Once host load subsided, both the standalone file (`16 passed (16)`) and the full `test:delivery-db` suite (`21 passed (21)`, `183 passed (183)`) passed cleanly.

## Not done

- No commits, pushes, branch switches, stashes, resets, `.env` edits, database migrations/resets, or MCP record writes were performed (per worker constraints).
- Full `apps/api` `tsc --noEmit` was not run (branch carries pre-existing typecheck debt tracked in PROJ-162; all modified files were verified by Vitest transform/execution and ESLint).
- Nits `N1` and `N2` were documented without speculative test churn outside the review findings.

## Notes for the orchestrator

- `apps/api/src/modules/delivery/delivery.usage.ts` still contains both our usage fixes (lines `73-96`, `150-163`, `183-274`, `382-442`, `483-491`) and Phase 11 review's disjoint `readableProjectIds` scoping hunk (lines `554-695`). Keep both hunks when staging/committing.
- All three DB suites now pass cleanly against the isolated `127.0.0.1:55438` databases (`delivery_test`: 21 files / 183 tests; `issues_foundation_test`: 4 files / 22 tests; `projects_foundation_test`: 9 files / 49 tests).

Reported to 876 via `execution.report` (status `final`, result `completed`) and closed with `projects_session end`.
