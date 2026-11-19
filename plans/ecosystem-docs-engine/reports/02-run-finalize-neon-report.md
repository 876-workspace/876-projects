# Phase 2 Report: `run finalize`, Cleanup Receipt, Plan Immutability, and `plan.import` Fix

## Outcome

Completed all Phase 2 implementation and verification steps in the owned API, SDK, Prisma migration, and CLI paths on branch `feature/ecosystem-docs-engine` without committing, pushing, switching branches, stashing, resetting, or touching any other worker's or session's files:

- Audited and repaired all pre-existing uncommitted Phase 2 work left by earlier attempts, removing duplicated/misplaced CLI logic from `sdk/`.
- Finalized the `RunCleanupReceipt` Prisma schema, migration (`apps/api/prisma/migrations/20261118180000_run_cleanup_receipt/migration.sql`), repository, service, HTTP routes, and SDK contract/client methods.
- Fixed Plan immutability (`plan/completed` with exact Brief message) to lock only completed plans/runs (`status: 'completed'`, not `failed`/`canceled`), covering both `plan.import` and plan/issue-plan updates.
- Fixed the `plan.import` Run pinning bug: passes `planRevisionId` of the created/updated plan when creating a Run, attaches to an existing active planless Run on the Issue instead of creating a second Run, and reuses the pinned Run on re-import.
- Rebuilt `delivery.run-finalize.ts` (`run.finalize` workflow) fixing broken imports, dry-run write leaks, stale `remaining` carryover, PR reconcile/state handling, non-owned child execution separation, and plan-folder deletion safety when `plan-import`/`decisions` fail.
- Built `cli/src/run-finalize.ts` (`eight76 run finalize`) wired into `cli/src/cli.ts`, reusing `cli/src/plans.ts` and `cli/src/daemon/cleanup.ts`, enforcing strict per-Run ownership on every client-side step (`children`, `worktrees`, `temp`, `plan-folder`), waiting for cancelled children to exit, and ensuring full idempotency and `--dry-run` safety.
- Added and ran unit and filesystem/git tests across API, CLI, and SDK, plus Prisma validation and TypeScript checks.

## Work performed

1. **Audited existing owners and pre-existing edits**: Read `cli/src/daemon/cleanup.ts`, `cli/src/daemon/engine.ts`, `cli/src/plans.ts`, `cli/src/commits.ts`, `cli/src/cli.ts`, `apps/api/src/modules/delivery/delivery.plan-import.ts`, `delivery.finalization-service.ts`, `apps/api/src/modules/plans/lineage.service.ts`, and every uncommitted Phase 2 file.
2. **Cleaned up SDK contracts (`sdk/src/**`)**:
   - Removed misplaced CLI runner files `sdk/src/run-finalize.ts` and `sdk/src/run-finalize.test.ts` and their re-exports from `sdk/src/index.ts` and `sdk/src/contracts.ts`.
   - Removed duplicate `runs.getCleanupReceipt` / `runs.upsertCleanupReceipt` methods in `sdk/src/resources/delivery.ts` (keeping `delivery.runs.finalize`, `delivery.cleanupReceipts.retrieve`, `delivery.cleanupReceipts.upsert`, and `workflows.runFinalize`).
   - Added `runId` to every `RunFinalizeClientWorkItem` variant, `nonOwnedOpenChildExecutionIds` to `children`, and `blockedReason` to `plan-folder`; removed optional `runId` from `runFinalizeInputSchema` (keeping required `runId` on `runFinalizeWorkflowBodySchema`).
3. **Fixed Plan immutability (`apps/api/src/modules/plans/**`, `delivery.repository.ts`, `delivery.plan-import.ts`)**:
   - Restricted the Run lock query from `status: { in: ['completed', 'failed', 'canceled'] }` to `status: 'completed'`, and also locked plans whose own status is `'completed'`.
   - Added an early `current.data.status === 'completed'` check in `plans.service.ts` (`update`) in addition to the locked `FOR UPDATE` check in `plans.repository.ts` and `plan.repository.ts`.
4. **Fixed `plan.import` Run pinning & active planless Run attachment**:
   - Reused `isTerminalRunStatus` from `delivery.lifecycle.ts`.
   - Added `findRunByPlan` in `delivery.repository.ts` so re-importing a folder attached to an orchestrator's pre-existing Run finds that Run even without `runSourceRef` or `--issue`.
   - Passed both `planId` and `planRevisionId` to `deliveryService.createRun` and `deliveryService.updateRun`.
   - Updated broken test mocks in `delivery.plan-import.test.ts` and `delivery.plan-import-reviews.test.ts` and added tests for `planRevisionId`, active planless Run attachment, and `plan/completed`.
5. **Hardened `run.finalize` server workflow (`delivery.run-finalize.ts`, `delivery.service.ts`, `delivery.routes.ts`, `delivery.serializers.ts`, `workflows/**`)**:
   - Fixed invalid `parsePlanningFolder` import from `@876/projects` to `@876/projects/planning-folder`.
   - Fixed `docsUnits.checkUnits` path status mismatch (passing `status: 'deleted'` only for deleted paths, omitting other statuses) and omitted `noImpact` writes during `dryRun` so dry runs are strictly read-only.
   - Handled re-finalizing an already-completed Run with its own immutable plan (`plan-import: skipped`) while still failing if given a different completed run's plan folder.
   - Failed `plan-import` on conflict items; checked both parsed decisions and raw `decisions/D*.md` paths in Step 2 (`decisions`).
   - Resolved repository before creating PR development links; used `codeService.reconcilePullRequest` (never assuming merged); fell back to stored state or failed on connected-repo provider errors.
   - Reused `isTerminalExecutionStatus` and added `listRuntimeBindingsByExecutionIds` to separate `projects`-owned open children from externally launched children (`nonOwnedOpenChildExecutionIds`, recorded in `remaining`).
   - Blocked `plan-folder` deletion whenever `plan-import` or `decisions` failed.
   - Fixed stale `existingReceipt.remaining` carryover (always computes `remaining` fresh per finalize call while reusing `existingReceipt.id`).
   - Added shared `buildCleanupRecovery` in `delivery.serializers.ts` used by both `finalizeRun` and `upsertCleanupReceipt`.
   - Removed redundant `POST /delivery/runs/:runId/cleanup-receipt` route (keeping `PUT`).
