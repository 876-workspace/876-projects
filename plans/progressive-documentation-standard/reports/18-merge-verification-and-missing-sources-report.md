# Phase 18 report

## Confirm first

- `POST /docs/merge-reconcile` reaches `reconcilePostMerge` through the Docs controller. Signed GitHub merged-PR webhook processing also calls it through `code.processor.ts` and `code.merge-reconciliation.ts`, once per linked Run; the observed paths are flattened to strings. The existing webhook is the automatic merge caller, so no `code_reconcile` call is needed. The MCP `code_reconcile` and `development_reconcile` tools reconcile their own code/development records, not this Docs method.
- The API is deployed by Netlify CLI with `--no-build`; the repository does not establish that a deployed function receives `COMMIT_REF`. Netlify's build-time variable therefore cannot be assumed present for this CLI deployment. The current expression reads `VERCEL_GIT_COMMIT_SHA` or `GITHUB_SHA`.
- `docs_write` sets revision `runId: null` and an execution writer with null ID; the page is associated with the entity and stores source anchors, not a Run ID. Its workspace observation boundary is created by the batch path.
- Coverage reads entity `docDepth` and binding freshness in `docs.coverage.ts`, with page publication information from `listPagesByEntityIds`; it does not currently inspect `unitStatus`.

## Progress

Coverage treats stale units as possibly stale, generator eligibility recognizes `COMMIT_REF`, and `docs_check` accepts explicitly deleted paths and reports their anchored pages. Merge reconciliation handles trusted recorded deletions and renamed-away paths, skips approval-pending pages, and records merge evidence on verified published revisions.

The signed webhook currently discards provider file statuses before invoking Docs; without a corresponding trusted stored GitHub change, the merge cannot reliably distinguish a deleted source from a modified one. Reconciliation therefore skips unit verification in that case. The stored change is not tied to the exact merge SHA, and unchanged anchors are assumed to exist rather than checked against the Git tree. Correctly closing those gaps requires provider evidence from the cross-module caller outside the permitted scope. The requested end-to-end merge/readiness behavior is consequently not fully implemented or verified.

The full Docs test command reported 237 passed, 39 skipped, and four Team authorization tests timed out because the sandbox denied `listen` with `EPERM`. Docker socket access is also denied, so DB integration tests could not run here. Focused API tests passed (33 tests, with 20 rerun after the final deletion-handling adjustment). The MCP Vitest command passed (8 tests), and the MCP type-check passed when rerun separately; an earlier concurrent run exited 137 under resource pressure.

## Continuation

- Updated `reconcileDocsForSignedMerge` in `apps/api/src/modules/code/code.merge-reconciliation.ts` to preserve each PR file's provider status (`added`, `modified`, `removed`, `renamed`, with `previousPath` for renames) and pass `{ path, status, previousPath? }` along with the event's `headRevision` (`pull_request.head.sha`) to `reconcilePostMerge`, while keeping the `string[]` `changedPaths` form working in `apps/api/src/modules/docs/docs.merge.ts`.
- Tied stored change evidence in `reconcilePostMerge` (`apps/api/src/modules/docs/docs.merge.ts`) to the merge event's revision (`mergeRevision`/`headRevision`): reconciliation uses stored change evidence only when its revision matches the event, and otherwise skips unit verification and appends `"Skipped unit verification: change evidence revision does not match the merge revision."` to `warnings` in the result.
- With matching evidence, a merge that removes or renames away a page's source marks the page `stale`; a merge whose changed files do not remove its sources marks written pages `verified` and records `providerMergeRevision` and `observedAt` in `publicationEvidence`; pages awaiting approval (and stub pages) are left untouched (`apps/api/src/modules/docs/docs.merge.repository.ts`).
- Known limitation: unchanged anchors are assumed to exist (no Git-tree existence check was added).
- Added unit and end-to-end tests in `apps/api/src/modules/code/__tests__/code.webhooks.test.ts`, `apps/api/src/modules/docs/__tests__/docs.merge.test.ts`, and `apps/api/src/modules/docs/__tests__/docs.merge.repository.test.ts` covering removed/renamed files marking pages stale, modified files marking pages verified, mismatched revisions verifying nothing and reporting a warning, the legacy path-string caller, and approval-pending pages remaining untouched.

### Observed commands and results

- `pnpm --filter @876/projects-api exec vitest run src/modules/code/__tests__/code.webhooks.test.ts src/modules/docs/__tests__/docs.merge.test.ts src/modules/docs/__tests__/docs.merge.repository.test.ts`
  - Result: 3 test files passed (3), 44 tests passed (44).
- `pnpm --filter @876/projects-api exec vitest run src/modules/docs`
  - Result: Under default uncapped parallelism on the loaded host, 3 tests hit the 10s `beforeEach` import hook timeout (`23 passed | 3 failed | 4 skipped`). Rerunning with `--maxWorkers=2`:
- `pnpm --filter @876/projects-api exec vitest run --maxWorkers=2 src/modules/docs`
  - Result: 26 test files passed, 4 skipped (30 total); 250 tests passed, 39 skipped (289 total). (DB integration test files skipped because `876-projects-issues-test-postgres` is not running.)
- `pnpm --filter @876/projects-api exec vitest run src/modules/code/__tests__/code.processor.test.ts src/modules/code/__tests__/code.webhooks.test.ts && pnpm --filter @876/projects-mcp exec vitest run src/docs-unit-tools.test.ts`
  - Result: API `code` tests: 2 test files passed (2), 45 tests passed (45); MCP `docs-unit-tools` tests: 1 test file passed (1), 8 tests passed (8).

## Orchestrator review (attempt 1)

Built in two parts: codex terra high (attempt 1; it then hit its usage limit during the continuation) and agy2 on Gemini 4 Argon high (continuation). Read by the orchestrator: the webhook now keeps each file's provider status (including renames with `previousPath`); stored evidence is trusted only when its revision equals the merge revision or the PR head (covers squash merges); a mismatch skips unit verification with a warning; removed and renamed-away sources are recorded as deletions and mark pages stale; matching evidence with no removals verifies written pages; approval-pending and stub pages are untouched; `COMMIT_REF` is read first. Re-run (observed): API `src/modules/docs` and `src/modules/code` with `--maxWorkers=2` 42 files / 408 tests passed, 5 files skipped (database integration: Docker socket denied); MCP `docs-unit-tools` 8 passed; `git diff --check` clean. eslint on the changed files reports two `no-explicit-any` errors in `code.webhooks.test.ts` lines 208 and 217, which are older code (commit `e58c01b98`), not this change. Not run: type-checks (host OOM). Known limitation recorded by the worker: unchanged anchors are assumed to exist (no Git-tree check).
