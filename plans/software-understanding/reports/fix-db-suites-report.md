# Database Suites Pass on a Clean Database (PROJ-171, PROJ-172)

## Outcome

All three clean-database integration suites (`test:delivery-db`, `test:issues-db`, and `test:projects-db`) now pass with zero skipped or loosened assertions on the isolated loopback PostgreSQL databases on `127.0.0.1:55438`.

- **`test:delivery-db` (PROJ-172):** 8 failures → **0 failures** (`21 passed (21)` files, `182 passed (182)` tests).
- **`test:issues-db` (PROJ-171):** 2 failures → **0 failures** (`4 passed (4)` files, `22 passed (22)` tests).
- **`test:projects-db` (PROJ-171):** 1 suite setup crash (8 skipped) + 1 test failure → **0 failures** (`9 passed (9)` files, `49 passed (49)` tests).

## Work performed

1. Attempted `projects_read` for Issues `PROJ-171` and `PROJ-172` and `projects_context` (`include: ["docs"]`); the delegated credential did not permit reading those records (`issue.get` returned `not found`; `issue.list` and `docs` returned `The delegated credential cannot perform this operation`). Every failure was observed directly by running all three baseline DB suites through `eight76 heavy` before making any edits.
2. Searched existing owners and git history before editing:
   - `apps/api/prisma/schema/delivery.prisma` (`ExecutionUsage`, `ExecutionRuntimeBinding`) and `apps/api/prisma/schema/docs.prisma` (`DocsPage.publishedRevisionId`)
   - `apps/api/src/modules/delivery/delivery.usage.ts`, `delivery.repository.ts`, `delivery.context-service.ts`, `delivery.report-service.ts`, `delivery.execution-service.ts`
   - `apps/api/src/modules/guidance/guidance.repository.ts` and `guidance.service.ts`
   - `apps/api/src/scripts/backfill-execution-reports.ts`
   - `apps/api/src/modules/tenants/tenants.service.ts` and `tenants.repository.ts`
   - `apps/api/src/modules/issues/issues.service.ts` and `issues.repository.ts`
   - `apps/api/src/modules/projects/project-docs.service.ts`, `sdk/src/docs-readiness.ts`, `apps/api/src/modules/docs/docs.readiness.repository.ts`
   - `apps/api/src/modules/imports/imports.service.ts`, `mappers/linear-csv.ts`, `linear-resolve.ts`, and `apps/api/src/modules/teams/teams.service.ts`
3. Classified every failure as either a production code bug or a stale test bug, fixed production code where code was wrong, updated test setup through real services (`tenants.ensure(..., { onboarding: true })`, `teamsService.create`, `projectsService.create`, `teamsService.attachProjectTeam`) where tests omitted required records, and added unit regression tests for the `delivery.usage.ts` fixes.
4. Verified all three suites after edits through `eight76 heavy` with `--maxWorkers=1` and `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`, plus ESLint and targeted Vitest unit tests on changed files.

## Failure analysis and fixes

### PROJ-172 (`test:delivery-db` — 8 baseline failures)

#### 1. `ai-catalog.integrity.integration.test.ts` — `refines runtime options, preserves bound identity and freezes terminal evidence`
- **Classification:** Code bug.
- **Cause:**
  1. `recomputeExecutionUsage` spread `...totals` (which contains `cacheWriteTokens`) into `repository.upsertExecutionUsage(...)`, and `upsertExecutionUsage` omitted `cacheReads` from its parameter type while spreading `...update` directly into `prisma.executionUsage.upsert`. Because `ExecutionUsage` has `cacheWrites`/`cacheReads` and no `cacheWriteTokens` column, Prisma threw `PrismaClientValidationError: Unknown argument cacheWriteTokens`.
  2. Immediately afterward in the same test, an idempotent `createExecution` retry passes a partial usage update (`{ outputTokens: 350 }`). `recordClientUsage` defaulted omitted fields (`inputTokens`, `reportedCost`, etc.) to `0`/`null` when replacing the `client-report` observation, which would wipe previously reported `inputTokens: 1000` and `reportedCost: 0.12345678`.