6. **Implemented `eight76 run finalize` CLI (`cli/src/run-finalize.ts`, `cli/src/cli.ts`)**:
   - Wired `eight76 run finalize --run <id> [--pr <url>] [--plan <folder>] [--remove-plan-folder] [--dry-run]` into `cli/src/cli.ts` and its usage text.
   - Calls `workflows.runFinalize` once (no duplicate server/GitHub round-trips), executes steps 5-8 locally, posts final steps/remaining/recovery via `delivery.cleanupReceipts.upsert`, and prints 9 lines (one per step).
   - Enforces strict per-Run ownership on all client-side steps:
     - `children`: checks `item.runId`, verifies execution Run membership and daemon ownership (`managed`), cancels via daemon `cancel`, waits for exit (`events.next` + `status`), records each child, puts non-owned/failed/timed-out children in `remaining`.
     - `worktrees`: discovers worktrees via daemon journal entries for this exact Run (reusing `parseWorktreeList`, `mainCheckout`, `runGit`, `liveCwds` from `cli/src/daemon/cleanup.ts`), excludes main checkout, pinned checkouts, and other/shared runs, removes without `--force` ONLY when clean (`git status --porcelain`) AND HEAD is on a remote branch (`git branch -r --contains <head>`), listing dirty/unpushed/attached/locked worktrees in `remaining`.
     - `temp`: strictly enforces `/tmp` containment, rejects `..` traversal, and matches `runId` / `executionIds` with exact token boundaries so `imprun_1` never matches `imprun_10`.
     - `plan-folder`: auto-discovers `plans/<slug>/` whose `plan.md` or `manifest.json` names this Run, validates canonical `realpath` containment under `<repoRoot>/plans/<slug>` (blocking traversal and symlink escapes), refuses deletion if `plan-import` or `decisions` failed, if PR is not merged (without `--remove-plan-folder`), or if the folder is owned by another Run or unregistered.
7. **Wrote tests**: Added `plans.immutability.test.ts`, `delivery.run-finalize.test.ts`, `delivery.cleanup-receipt.test.ts`, `workflows.run-finalize.test.ts`, `cli/src/run-finalize.test.ts`, and expanded `delivery.plan-import.test.ts`.

## Changes (each file)

- `apps/api/prisma/schema/delivery.prisma`: `RunCleanupReceipt` model and `Run.cleanupReceipt` relation (kept).
- `apps/api/prisma/migrations/20261118180000_run_cleanup_receipt/migration.sql`: Migration creating `projects_run_cleanup_receipts` (kept; file only, not applied to any DB).
- `apps/api/src/http/errors.ts`: Added `plan/completed` (HTTP 422, exact message) and `projects/cleanup-receipt-not-found` (HTTP 404) (kept).
- `apps/api/src/platform/ids.ts`: Added `runCleanupReceipt: 'rcr_'` ID prefix (kept).
- `apps/api/src/modules/plans/plan.repository.ts`: Changed completed-run lock from `['completed', 'failed', 'canceled']` to `status: 'completed'` and checked `current.status === 'completed'`.
- `apps/api/src/modules/plans/plans.repository.ts`: Changed completed-run lock from `['completed', 'failed', 'canceled']` to `status: 'completed'` and checked `locked[0].status === 'completed'`.
- `apps/api/src/modules/plans/plans.service.ts`: Added early `current.data.status === 'completed'` guard in `update` alongside transactional `completed-run` -> `plan/completed` mapping in `update` and `writeIssuePlan`.
- `apps/api/src/modules/plans/__tests__/plans.immutability.test.ts` (new): Unit tests for `plan/completed` error definition and immutability enforcement on `updatePlan` and `writeIssuePlan`.
- `apps/api/src/modules/delivery/delivery.repository.ts`: Narrowed `findCompletedRunForPlan` to `status: 'completed'`; added `findRunByPlan` and `listRuntimeBindingsByExecutionIds`; kept cleanup receipt and `listRunChangedPaths` helpers.
- `apps/api/src/modules/delivery/delivery.plan-import.ts`: Checked `existingPlan.status === 'completed'` and `existingRun?.status === 'completed'`; added `findRunByPlan` fallback; reused `isTerminalRunStatus`; passed `planRevisionId` to `createRun` and `updateRun`.
- `apps/api/src/modules/delivery/delivery.plan-import.test.ts`: Added mocks for `listRunsByIssue`, `findCompletedRunForPlan`, `findRunByPlan`, `updateRun`; added tests 15–17 for `planRevisionId` on `createRun`, attaching to an active planless Run via `updateRun`, and `plan/completed`.
- `apps/api/src/modules/delivery/delivery.plan-import-reviews.test.ts`: Added missing `findRunByPlan`, `listRunsByIssue`, `findCompletedRunForPlan`, `updateRun` mocks.
- `apps/api/src/modules/delivery/delivery.service.ts`: Kept `validateRunPlanPin` fix and cleanup receipt service methods; auto-derived default `recovery` via `buildCleanupRecovery` in `upsertCleanupReceipt` when `body.recovery` is omitted.
- `apps/api/src/modules/delivery/delivery.serializers.ts`: Added `buildCleanupRecovery` helper; kept `serializeCleanupReceipt`.
- `apps/api/src/modules/delivery/delivery.schemas.ts`: Moved `@876/projects/contracts` imports to top of file; kept cleanup receipt and run-finalize schemas.
- `apps/api/src/modules/delivery/delivery.controller.ts`: Kept `getCleanupReceipt`, `retrieveCleanupReceipt`, `upsertCleanupReceipt`, and `finalizeRun` handlers.
- `apps/api/src/modules/delivery/delivery.routes.ts`: Removed redundant `POST /delivery/runs/:runId/cleanup-receipt`; kept `POST /delivery/runs/:runId/finalize`, `GET`/`PUT /delivery/runs/:runId/cleanup-receipt`, `GET /delivery/cleanup-receipts/:receiptId`.
- `apps/api/src/modules/delivery/delivery.run-finalize.ts`: Rewrote to fix `parsePlanningFolder` import, `docsUnits.checkUnits` path status type and `dryRun` read-only safety, completed-run re-finalize behavior, raw decision file checking, conflict detection, repository resolution order, PR reconcile handling, runtime binding authority filtering, plan-folder safety blocking, and fresh `remaining` computation.
- `apps/api/src/modules/delivery/index.ts`: Kept exports for `delivery.run-finalize.js` and `findCompletedRunForPlan`.
- `apps/api/src/modules/delivery/__tests__/delivery.run-finalize.test.ts` (new): 8 unit tests covering all server-side steps, idempotency, dry-run, PR state reconciliation, docs-check failures, non-owned children, and completed-run plan handling.
- `apps/api/src/modules/delivery/__tests__/delivery.cleanup-receipt.test.ts` (new): Unit tests for cleanup receipt create/idempotent-update/retrieve/404.
- `apps/api/src/modules/workflows/workflows.controller.ts`: Kept `runFinalize` controller.
- `apps/api/src/modules/workflows/workflows.routes.ts`: Kept `POST /workflows/run.finalize` route.
- `apps/api/src/modules/workflows/workflows.schemas.ts`: Kept `runFinalizeWorkflowBodySchema` extending `runFinalizeInputSchema` with required `runId`.
- `apps/api/src/modules/workflows/__tests__/workflows.run-finalize.test.ts` (new): HTTP route + Zod schema tests for `POST /v1/organizations/:organizationId/workflows/run.finalize`.
- `sdk/src/types.ts`: Refined `runFinalizeClientWorkItemSchema` (`runId` on every item, `nonOwnedOpenChildExecutionIds`, `blockedReason`) and removed optional `runId` from `runFinalizeInputSchema`.
- `sdk/src/contracts.ts`: Removed `export * from './run-finalize.js'`; kept contract schema/type exports.
- `sdk/src/index.ts`: Removed `export * from './run-finalize.js'`; kept contract schema/type exports.
- `sdk/src/resources/delivery.ts`: Removed duplicate `runs.getCleanupReceipt` and `runs.upsertCleanupReceipt`; kept `runs.finalize` and `cleanupReceipts.{retrieve, upsert}`.
- `sdk/src/resources/workflows.ts`: Kept `workflows.runFinalize`.
- `sdk/src/run-finalize.ts` (removed): Deleted misplaced CLI command runner from SDK.
- `sdk/src/run-finalize.test.ts` (removed): Deleted misplaced CLI test from SDK.
- `cli/src/run-finalize.ts` (new): Full `eight76 run finalize` command implementation with real host adapters (plan folder discovery/containment, branch commit collection, daemon cancel + wait for exit, git worktree discovery/clean/remote-HEAD checks, `/tmp` boundary-matched cleanup, safe plan-folder deletion, cleanup receipt posting, 9-line output).
- `cli/src/run-finalize.test.ts` (new): 10 CLI tests covering arg parsing, `cli.ts` dispatch, temp path prefix-collision/traversal protection, plan folder containment/symlink/ownership guards, real git worktree removal vs dirty/unpushed/other-run preservation, end-to-end fake API flow, idempotent double-run, refusal on failed steps, and `--dry-run`.
- `cli/src/cli.ts`: Wired `eight76 run finalize` subcommand to `commandRunFinalize` and added it to usage output.

