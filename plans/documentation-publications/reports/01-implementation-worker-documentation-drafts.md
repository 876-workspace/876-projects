# Report: Implementation worker documentation drafts

Issue: PROJ-961 · Phase 1 · Branch `fix/implementation-worker-docs-drafts` · Pull request into `main` · Worker: Claude Duet (Opus 5.5)

## Summary

Any delegated worker holding `documentation.propose` can now save documentation with `docs.write`, whatever its Brief kind. Writes from a delegated worker whose grant lacks `documentation.manage` stay Run drafts (`state: 'draft'`, `runId` and `executionId` set, `awaitingApproval: false`) and come back with `draft` receipts; `reconcilePostMerge` promotes them after merge. Orchestrators and people in the web app keep today's behaviour (published, or awaiting approval when `docs.approval` is on).

## Changes

- MCP: `documentationBriefWriteCapability` is renamed `workerDocsWriteCapability` and returns `documentation.propose` for any worker whose capabilities are null or include propose, `documentation.manage` when only manage is held, else null. `docs.write` applies the Brief's `scopePaths` and `forbiddenPaths` when the Brief has scope paths; a Brief without them accepts any repository path (forbidden paths still win). The write summary says "Saved N pages as Run drafts" for draft receipts.
- Server authorization (`POST /projects/:projectId/docs/units`): the `briefKind === 'documentation'` condition is gone. Project match, execution id match and source checks stay. Without `scopePaths`, a source path must pass `normalizeRepositoryPath`.
- Draft-only flag: `docsWriteIsDraftOnly(res)` in the docs controller decides from `res.locals.projectsDelegation` (worker role and no `documentation.manage` in the grant's capabilities, defaulting to the worker role set), never from the body. It is passed as `writeUnits(organizationId, projectId, input, { draftOnly })` to `writeBatch` and into the `publishBatch` hooks with the verified `executionId`.
- Draft behaviour: `publishBatch` resolves the execution's Run before staging; with no Run it fails the batch with "Draft documentation needs a Run; start your session on the Run first." (`projects/invalid-request` through the units service). Draft-only revisions skip `publishRevision` and keep the publication boundary fields. Approval still wins: draft-only plus approval gives `awaitingApproval: true` (with `runId` kept for traceability; `listDraftsForRun` ignores revisions awaiting approval).
- Receipts: `'draft'` added to the receipt status union in `sdk/src/types/docs-units.ts`.
- Delegation preflight: the documentation Brief check now names the missing capability exactly. No check added for implementation Briefs.

## Changed files

- `mcp/src/authorization.ts`, `mcp/src/tool-authorization.ts`, `mcp/src/tool-authorization.test.ts`
- `mcp/src/docs-unit-tools.ts`, `mcp/src/docs-unit-tools.test.ts`
- `apps/api/src/modules/delivery/delivery.worker-authorization.ts`, `apps/api/src/modules/delivery/delivery.delegation-service.ts`, `apps/api/src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts`
- `apps/api/src/modules/docs/docs.controller.ts`, `docs.units.ts`, `docs.units.repository.ts`, `docs.unit-publication.repository.ts`
- `apps/api/src/modules/docs/__tests__/docs.unit-publication.repository.test.ts`, `docs.units.repository.test.ts`, `docs.merge.test.ts`, `docs.write-draft-only.test.ts` (new)
- `sdk/src/types/docs-units.ts`

## Verification

Run after `pnpm install --frozen-lockfile` and `pnpm --filter ./apps/api generate` (local Prisma client generation only, no database).

- `cd apps/api && pnpm exec vitest run --config vitest.config.ts src/modules/docs/__tests__/docs.unit-publication.repository.test.ts src/modules/docs/__tests__/docs.write-draft-only.test.ts src/modules/docs/__tests__/docs.units.repository.test.ts src/modules/docs/__tests__/docs.merge.test.ts src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts`: 5 files, 81 tests passed.
- `cd mcp && pnpm exec vitest run src/docs-unit-tools.test.ts`: passed (24 tests).
- `cd mcp && pnpm exec vitest run src/tool-authorization.test.ts`: the 5 new `docs.write authority for workers` tests pass. The 9 older tests in `registered tool authority` fail with `TypeError: Cannot read properties of undefined (reading 'push')` inside zod's JSON Schema conversion while building the MCP server. They fail the same way on the base branch without this change, so the failure is pre-existing and not caused by this phase.
- Prettier and ESLint on the changed files: clean (one pre-existing unused-variable warning in `docs.units.ts`).

Checks not run: the full test suite and a repository-wide `tsc` (excluded by the runbook); database-backed integration tests (`*.integration.test.ts`, no database in this environment).

## Deviations

- The Brief says `documentationBriefWriteCapability` has one caller. It has two: `mcp/src/tool-authorization.ts` and `mcp/src/docs-unit-tools.ts` (the `docs.write` handler, which enforces project and source scope). `docs-unit-tools.ts` and its test are outside the Brief's edit list but had to change to keep the rename compiling and to apply the same scope rule as the server. The handler's write summary also reports draft receipts.
- `docs.merge.test.ts` and the new `docs.write-draft-only.test.ts` are tests for the post-merge promotion and the controller decision the Brief asks for.
- Draft-only plus approval keeps `runId` on the revision; the Brief only fixes `awaitingApproval: true`. Merge reconcile still skips it because `listDraftsForRun` filters on `awaitingApproval: false`.
- Work happens in `876-workspace/876-projects`, as in earlier Duet deliveries, at the owner's instruction; the Brief names `raheemja/876-projects`.

## Known limitations

- The worker role is read as `claims.scopeRole ?? 'worker'`; a delegated token without a scope role is treated as a worker, so it writes drafts unless it holds `documentation.manage`.
- Draft-only writes need the execution to belong to a Run; sessions not on a Run get the Run message.