- **Fix:**
  - `apps/api/src/modules/delivery/delivery.usage.ts:233-254` — pass explicit `ExecutionUsage` token fields (`inputTokens`, `cachedInputTokens`, `outputTokens`, `reasoningTokens`, `cacheWrites`, `cacheReads`) instead of spreading `...totals`.
  - `apps/api/src/modules/delivery/delivery.usage.ts:369-406` — in `recordClientUsage`, load the existing `client-report` observation and preserve omitted (`undefined`) token counts and exact `Decimal` `reportedCost` on partial updates.
  - `apps/api/src/modules/delivery/delivery.repository.ts:3605-3661` — declare `cacheReads: number` in `upsertExecutionUsage` and explicitly map the `ExecutionUsage` fields into `create` and `update` so unknown properties cannot leak into Prisma.
  - `apps/api/src/modules/delivery/delivery.usage.test.ts:211-221` and `321-345` — added unit regression assertions verifying `cacheWriteTokens` is never sent to `upsertExecutionUsage` and partial client usage updates preserve previously reported fields.

#### 2. `delivery.foundation.integration.test.ts` — `binds a child once under its parent and rejects conflicting retries`
- **Classification:** Code bug.
- **Cause:** `bindExecutionRuntime` stripped runtime-observed columns from `existing` (`ExecutionRuntimeBinding`) before comparing the remaining object via `isDeepStrictEqual` against `{ ...coreBinding, executionId }`. When `accountRef` was added to `ExecutionRuntimeBinding` (populated by `updateProcessRuntime`), it was not stripped, leaving `{ accountRef: null }` in `immutableBinding` and causing every idempotent retry to return `'conflict'` instead of `'bound'`.
- **Fix:** `apps/api/src/modules/delivery/delivery.repository.ts:2563-2582` — explicitly construct `immutableBinding: Record<keyof typeof coreBinding | 'executionId', unknown>` from the 12 immutable binding columns so runtime-observed columns (`accountRef`, `account`, `pid`, `heartbeatAt`, etc.) cannot trigger false conflicts while TypeScript still enforces coverage of every key in `coreBinding`.

#### 3–5. `delivery.model-guidance.integration.test.ts` (2 failures: `#17`, `#18`) and `delivery.publication-refresh.integration.test.ts` (1 failure: `Step 3`)
- **Classification:** Test bug.
- **Cause:** Commit `d5188a71` renamed prose references from the old `brief_context` MCP tool to `projects_context` and accidentally replaced `'brief_context'` in the three database `GuidanceExposure.boundary` assertions. `getBriefContext` (`apps/api/src/modules/delivery/delivery.context-service.ts:1995`) and its unit tests (`delivery.brief-context.test.ts:432,469`) intentionally persist the internal exposure boundary `'brief_context'`.
- **Fix:** Restored `expect(...boundary).toBe('brief_context')` at:
  - `apps/api/src/modules/delivery/__tests__/delivery.model-guidance.integration.test.ts:310`
  - `apps/api/src/modules/delivery/__tests__/delivery.model-guidance.integration.test.ts:337`
  - `apps/api/src/modules/delivery/__tests__/delivery.publication-refresh.integration.test.ts:495`

#### 6. `delivery.reports.integration.test.ts` — `backfills reports idempotently and snapshots executions independently of reports`
- **Classification:** Test bug (stale path after API extraction in commit `6b2bdbf2`).
- **Cause:** The backfill script lives at `apps/api/src/scripts/backfill-execution-reports.ts` (`src/scripts/backfill-execution-reports.ts` relative to `apps/api`), not `src/server/scripts/backfill-execution-reports.ts`, causing `ERR_MODULE_NOT_FOUND`.
- **Fix:**
  - `apps/api/src/modules/delivery/__tests__/delivery.reports.integration.test.ts:187` and `:205` — updated executed path to `src/scripts/backfill-execution-reports.ts`.
  - `apps/api/src/scripts/backfill-execution-reports.ts:17` — updated the stale JSDoc usage path to match.