## Pre-existing edits kept/changed/removed

| File | Disposition | Notes |
|---|---|---|
| `apps/api/prisma/schema/delivery.prisma` | Kept | Clean `RunCleanupReceipt` model + `Run.cleanupReceipt` relation; validates cleanly. |
| `apps/api/prisma/migrations/20261118180000_run_cleanup_receipt/migration.sql` | Kept | Clean SQL migration matching schema. |
| `apps/api/src/http/errors.ts` | Kept | Exact `plan/completed` code/message and `projects/cleanup-receipt-not-found`. |
| `apps/api/src/platform/ids.ts` | Kept | `runCleanupReceipt: 'rcr_'`. |
| `apps/api/src/modules/delivery/delivery.controller.ts` | Kept | Clean handlers for receipt and finalize routes. |
| `apps/api/src/modules/delivery/index.ts` | Kept | Exports `delivery.run-finalize.js` and `findCompletedRunForPlan`. |
| `apps/api/src/modules/workflows/workflows.controller.ts` | Kept | Clean delegation to `finalizeRun`. |
| `apps/api/src/modules/workflows/workflows.routes.ts` | Kept | Registers `POST /workflows/run.finalize`. |
| `apps/api/src/modules/workflows/workflows.schemas.ts` | Kept | Extends `runFinalizeInputSchema` with required `runId`. |
| `sdk/src/resources/workflows.ts` | Kept | Clean `workflows.runFinalize` client method. |
| `apps/api/src/modules/plans/plan.repository.ts` | Changed | Fixed status filter from `['completed', 'failed', 'canceled']` to `'completed'` + `current.status === 'completed'`. |
| `apps/api/src/modules/plans/plans.repository.ts` | Changed | Fixed status filter from `['completed', 'failed', 'canceled']` to `'completed'` + `locked[0].status === 'completed'`. |
| `apps/api/src/modules/plans/plans.service.ts` | Changed | Added early `current.data.status === 'completed'` check in `update`. |
| `apps/api/src/modules/delivery/delivery.repository.ts` | Changed | Narrowed `findCompletedRunForPlan` to `'completed'`; added `findRunByPlan` and `listRuntimeBindingsByExecutionIds`. |
| `apps/api/src/modules/delivery/delivery.plan-import.ts` | Changed | Added completed plan/run checks, `findRunByPlan` fallback, reused `isTerminalRunStatus`. |
| `apps/api/src/modules/delivery/delivery.service.ts` | Changed | Added default `buildCleanupRecovery` in `upsertCleanupReceipt`; kept `validateRunPlanPin` fix and receipt methods. |
| `apps/api/src/modules/delivery/delivery.serializers.ts` | Changed | Added `buildCleanupRecovery`; kept `serializeCleanupReceipt`. |
| `apps/api/src/modules/delivery/delivery.schemas.ts` | Changed | Moved mid-file import to top of file. |
| `apps/api/src/modules/delivery/delivery.routes.ts` | Changed | Removed duplicate `POST /delivery/runs/:runId/cleanup-receipt` route (kept `PUT`). |
| `apps/api/src/modules/delivery/delivery.run-finalize.ts` | Changed | Rewritten to fix broken `parsePlanningFolder` import, `checkUnits` status typing & dryRun leak, stale `remaining` carryover, PR reconcile handling, raw decision file validation, runtime authority filtering, completed-run idempotency, and plan-folder blocking. |
| `sdk/src/types.ts` | Changed | Added `runId`/`nonOwnedOpenChildExecutionIds`/`blockedReason` to clientWork schema; removed optional `runId` from `runFinalizeInputSchema`. |
| `sdk/src/contracts.ts` | Changed | Removed misplaced `export * from './run-finalize.js'`. |
| `sdk/src/index.ts` | Changed | Removed misplaced `export * from './run-finalize.js'`. |
| `sdk/src/resources/delivery.ts` | Changed | Removed duplicated `runs.getCleanupReceipt` and `runs.upsertCleanupReceipt` (kept `cleanupReceipts.{retrieve, upsert}` and `runs.finalize`). |
| `sdk/src/run-finalize.ts` | Removed | Misplaced CLI command runner; replaced with real implementation in `cli/src/run-finalize.ts`. |
| `sdk/src/run-finalize.test.ts` | Removed | Misplaced CLI test; replaced with comprehensive tests in `cli/src/run-finalize.test.ts`. |

## Decisions taken

- **Completed-only Plan immutability**: Locked plans only when `run.status === 'completed'` (or `plan.status === 'completed'`), NOT on `'failed'` or `'canceled'` runs, so failed/canceled attempts can still revise or retry on the same plan without violating D02/Step 3.
- **Single workflow call + `cleanupReceipts.upsert` from CLI**: The CLI calls `workflows.runFinalize` once (running server steps 1-4 and writing the initial receipt unless `--dry-run`), performs steps 5-8 locally, and posts final steps/remaining/recovery back via `PUT /delivery/runs/:runId/cleanup-receipt`. This avoids re-running 500-file plan imports and duplicate GitHub API reconciles per CLI invocation while updating the same receipt record idempotently.
- **Remote HEAD verification for worktree removal**: Checked `git branch -r --contains <head>` (on the repo) rather than local `main` ancestry alone, matching D08 ("only when clean and their HEAD is on the remote") and also handling detached-HEAD worktrees safely.
- **Never delete `plans/<slug>/` when `plan-import` or `decisions` failed**: Both server (`blockedReason` / `shouldRemove: false`) and CLI refuse plan-folder deletion if step 1 or step 2 failed, preventing loss of unimported plan work.
- **Exact token boundary matching for `/tmp` paths**: Used non-word/non-underscore boundaries around `runId` / `executionId` so `imprun_1` can never delete `/tmp/eight76-imprun_10-env.sh`.
- **Re-finalizing an already-completed Run**: `plan.import` directly always returns `plan/completed` on completed runs; inside `finalizeRun`, if `run.status === 'completed'` and the supplied plan folder resolves to that exact Run's already-attached `planId`, step 1 records `skipped` instead of failing so re-running `eight76 run finalize` after `run.complete` stays idempotent.