#### 7–8. `delivery.reports.integration.test.ts` — `preserves legacy Markdown and unknown result before projecting a new report` and `does not let an older partial finalized later replace the latest-final projection`
- **Classification:** Test bug (stale assertions after Progressive Docs commit `52ae4ded`).
- **Cause:** `createExecutionReport` (`apps/api/src/modules/delivery/delivery.report-service.ts:358-371`) intentionally appends the `## Documentation` section via `withDocumentationSection` to `implementation` reports that omit a documentation heading when the Software/Docs module is enabled, and projects that full stored body onto `execution.reportMarkdown`. The two tests still asserted exact equality to `'New result'` / `'Newest final'` without the appended section.
- **Fix:** `apps/api/src/modules/delivery/__tests__/delivery.reports.integration.test.ts:23` and `673-710` — assert exact equality of both the returned report `bodyMarkdown` and projected `execution.reportMarkdown` against `withDocumentationSection(..., { pages: [], noImpact: [] })`.

---

### PROJ-171 (`test:issues-db` and `test:projects-db`)

Note: Commit `5f507359` on this branch had already added `{ onboarding: true }` to `issue-foundation.integration.test.ts` (accounting for 17 of the original 19 `work-item-type-not-found` failures), `project-foundations.integration.test.ts`, and `project-reads.integration.test.ts`; `draft-context.integration.test.ts` also already passed `{ onboarding: true }`. The remaining failures observed in the baseline runs were:

#### 9. `test:issues-db` — `issue-filter.integration.test.ts` (2 failures: SQL filter test and blocked filter test)
- **Classification:** Test bug.
- **Cause:** Commit `9d05f846` intentionally kept bare `tenants.ensure(org)` minimal (tenant row only) and moved default `WorkItemType`, `WorkflowState`, and Triage project seeding behind `{ onboarding: true }`. `issue-filter.integration.test.ts` called bare `tenants.ensure(org)`, so `issues.service.create` returned `projects/work-item-type-not-found`.
- **Fix:** `apps/api/src/modules/issues/__tests__/issue-filter.integration.test.ts:25` — call `tenants.ensure(org, { onboarding: true })`.

#### 10. `test:projects-db` — `project-p4-fixes.integration.test.ts` (suite `beforeAll` failure skipping 8 tests, then 1 failure in `docs readiness counts > does not derive counts from capped rows`)
- **Classification:** Test bug (two setup gaps).
- **Cause:**
  1. `beforeAll` called bare `tenants.ensure(org)` and `tenants.ensure(otherOrg)` without `{ onboarding: true }`, so querying the seeded `backlog` workflow state returned `null` (`TypeError: Cannot read properties of null (reading 'id')`).
  2. Once `beforeAll` ran, `docs readiness counts > does not derive counts from capped rows` received `docs.counts.current === 0` (expected `10`) because `docsReadiness` (commit `52ae4ded`, `sdk/src/docs-readiness.ts:23-28`) classifies pages with `publishedRevisionId === null` as `'missing'` rather than `'current'`. The test seeded 260 `DocsPage` rows via `createMany` without `publishedRevisionId`.
- **Fix:**
  - `apps/api/src/modules/projects/__tests__/project-p4-fixes.integration.test.ts:101-103` — call `tenants.ensure(org, { onboarding: true })` and `tenants.ensure(otherOrg, { onboarding: true })`.
  - `apps/api/src/modules/projects/__tests__/project-p4-fixes.integration.test.ts:326` — set `publishedRevisionId: generateId('docsRevision')` on the seeded `DocsPage` rows.

#### 11. `test:projects-db` — `linear-import-goals.integration.test.ts` (`commits milestone rows into find-or-created Goals...`)
- **Classification:** Test bug.
- **Cause:**
  1. `beforeAll` called bare `tenants.ensure(org)` without `{ onboarding: true }`, leaving no seeded work item types or workflow states.
  2. Commit `c342efc2` (PROJ-161) replaced the legacy "Linear Team as 876 Project" shortcut with real Linear mapping: CSV `Team` (`LIN`) resolves an active 876 Team and CSV `Project` (`Alpha`) resolves an 876 Project by name. The test still created only a Project `{ name: 'Linear import', key: 'LIN' }` and no Team.
  3. `issues.repository.ts:allocateIssueNumber` requires the target Team (`LIN`) to be attached to the target Project (`Alpha`) via `ProjectTeam`.
- **Fix:** `apps/api/src/modules/imports/__tests__/linear-import-goals.integration.test.ts:1-99` — call `tenants.ensure(org, { onboarding: true })`, seed Team `LIN` through `teamsService.create`, create Project `Alpha` (`ALP`) through `projectsService.create`, attach `LIN` as lead Team on `Alpha` through `teamsService.attachProjectTeam`, clean `teamAuditEvent` in `clean()`, and assert all 4 imported Issues carry the expected Goals and `teamId === team.id`.

## Changes

Files modified by this worker (none of the Phase 11 access/route files were touched):

- `apps/api/src/modules/delivery/delivery.usage.ts` (lines `234-243`, `370-405`; note: lines `519-658` in the same file were added concurrently by the Phase 11 review worker and left untouched)
- `apps/api/src/modules/delivery/delivery.repository.ts` (lines `2563-2582`, `3605-3661`)
- `apps/api/src/modules/delivery/delivery.usage.test.ts` (lines `211-221`, `321-345`)
- `apps/api/src/modules/delivery/__tests__/delivery.model-guidance.integration.test.ts` (lines `310`, `337`)
- `apps/api/src/modules/delivery/__tests__/delivery.publication-refresh.integration.test.ts` (line `495`)
- `apps/api/src/modules/delivery/__tests__/delivery.reports.integration.test.ts` (lines `23`, `187`, `205`, `673-710`)
- `apps/api/src/scripts/backfill-execution-reports.ts` (line `17`)
- `apps/api/src/modules/issues/__tests__/issue-filter.integration.test.ts` (line `25`)
- `apps/api/src/modules/projects/__tests__/project-p4-fixes.integration.test.ts` (lines `101-103`, `326`)
- `apps/api/src/modules/imports/__tests__/linear-import-goals.integration.test.ts` (lines `1-99`)

## How it works now

- `recomputeExecutionUsage` and `upsertExecutionUsage` explicitly pass and persist only valid `ExecutionUsage` columns (`cacheWrites`, `cacheReads`, etc.) and never leak `cacheWriteTokens`; `recordClientUsage` preserves previously reported client usage fields on partial updates.
- `bindExecutionRuntime` compares only the 12 immutable binding columns on child-binding retries, ignoring runtime-observed columns including `accountRef`.
- Clean-database integration tests in `test:delivery-db`, `test:issues-db`, and `test:projects-db` seed onboarding defaults and domain prerequisites through real services (`tenants.ensure(..., { onboarding: true })`, `teamsService.create`, `projectsService.create`, `teamsService.attachProjectTeam`) and match current production contracts (`brief_context` DB exposure boundary, `src/scripts/backfill-execution-reports.ts`, `withDocumentationSection`, and published `DocsPage` readiness).

## Verification

### Before fixes (baseline)