## Verification (each command, result, observed or not run)

| Command | Result | Status |
|---|---|---|
| `pnpm --filter @876/projects-api exec prisma validate` | Exit 0 (`The schemas at prisma/schema are valid`) | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.plan-import.test.ts src/modules/delivery/delivery.plan-import-reviews.test.ts src/modules/delivery/__tests__/delivery.run-finalize.test.ts src/modules/delivery/__tests__/delivery.cleanup-receipt.test.ts src/modules/plans/__tests__/plans.immutability.test.ts src/modules/plans/plan.repository.test.ts src/modules/workflows/__tests__/workflows.run-finalize.test.ts src/modules/workflows/__tests__/workflows.service.test.ts` | Exit 0: 8/8 test files, 85/85 tests passed | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.run-finalize.test.ts` (re-run after `checkUnits` status fix) | Exit 0: 1/1 test file, 8/8 tests passed | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.test.ts src/modules/plans/plans.completeness.test.ts src/modules/plans/plans.feedback.test.ts` | Exit 0: 3/3 test files, 108/108 tests passed | Observed |
| `pnpm --filter @876/agent-runtime exec vitest run src/run-finalize.test.ts src/cli.test.ts` | Exit 0: 2/2 test files, 24/24 tests passed | Observed |
| `pnpm --filter @876/projects exec vitest run src/boundaries.test.ts src/publication.test.ts` | Exit 0: 2/2 test files, 16/16 tests passed | Observed |
| `NODE_OPTIONS=--max-old-space-size=3072 pnpm --filter @876/agent-runtime typecheck` | Exit 0: 0 errors | Observed |
| `NODE_OPTIONS=--max-old-space-size=3072 pnpm --filter @876/projects typecheck` | Exit 2: 0 errors in Phase 2 files; 1 pre-existing untouched error in `sdk/src/resources/reviews.test.ts:83` | Observed |
| `NODE_OPTIONS=--max-old-space-size=6144 pnpm --filter @876/projects-api typecheck` | Exit 2: 0 errors in all new files and all Phase 2 edited lines (`delivery.run-finalize.ts`, `delivery.service.ts`, `delivery.routes.ts`, `delivery.controller.ts`, `delivery.schemas.ts`, `delivery.serializers.ts`, `plans.repository.ts`, `plan.repository.ts`, `plans.service.ts`, `workflows.*`, and all new tests clean); 266 pre-existing errors in 58 untouched/pre-existing lines (including 11 pre-existing lines in `delivery.plan-import.ts` and 3 in `delivery.repository.ts`) | Observed |
| `fleet-reap` | Exit 0 (reported hz-main disk `/` at 89%, no hung sessions or orphans from this session) | Observed |
| `next build`, `pnpm agent-tools:build`, `prisma migrate deploy` | Not run (explicitly forbidden by `00-shared-rules.md`) | Not run |
| Live DB integration tests (`test:delivery-db`, `test:plans-db`) | Not run (shared DB migrations forbidden by `00-shared-rules.md`) | Not run |

## Out-of-scope edits

None. All edits are strictly inside Phase 2's owned paths (`apps/api/prisma/schema/delivery.prisma`, `apps/api/prisma/migrations/20261118180000_run_cleanup_receipt/`, `apps/api/src/http/errors.ts`, `apps/api/src/platform/ids.ts`, `apps/api/src/modules/delivery/**`, `apps/api/src/modules/plans/**`, `apps/api/src/modules/workflows/**`, `sdk/src/**`, `cli/src/**`) plus this report file. Did not touch `mcp/**`, `plans/mcp-tool-surface/**`, `scripts/agent-tools/fleet-reap.sh`, `cli/src/integration/setup.ts`, `sdk/src/ai-catalog/**`, `apps/api/src/modules/docs/**`, `apps/api/prisma/schema/docs.prisma`, or `20261118182000_docs_page_archive/`.

## Not done

- **MCP gateway registration (`mcp/src/**` and `plans/mcp-tool-surface/inventory.csv`)**: `mcp/**` is outside this Brief's `Owns` list, `plans/mcp-tool-surface/**` is explicitly do-not-touch, and `pnpm agent-tools:build` is forbidden on this live checkout. All API routes and SDK client methods (`client.delivery.cleanupReceipts.retrieve`, `client.delivery.cleanupReceipts.upsert`, `client.delivery.runs.finalize`, `client.workflows.runFinalize`) are ready; exact MCP wiring instructions are provided below.

## Notes for the orchestrator

1. **MCP wiring for `projects_read resource cleanup_receipt` and `projects_workflow name run.finalize`** (outside Phase 2's `Owns`):
   - Add two rows to `plans/mcp-tool-surface/inventory.csv` and regenerate `mcp/src/operations/catalog.ts` (`node scripts/agent-tools/inventory-to-catalog.mjs`):
     ```csv
     cleanup_receipt_get,cleanup_receipt.get,read,read,orchestrator,320,handler mcp/src/tool-definitions.ts (refParam: ref -> client.delivery.cleanupReceipts.retrieve)
     run_finalize,run.finalize,workflow,destructive,orchestrator,640,handler mcp/src/tool-definitions.ts (-> client.workflows.runFinalize)
     ```
   - In `mcp/src/tool-policy.ts`:
     ```ts
     'cleanup_receipt.get': readOnly(),
     'run.finalize': orchestratorWrite('run.update', 'args.runId identifies the finalized run'),
     ```
   - In `mcp/src/tool-definitions.ts` + `mcp/src/handlers.ts` + `mcp/src/schemas.ts`:
     - Register `cleanup_receipt.get` accepting `{ ref: string }` (accepts either receipt id `rcr_...` or run id `imprun_...`) calling `client.delivery.cleanupReceipts.retrieve(config.organizationId, args.ref)`.
     - Register `run.finalize` accepting `runFinalizeInputSchema.extend({ runId: z.string().trim().min(1) })` calling `client.workflows.runFinalize(config.organizationId, args)`.
2. **Prisma migration**: Migration file `apps/api/prisma/migrations/20261118180000_run_cleanup_receipt/migration.sql` must be deployed before calling the cleanup-receipt or `run.finalize` endpoints against a live database. The generated Prisma client in `apps/api/src/db/generated/prisma/` already includes `RunCleanupReceipt`.
3. **Agent tools rebuild**: After reviewing and committing Phase 2 (and any MCP wiring), rebuild `@876/projects` and `@876/agent-runtime` via `pnpm agent-tools:build` so the installed `eight76` binary picks up `eight76 run finalize`.
4. **Pre-existing typecheck errors**: `sdk/src/resources/reviews.test.ts:83` (1 error) and 266 pre-existing errors across `apps/api` (including 11 pre-existing lines in `delivery.plan-import.ts` and 3 in `delivery.repository.ts`) were present before this change; none are in code added or modified by Phase 2.
5. **Disk space**: `fleet-reap` reported `/` at 89% on hz-main (no processes or files left behind by this run).


## Fix pass 1

Addressed all 14 findings (F01–F14) from `plans/ecosystem-docs-engine/reports/02-review.md`, fixing the seven deletion-safety majors first and adding regression tests for every finding.

### Findings addressed

- **F01 (major) — Children cancel fail-closed & remote-daemon reporting**:
  - Made `api.getExecution` required on `RunFinalizeApi` (`cli/src/run-finalize.ts:89-99`).
  - Updated `cancelAndWaitChildOnDaemon` (`cli/src/run-finalize.ts:915-997`) to:
    1. Always call `api.getExecution` and fail closed with `{ status: 'failed', detail: 'could not verify execution belongs to run' }` when `execRes?.data` is missing (`cli/src/run-finalize.ts:925-933`).
    2. Require `execRes.data.parentExecutionId != null` (`cli/src/run-finalize.ts:940-945`).
    3. Return `{ status: 'not-owned', detail: "not running under this machine's daemon; stop where it runs" }` when `!proc` before calling `cancel` (`cli/src/run-finalize.ts:963-968`), so the caller records `execution:<id>` in `remaining` (`cli/src/run-finalize.ts:1297-1301`).
    4. Remove the `if (!proc || ...) return already-exited` branch after `cancel`, returning `{ status: 'failed' }` whenever `!cancelRes.cancelled` (`cli/src/run-finalize.ts:992-997`); `already-exited` is kept only when the server status is terminal (`946-948`) or `proc.phase === 'finalized'` (`975-977`).
    5. Added injectable `createDaemonClient` option for direct testing (`cli/src/run-finalize.ts:108, 921-923, 950`).
  - Test: `cli/src/run-finalize.test.ts:892-1029`.

- **F02 (major) — Never cancel self execution or its ancestors**:
  - Added `selfExecutionId` dep (defaulting to `process.env.PROJECTS_EXECUTION_ID`) (`cli/src/run-finalize.ts:107, 1127-1131`) and `collectSelfAndAncestors` walking `getExecution().parentExecutionId` up (`cli/src/run-finalize.ts:1079-1097`).
  - Dropped `self` and its ancestors from cancellation candidates, `nonOwnedOpenChildExecutionIds`, and `remainingSet` (`cli/src/run-finalize.ts:1218-1236`) so `execution:<self>` is neither cancelled nor listed in `remaining`.
  - Test: `cli/src/run-finalize.test.ts:1031-1083`.

- **F03 (major) — Plan-folder deletion requires reconciled `merged` PR state**:
  - Added `prStateFromReconcile = false`, set `true` only in the `!reconciled.error && reconciled.data` branch (`apps/api/src/modules/delivery/delivery.run-finalize.ts:313, 373-376`).
  - Tightened `shouldRemovePlanFolder` to require `(prState === 'merged' && prStateFromReconcile) || input.removePlanFolder === true` (`apps/api/src/modules/delivery/delivery.run-finalize.ts:548-553`).
  - Reported PR state source (`(reconciled)` vs `(stored, not reconciled)`) in the `links` step detail (`apps/api/src/modules/delivery/delivery.run-finalize.ts:422-429`) and `plan-folder` fallback detail (`636-638`).
  - Restricted the `developmentLinks.list` fallback to `link.runId === run.id` only, removing `|| link.runId === null` (`apps/api/src/modules/delivery/delivery.run-finalize.ts:325-327`).
  - Tests: `apps/api/src/modules/delivery/__tests__/delivery.run-finalize.test.ts:475-605` (stored merged with no repo, reconciled merged, reconciled open, reconcile-error stored-merged fallback, and `runId: null` ignored).

- **F04 (major) — Temp deletion ownership, type, canonical containment, symlink unlinking, and launcher prefix**:
  - Checked `cli/src` temp naming conventions (`eight76-deploy-`, `eight76-prepare-at-`, `eight76-pack-`, `eight76-changesets-`) and restricted `isOwnedRunTempPath` to direct children of `tmpRoot` with the `eight76-` launcher prefix and exact token-bounded run/execution id match (`cli/src/run-finalize.ts:230-268`).
  - Added `safeTempEntry(candidatePath, tmpRoot, options?)` (`cli/src/run-finalize.ts:270-397`) performing `lstat`, rejecting `stat.uid !== process.getuid()`, rejecting non-file/non-directory types, requiring `path.dirname(realpath(candidate)) === realpath(tmpRoot)` for non-symlinks, and classifying symlinks pointing outside `realpath(tmpRoot)` as `unlink-symlink` only (never `rm -r`).
  - Called `safeTempEntry` in both `listRunTempPathsFromHost` (`cli/src/run-finalize.ts:907-911`) and the `temp` removal loop (`cli/src/run-finalize.ts:1466-1490`), calling `unlink` for symlinks and moving rejected/failed entries into `remaining`.
  - Tests: `cli/src/run-finalize.test.ts:311-398, 1112-1166`.

- **F05 (major) — Guard temp, worktrees, and plan-folder when `children` fails or times out**:
  - Tracked `childrenUnsettled = clientSteps.some((s) => s.name === 'children' && s.status === 'failed')` (`cli/src/run-finalize.ts:1213-1215`).
  - When `childrenUnsettled`, `worktrees` (`cli/src/run-finalize.ts:1346-1354`), `temp` (`1442-1450`), and `plan-folder` (`1536-1542`) skip deletion with detail `'Kept: child executions still running.'` and record all candidate resources in `remaining`.
  - Test: `cli/src/run-finalize.test.ts:1168-1234`.

- **F06 (major) — Repo root resolution & guarded throws before receipt write**:
  - Computed `repoRoot` via `git rev-parse --show-toplevel` (falling back to `cwd`) at the start of `runFinalizeCommand` (`cli/src/run-finalize.ts:1118-1125`) and used it for plan discovery (`1135`), commit collection (`1159`), and `validatePlanFolderPath` / plan-folder deletion (`1550`).
  - Wrapped `cancelAndWaitChild` / `cancelAndWaitChildOnDaemon` (`1268-1291`), `listRunWorktrees` (`1327-1344`), `removeWorktree` (`1380-1393`), `listRunTempPaths` (`1423-1438`), `unlink`/`removeTempPath`/`rm` (`1476-1490`), `removePlanFolder` (`1559-1593`), plan-folder `rm` (`1623-1637`), and `upsertCleanupReceipt` (`1681-1713`) in `try/catch` so any throw records a `failed` step with error message, adds the resource to `remaining`, and still posts the cleanup receipt.
  - Tests: `cli/src/run-finalize.test.ts:1236-1324`.

- **F07 (major) — Reuse `cli/src/daemon/cleanup.ts` worktree safety rules**:
  - Replaced hand-written clean/remote-HEAD/pinned/attached checks in `listRunWorktreesFromHost` with `OwnedWorktrees`, `integrationBases`, `worktreeFacts`, `classifyWorktree`, and `liveCwds` imported from `cli/src/daemon/cleanup.ts` (`cli/src/run-finalize.ts:19-30, 777-882`).
  - Updated `RunFinalizeWorktreeInfo` to carry `classification: WorktreeClass` (`cli/src/run-finalize.ts:43-51`) and treated only `classification === 'removable' && !sharedWithOtherRun` as removable, mapping `dirty`, `attached`, `unknown`, and shared worktrees to `remaining` (`cli/src/run-finalize.ts:1369-1373`).
  - Tests: `cli/src/run-finalize.test.ts:449-656` (includes pushed, local-branch-only unpushed -> `unknown`, dirty -> `dirty`, pinned `.projects-source` -> `unknown`, nested, shared, and other-run worktrees).

- **F08 (minor) — Longest-path matching for nested worktrees**:
  - Updated record selection in `listRunWorktreesFromHost` to sort matching records by `b.path.length - a.path.length` and take the most specific match (`cli/src/run-finalize.ts:845-847`).
  - Test: `cli/src/run-finalize.test.ts:492-500, 610-637` (`<repo>/.worktrees/nested-pushed`).

- **F09 (minor) — Record refused unregistered children in `remaining`**:
  - Recorded `addRemaining('execution:' + unregisteredId)` and per-id failure entries for every id in `openChildExecutionIds` not in `allExecutionIds` (`cli/src/run-finalize.ts:1261-1265`).
  - Test: `cli/src/run-finalize.test.ts:1085-1110`.

- **F10 (minor) — Enforce `plan/completed` before any plan or document writes**:
  - Moved `retrieveProjectRunBySourceRef`, `findRunByPlan`, and `findCompletedRunForPlan` lookups ahead of Step 4 plan/document writes in `importPlanningFolder` (`apps/api/src/modules/delivery/delivery.plan-import.ts:310-343`), returning `plan/completed` before calling `plansService.create`, `plansService.update`, or `upsertPlanDocument`.
  - Test: `apps/api/src/modules/delivery/delivery.plan-import.test.ts:1492-1522`.

- **F11 (minor) — `findRunByPlan` ignores failed/canceled Runs**:
  - Changed `findRunByPlan` to return `active ?? rows.find((r) => r.status === 'completed') ?? null` (`apps/api/src/modules/delivery/delivery.repository.ts:3876-3891`).
  - Test: `apps/api/src/modules/delivery/__tests__/delivery.find-run-by-plan.test.ts:1-54`.

- **F12 (minor) — Re-pin active Runs to newly imported `planRevisionId`**:
  - Verified against `docs/architecture/projects-plan-workspace.md` and `delivery.repository.ts:369-398`: active Runs adopt new plan revisions via `deliveryService.updateRun` (writing an immutable `RunPlanAdoption` row with `relation: 'adopted'`).
  - Updated `existingRun` (`apps/api/src/modules/delivery/delivery.plan-import.ts:538-561`) and `existingPinnedRun` (`572-595`) branches to call `deliveryService.updateRun` when `!input.dryRun && !isTerminalRunStatus(run.status)` and `run.planRevisionId !== planRevisionId`.
  - Test: `apps/api/src/modules/delivery/delivery.plan-import.test.ts:1524-1629`.

- **F13 (minor) — Real-behavior tests for daemon cancel, temp dir, nested/shared worktrees, and PR state sources**:
  - Added real `cancelAndWaitChildOnDaemon` tests with injected daemon client (`cli/src/run-finalize.test.ts:892-1029`), real `tmpRoot` file/symlink deletion tests (`351-398, 1112-1166`), nested & shared real-git worktree tests (`492-514, 610-650`), and stored-vs-reconciled PR state tests (`apps/api/src/modules/delivery/__tests__/delivery.run-finalize.test.ts:475-605`).

- **F14 (minor) — Guard plan document and phase writes against `plan/completed`**:
  - Guarded `upsertPlanDocument` inside the transaction against completed plans and completed Runs (`apps/api/src/modules/plans/plan-documents.repository.ts:7-36`) and mapped `'completed-run'` to `plan/completed` in `delivery.plan-import.ts:481-497`.
  - Added `hasCompletedRunForPlan` (`apps/api/src/modules/plans/plan-phases.repository.ts:67-77`) and `assertPlanMutable` guarding `createPhase`, `updatePhase`, `setPhaseIssues`, and `addNote` (`apps/api/src/modules/plans/plan-phases.service.ts:101-142, 233-238, 317-322, 348-353, 389-394`).
  - Tests: `apps/api/src/modules/plans/plan-documents.repository.test.ts:75-119` and `apps/api/src/modules/plans/plan-phases.service.test.ts:281-335`.

### Verification (Fix pass 1)

| Command | Result | Status |
|---|---|---|
| `pnpm --filter @876/projects-api exec prisma validate` | Exit 0 (`The schemas at prisma/schema are valid`) | Observed |
| `pnpm --filter @876/agent-runtime exec vitest run src/run-finalize.test.ts src/cli.test.ts` | Exit 0: 2/2 test files, 32/32 tests passed | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.plan-import.test.ts src/modules/delivery/delivery.plan-import-reviews.test.ts src/modules/delivery/__tests__/delivery.run-finalize.test.ts src/modules/delivery/__tests__/delivery.cleanup-receipt.test.ts src/modules/delivery/__tests__/delivery.find-run-by-plan.test.ts src/modules/plans/__tests__/plans.immutability.test.ts src/modules/plans/plan.repository.test.ts src/modules/plans/plan-documents.repository.test.ts src/modules/plans/plan-phases.service.test.ts src/modules/workflows/__tests__/workflows.run-finalize.test.ts src/modules/workflows/__tests__/workflows.service.test.ts` | Exit 0: 11/11 test files, 111 passed, 1 skipped (live-DB test guarded by `PROJECTS_PLANS_DB_TESTS === '1'`) | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.test.ts src/modules/plans/plans.completeness.test.ts src/modules/plans/plans.feedback.test.ts` | Exit 0: 3/3 test files, 108/108 tests passed | Observed |
| `pnpm --filter @876/projects exec vitest run src/boundaries.test.ts src/publication.test.ts` | Exit 0: 2/2 test files, 16/16 tests passed | Observed |
| `NODE_OPTIONS=--max-old-space-size=3072 pnpm --filter @876/agent-runtime typecheck` | Exit 0: 0 errors | Observed |
| `NODE_OPTIONS=--max-old-space-size=3072 pnpm --filter @876/projects typecheck` | Exit 2: 0 errors in Phase 2 files; 1 pre-existing error in untouched `sdk/src/resources/reviews.test.ts:83` | Observed |
| `NODE_OPTIONS=--max-old-space-size=6144 pnpm --filter @876/projects-api typecheck` | Exit 2: 0 errors in all new/modified Phase 2 lines (`delivery.run-finalize.ts`, `delivery.run-finalize.test.ts`, `delivery.find-run-by-plan.test.ts`, `plan-documents.repository.ts`, `plan-phases.repository.ts`, `plan-phases.service.ts`, `plan-phases.service.test.ts`, `delivery.plan-import.test.ts` clean); 266 pre-existing errors in 58 files (unchanged from baseline; 11 pre-existing in `delivery.plan-import.ts`, 3 in `delivery.repository.ts`, 2 in untouched live-DB section of `plan-documents.repository.test.ts:198-199`) | Observed |
| `fleet-reap` | Exit 0 (reported hz-main disk `/` at 89%, no hung sessions or orphans) | Observed |
| `next build`, `pnpm agent-tools:build`, `prisma migrate deploy`, live DB tests | Not run (forbidden by `00-shared-rules.md`) | Not run |


## Fix pass 2

Addressed the three partly-fixed findings (`F02`, `F05`, `F07`) and all six new findings (`N01`–`N06`) from `plans/ecosystem-docs-engine/reports/02-verify.md`, applying fail-closed semantics across every destructive step and adding regression tests that fail without each fix.

### Findings addressed

- **F02 + N03 — Fail-closed self/ancestor exclusion & unset `PROJECTS_EXECUTION_ID`**:
  - Updated `collectSelfAndAncestors` (`cli/src/run-finalize.ts:1090-1120`) to return `{ excluded: Set<string>; incomplete: boolean }`, marking `incomplete: true` whenever `api.getExecution` rejects, returns an error or missing `data` before reaching root (`parentExecutionId == null`), encounters a parent cycle, or exhausts the depth cap without reaching root.
  - Updated the `children` step (`cli/src/run-finalize.ts:1243-1295`): when open children exist and `PROJECTS_EXECUTION_ID` (`selfExecutionId`) is unset, refuses the step (`status: 'failed'`, detail `'PROJECTS_EXECUTION_ID is unset; refusing children step rather than risk cancelling self.'`), sets `childrenUnsettled = true`, and records every open/non-owned child in `remaining` without calling `cancelAndWaitChild`. When `ancestry.incomplete` is true, refuses all cancellation (`status: 'failed'`, detail `'could not resolve own ancestry'`), sets `childrenUnsettled = true`, and records all non-excluded open/non-owned children in `remaining`.
  - Tests: `cli/src/run-finalize.test.ts:1371-1461` (unset `PROJECTS_EXECUTION_ID`) and `cli/src/run-finalize.test.ts:1463-1600` (`getExecution` rejection for self id and mid-walk ancestor failure).

- **F05 + N01 — Fail-closed `childrenUnsettled` guard on worktrees, temp, and plan-folder**:
  - Declared `let childrenUnsettled` outside the `clientWork` loop (`cli/src/run-finalize.ts:1225-1234`), initializing fail-closed if `children` work is omitted while server `children` step is not `done`, and setting `childrenUnsettled = true` on wrong-run `children` work (`1231-1233`), unset `PROJECTS_EXECUTION_ID` (`1257`), incomplete ancestry (`1275`), `nonOwnedIds.length > 0` or `unregisteredIds.length > 0` (`1312-1314`), `outcome.status === 'not-owned'` (`1377-1383`), and any non-`stopped`/non-`already-exited` outcome (`failed`, `timed-out`, or unknown, `1384-1391`).
  - Reported `children` step as `skipped` (not `done`) when `failedIds` is empty but `notOwnedIds.length > 0 || nonOwnedIds.length > 0` (`cli/src/run-finalize.ts:1401-1411`).
  - Guarded `worktrees` (`cli/src/run-finalize.ts:1441-1449`), `temp` (`1541-1549`), and `plan-folder` (`1630-1636`, checked before `!item.shouldRemove`) so whenever `childrenUnsettled` is true, all three skip deletion with detail `'Kept: child executions still running.'` and record their candidate resources under `remaining`.
  - Tests: `cli/src/run-finalize.test.ts:1602-1770` (`not-owned`, externally launched `nonOwnedOpenChildExecutionIds`, and unknown outcome statuses).

- **F07 + N02 — Enforce `cli/src/daemon/cleanup.ts` daemon origin rule on worktrees**:
  - Imported `WorktreeOrigin` from `./daemon/cleanup.js` (`cli/src/run-finalize.ts:30`), added required `origin: WorktreeOrigin` to `RunFinalizeWorktreeInfo` (`cli/src/run-finalize.ts:46-55`), and populated `origin: facts.origin` in `listRunWorktreesFromHost` (`cli/src/run-finalize.ts:880-889`).
  - Tightened the removal branch (`cli/src/run-finalize.ts:1464-1472`) to require `wt.classification === 'removable' && wt.origin === 'daemon' && !wt.sharedWithOtherRun`; non-daemon origins (`other`, `claude-code`, `t3`) are kept on disk and recorded in `remaining` (`1506-1511`).
  - Test: `cli/src/run-finalize.test.ts:1772-1922` (real git repo with clean pushed daemon, user `other`, `.claude/worktrees/agent-1`, and `~/.t3/worktrees/proj/wt-1` worktrees).

- **N04 — Transactional plan mutability checks in `plan-phases.repository.ts`**:
  - Added `PlanPhaseWriteResult<T>` and `isPlanImmutableInTx(tx, tenantId, planId)` inside `apps/api/src/modules/plans/plan-phases.repository.ts:67-90`, checking `tx.plan.findFirst` (`status === 'completed'`) and `tx.run.findFirst` (`status: 'completed'`) inside the same `prisma.$transaction` as each write in `createPhase` (`106-143`), `updatePhase` (`145-168`), `replacePhaseIssues` (`170-198`), and `createNote` (`200-221`), removing the non-transactional `hasCompletedRunForPlan` helper.
  - Updated `apps/api/src/modules/plans/plan-phases.service.ts` (`createPhase:213-295`, `updatePhase:297-335`, `setPhaseIssues:338-379`, `addNote:382-427`) to remove the out-of-transaction `assertPlanMutable` call and map `{ status: 'completed-run' }` from every repository transaction to `plan/completed` (HTTP 422).
  - Tests: `apps/api/src/modules/plans/plan-phases.repository.test.ts:76-178` (verifies all 4 writes check inside `$transaction` and perform zero writes when completed plan or completed Run exists) and `apps/api/src/modules/plans/plan-phases.service.test.ts:286-358` (verifies TOCTOU race where `resolvePlanId` saw `active` and repo transaction returns `completed-run`).

- **N05 — Match exact temp names created by real CLI launchers & reword empty-temp step detail**:
  - Added `cli/src/run-temp.ts:1-28` exporting `RUN_TEMP_KINDS` (`deploy`, `prepare-at`, `pack`, `changesets`) and `runScopedTempPrefix(kind, env)` which produces `eight76-<kind>-<runId|executionId>-` when `PROJECTS_RUN_ID` or `PROJECTS_EXECUTION_ID` is set (and preserves `eight76-<kind>-` otherwise).
  - Wired `runScopedTempPrefix` into all four real `mkdtempSync` sites in `cli/src`: `cli/src/deploy.ts:24, 240-248, 431`, `cli/src/release.ts:31, 926-931, 1135-1139, 1499-1502`, and `cli/src/changesets.ts:5, 173-181`.
  - Restricted `isOwnedRunTempPath` (`cli/src/run-finalize.ts:238-278`) to match strictly `eight76-<kind>-<runId|executionId>-<suffix>` for `kind` in `RUN_TEMP_KINDS`, refusing unscoped launcher entries, unknown prefixes, and prefix collisions.
  - Reworded the empty-temp step detail (`cli/src/run-finalize.ts:1551-1557`) to `'No run-named temp entries found (cleanup applies only to run-named launcher entries).'`.
  - Tests: `cli/src/run-finalize.test.ts:313-373, 1924-2037` (exercises real `isolateChangesetsForPackages` and `mkdtempSync` with `runScopedTempPrefix` for all 4 real launcher kinds, unscoped/other-run/collision/non-launcher preservation, and empty-temp detail wording).

- **N06 — Verify imported plan and Run belong to the finalized Run**:
  - Extended `importPlanningFolder` (`apps/api/src/modules/delivery/delivery.plan-import.ts:256-263`) to accept optional `expectRunId` and `expectPlanId`; added pre-write guards (`330-377`) refusing the import with `projects/plan-import-invalid` before any plan, document, or Run writes when `existingRunBySourceRef` or `existingRunByPlan` belongs to a different Run, or when `expectPlanId` does not match `existingPlan`. Also constrained `listRunsByIssue` active-run adoption to `r.id === input.expectRunId` and prevented creating a duplicate Run when `expectRunId` is set (`614-669`).
  - Updated `finalizeRun` (`apps/api/src/modules/delivery/delivery.run-finalize.ts:77-143`) to pass `expectRunId: run.id` and `expectPlanId: run.planId` to `importPlanningFolder`, and after import fail `plan-import` with exact detail `` `plan folder belongs to plan ${importRes.data.planId}, not the Run's plan` `` (or mismatched `runId`) without overwriting `effectivePlanId`, forcing `shouldRemove: false` and `blockedReason`.
  - Tests: `apps/api/src/modules/delivery/__tests__/delivery.run-finalize.test.ts:607-659` (Run pins `plan_A`, folder resolves to `plan_B`: `plan-import` failed with exact detail, `shouldRemove: false`, decisions checked against `plan_A`) and `apps/api/src/modules/delivery/delivery.plan-import.test.ts:1633-1690` (`expectRunId` and `expectPlanId` mismatches refused with zero plan/document/run writes).

### Verification (Fix pass 2)

| Command | Result | Status |
|---|---|---|
| `pnpm --filter @876/projects-api exec prisma validate` | Exit 0 (`The schemas at prisma/schema are valid`) | Observed |
| `pnpm --filter @876/agent-runtime exec vitest run src/run-finalize.test.ts src/cli.test.ts` | Exit 0: 2/2 test files, 37/37 tests passed | Observed |
| `pnpm --filter @876/agent-runtime exec vitest run src/run-finalize.test.ts src/cli.test.ts src/changesets.test.ts src/deploy.test.ts src/release.test.ts` | Exit 0: 5/5 test files, 58/58 tests passed | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.plan-import.test.ts src/modules/delivery/delivery.plan-import-reviews.test.ts src/modules/delivery/__tests__/delivery.run-finalize.test.ts src/modules/delivery/__tests__/delivery.cleanup-receipt.test.ts src/modules/delivery/__tests__/delivery.find-run-by-plan.test.ts src/modules/plans/__tests__/plans.immutability.test.ts src/modules/plans/plan.repository.test.ts src/modules/plans/plan-documents.repository.test.ts src/modules/plans/plan-phases.repository.test.ts src/modules/plans/plan-phases.service.test.ts src/modules/workflows/__tests__/workflows.run-finalize.test.ts src/modules/workflows/__tests__/workflows.service.test.ts` | Exit 0: 12/12 test files, 117 passed, 1 skipped (live-DB test guarded by `PROJECTS_PLANS_DB_TESTS === '1'`) | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.test.ts src/modules/plans/plans.completeness.test.ts src/modules/plans/plans.feedback.test.ts` | Exit 0: 3/3 test files, 108/108 tests passed | Observed |
| `pnpm --filter @876/projects exec vitest run src/boundaries.test.ts src/publication.test.ts` | Exit 0: 2/2 test files, 16/16 tests passed | Observed |
| `NODE_OPTIONS=--max-old-space-size=3072 pnpm --filter @876/agent-runtime typecheck` | Exit 0: 0 errors | Observed |
| `NODE_OPTIONS=--max-old-space-size=3072 pnpm --filter @876/projects typecheck` | Exit 2: 0 errors in Phase 2 files; 1 pre-existing error in untouched `sdk/src/resources/reviews.test.ts:83` | Observed |
| `NODE_OPTIONS=--max-old-space-size=6144 pnpm --filter @876/projects-api typecheck` | Exit 2: 0 errors in all new/modified Phase 2 lines (`delivery.run-finalize.ts`, `delivery.run-finalize.test.ts`, `delivery.plan-import.test.ts`, `plan-phases.repository.ts`, `plan-phases.repository.test.ts`, `plan-phases.service.ts`, `plan-phases.service.test.ts` clean); 266 pre-existing errors in 58 files (unchanged from baseline; 11 pre-existing in untouched lines of `delivery.plan-import.ts`, 3 in `delivery.repository.ts`, 2 in untouched live-DB section of `plan-documents.repository.test.ts:198-199`) | Observed |
| `fleet-reap` | Exit 0 (no hung sessions, orphans, or disk alerts reported) | Observed |
| `next build`, `pnpm agent-tools:build`, `prisma migrate deploy`, live DB tests | Not run (forbidden by `00-shared-rules.md`) | Not run |


## Fix pass 3 (V01)

Addressed finding **V01** from `plans/ecosystem-docs-engine/reports/02-verify-2.md`.

### Changes

- **`cli/src/run-finalize.ts:814-818`**: Deleted the `for (const entry of runEntries)` loop that added `entry.cwd` of managed entries to `ownedPaths`, leaving only records loaded from `owned-worktrees.json`. Managed workers launched inside non-daemon worktrees (or worktrees missing from `owned-worktrees.json`) are no longer classified as `origin: 'daemon'` and are kept on disk and listed in `remaining`.
- **`cli/src/run-finalize.test.ts:601-612, 1881-1884, 2059-2272`**:
  - Updated the two existing daemon-worktree fixtures (`real git worktrees safety` and `F07/N02`) to register their daemon-created worktrees in `owned-worktrees.json`.
  - Added regression test `V01: keeps clean pushed non-daemon worktrees in remaining even when a managed entry ran with cwd inside them` (`cli/src/run-finalize.test.ts:2059-2272`) verifying that managed entries with cwds in clean, pushed `other`, `claude-code`, and `t3` worktrees stay on disk and are listed in `remaining` (both when `owned-worktrees.json` is absent and when it records only a separate daemon-owned worktree).

### Verification (Fix pass 3)

| Command | Result | Status |
|---|---|---|
| `pnpm --filter @876/agent-runtime exec vitest run src/run-finalize.test.ts` | Exit 0: 1/1 test file, 24/24 tests passed | Observed |
| `NODE_OPTIONS=--max-old-space-size=3072 pnpm --filter @876/agent-runtime typecheck` | Exit 0: 0 errors (`tsc --noEmit`) | Observed |