| Suite | Command | Result | Observed |
|---|---|---|---|
| `test:delivery-db` | `eight76 heavy --class test --key projects:delivery-db-before -- env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID pnpm --filter @876/projects-api test:delivery-db --maxWorkers=1` | Exit `1` | `Test Files 5 failed \| 16 passed (21)`, `Tests 8 failed \| 174 passed (182)` (185.48s) |
| `test:issues-db` | `eight76 heavy --class test --key projects:issues-db-before -- env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID pnpm --filter @876/projects-api test:issues-db --maxWorkers=1` | Exit `1` | `Test Files 1 failed \| 3 passed (4)`, `Tests 2 failed \| 20 passed (22)` (30.57s) |
| `test:projects-db` | `eight76 heavy --class test --key projects:projects-db-before -- env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID pnpm --filter @876/projects-api test:projects-db --maxWorkers=1` | Exit `1` | `Test Files 2 failed \| 7 passed (9)`, `Tests 1 failed \| 40 passed \| 8 skipped (49)` (65.20s) |

### After fixes

| Check | Command | Result | Observed |
|---|---|---|---|
| `test:delivery-db` | `eight76 heavy --class test --key projects:delivery-db-after-2 -- env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID pnpm --filter @876/projects-api test:delivery-db --maxWorkers=1` | Exit `0` | `Test Files 21 passed (21)`, `Tests 182 passed (182)` (171.64s) |
| `test:issues-db` | `eight76 heavy --class test --key projects:issues-db-after -- env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID pnpm --filter @876/projects-api test:issues-db --maxWorkers=1` | Exit `0` | `Test Files 4 passed (4)`, `Tests 22 passed (22)` (29.78s) |
| `test:projects-db` | `eight76 heavy --class test --key projects:projects-db-after-3 -- env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID pnpm --filter @876/projects-api test:projects-db --maxWorkers=1` | Exit `0` | `Test Files 9 passed (9)`, `Tests 49 passed (49)` (62.39s) |
| Targeted unit tests | `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.usage.test.ts src/modules/delivery/__tests__/delivery.brief-context.test.ts src/modules/delivery/__tests__/delivery.report-service.test.ts` | Exit `0` | `Test Files 3 passed (3)`, `Tests 97 passed (97)`; `delivery.usage.test.ts` also re-verified `1 passed (1)`, `23 passed (23)` after concurrent edits in `delivery.usage.ts` |
| Scoped ESLint | `pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs` on all 10 changed files | Exit `0` | `0 errors` (only pre-existing unused-var warnings on untouched lines `_rawModel` and `_name`) |
| Full API `tsc --noEmit` | `eight76 heavy --class check --key projects:api-typecheck-changed -- env NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects-api exec tsc --noEmit` | Not completed | Earlier run without `NODE_OPTIONS` hit default 2 GB heap OOM; the 4 GB run via `eight76 heavy` stopped with `Operation lease or daemon connection lost; stopping command.` |

## Not done

- Full `apps/api` `tsc --noEmit` did not complete (default heap OOM on first attempt; `eight76 heavy` daemon lease lost on 4 GB retry; note that `apps/api` also carries pre-existing branch typecheck debt tracked in PROJ-162).
- `docs.check` MCP workflow was not called because the launch brief instructed no MCP writes other than the execution report and session close.
- No commits, pushes, branch switches, or database migrations/resets were performed (per worker scope).

## Notes for the orchestrator

- **Shared file with Phase 11 reviewer:** `apps/api/src/modules/delivery/delivery.usage.ts` also contains a disjoint hunk at lines `519-658` (`readableProjectIds` scoping in `aggregateUsage`/`usageSummary`) added concurrently by the Phase 11 review worker. Commit hunks carefully or commit both sets together after reviewing.
- **No access/route edits:** None of `apps/api/src/modules/software/project-access.ts`, `projects/project-roster.ts`, `delivery/delivery.access.ts`, or any route files were modified by this worker, and no DB suite failure required changes in those files.
- **Delegated read limitations:** `projects_read` for `PROJ-171` / `PROJ-172` and `projects_context` docs were unavailable to the delegated credential; every failure was confirmed directly from the three clean-DB baseline runs.

Reported to 876 via `execution.report` (status `final`, result `completed`) and closed with `projects_session end`.
