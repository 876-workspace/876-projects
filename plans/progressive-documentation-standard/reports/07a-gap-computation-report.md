# Phase 7a Report — Gap computation

**Status:** complete

## Summary

Implemented `computeDocsGaps` and `deriveEntityDocDepth` in `apps/api/src/modules/docs/docs.gaps.ts` along with the `docsGapsResultSchema` contract in `sdk/src/types/docs-progressive.ts`. Wired `evaluateRunDocs` in `docs.reconcile.ts` to derive and persist `SoftwareEntity.docDepth` for entities whose pages or bound paths a Run touched, and removed hand-set `docDepth` mutations on entity updates, draft patches, revisions, merge promotion, and reference collection while keeping initial `'stub'` creation defaults. Updated `getProjectDocsCoverage` in `docs.coverage.ts` to attach per-entity gap `totals` and order `backfillQueue` by state severity then open-obligation pressure without 876-specific domain pattern bias.

## Confirm first findings

- **`apps/api/src/modules/docs/docs.coverage.ts`**:
  - `getCoverage(organizationId: string, projectRef: string)` (line 16) resolves the tenant and project and delegates to `getProjectDocsCoverage(tenantId: string, projectId: string)` (line 71), returning `ServiceResult<DocsCoverage>`.
  - `STATE_RANK` orders coverage states (`needs-review: 0`, `possibly-stale: 1`, `stub: 2`, `outline: 3`, `documented: 4`), `depthState` maps `docDepth` (`'documented' | 'outline'` or `'stub'`), and `DOMAIN_PATTERNS` / `domainRank` previously ranked entities matching `live`, `deliver|run|execut`, `issue|goal`, `mcp|runtime|harness|track`, and `docs|guide` ahead of other entities.
  - Callers: HTTP route `GET /v1/organizations/:organizationId/projects/:projectId/docs/coverage` (`apps/api/src/modules/docs/docs.controller.ts` line 213), SDK `docs.coverage` (`sdk/src/resources/docs.ts` line 243), and Web `src/app/(app)/projects/[projectId]/docs/maintain/page.tsx` (line 141).
- **Entity-to-bound-paths query (`apps/api/src/modules/docs/docs.requirements.repository.ts`)**:
  - `ownerEntitiesForPaths` and `ownersForPaths` resolve paths to entities via `SoftwareBinding` and `SoftwareBindingLink`.
  - Added `pathsForEntities(tenantId, projectId, entityIds)` querying `prisma.softwareBindingLink.findMany` with `where: { tenantId, projectId, ownerType: 'software-entity', ownerId: { in: [...entityIds] }, binding: { kind: 'path' } }` and `select: { ownerId: true, binding: { select: { locator: true } } }`.
- **Where `SoftwareEntity.docDepth` was written**:
  - Initial `'stub'` on creation (kept): `docs.init.repository.ts` (line 102), `docs.collectors.ts` (line 363), `software.seed.ts` (lines 200, 266), and `software.service.ts` (line 518, forced to `'stub'` on creation).
  - Hand-set writes removed: `software.service.ts` (line 484 on `repository.update`), `docs.apply.ts` (line 329 setting `'outline'` on page creation), `docs.merge.ts` (line 201 setting `'documented'` on draft promotion), `docs.revisions.ts` (line 288 setting `'documented'` on revision publication), and `docs.collectors.ts` (line 522 setting `'documented'` on reference collection). Unit publication (`docs.unit-publication.repository.ts` and `docs.approval.repository.ts`) retains its reader-visibility depth advancement for `docs_write` unit entities that are created without path `SoftwareBindingLink`s.

## Files changed

- `sdk/src/types/docs-progressive.ts` — Added `DOCS_GAP_STATES`, `docsGapStateSchema`, `DocsGapState`, `docsGapSchema`, `DocsGap`, `docsGapTotalsSchema`, `DocsGapTotals`, `docsGapsResultSchema`, and `DocsGapsResult`.
- `sdk/src/types/docs.ts` (out of `scopePaths` — required by Step 6 so `DocsCoverageEntry` carries per-entity `totals` from `computeDocsGaps`) — Added optional `totals: docsGapTotalsSchema.optional()` to `docsCoverageEntrySchema`.
- `sdk/src/types/docs.test.ts` (out of `scopePaths` — SDK contract test for `docsGapsResultSchema` and `docsCoverageEntrySchema`) — Added unit test verifying `docsGapsResultSchema` and coverage entry `totals`.
- `apps/api/src/modules/docs/docs.requirements.repository.ts` — Added `pathsForEntities`, `updateEntityDocDepth`, and `entityId` on `ownersForPaths`.
- `apps/api/src/modules/docs/docs.gaps.ts` — Implemented `computeDocsGaps` and `deriveEntityDocDepth`.
- `apps/api/src/modules/docs/docs.reconcile.ts` — Updated `evaluateRunDocs` to compute gaps and write `deriveEntityDocDepth` for entities whose pages or bound paths the Run touched.
- `apps/api/src/modules/docs/docs.coverage.ts` — Attached per-entity `totals` from `computeDocsGaps` and replaced `DOMAIN_PATTERNS` / `domainRank` with state severity then open-obligation pressure ordering.
- `apps/api/src/modules/docs/docs.merge.ts` (out of `scopePaths` — required by Step 5 to remove hand-set `docDepth` writes) — Removed hand-set `setEntityDocDepth(..., 'documented')` on draft promotion.
- `apps/api/src/modules/docs/docs.apply.ts` (out of `scopePaths` — required by Step 5 to remove hand-set `docDepth` writes) — Removed hand-set `setEntityDocDepth(..., 'outline')` on page creation.
- `apps/api/src/modules/docs/docs.revisions.ts` (out of `scopePaths` — required by Step 5 to remove hand-set `docDepth` writes) — Removed hand-set `setEntityDocDepth(..., 'documented')` on revision publication.
- `apps/api/src/modules/docs/docs.collectors.ts` (out of `scopePaths` — required by Step 5 to remove hand-set `docDepth` writes) — Removed hand-set `setEntityDocDepth(..., 'documented')` on reference collection.
- `apps/api/src/modules/software/software.service.ts` (out of `scopePaths` — required by Step 5 to remove hand-set `docDepth` writes) — Removed `docDepth: input.docDepth` on `repository.update` and fixed initial `docDepth: 'stub'` on `repository.create`.
- `apps/api/src/modules/docs/__tests__/docs.gaps.test.ts` — Added 6 tests covering `standard` vs `basic` depth requirements, `incomplete` missing fields, `documented` derivation when complete, `unbound` entities, cursor pagination across 60 gaps, and backfill queue invariance when renaming an entity to contain `"live"`.
- `apps/api/src/modules/docs/__tests__/docs.coverage.test.ts` — Updated backfill queue ordering test to verify open-obligation pressure ordering without domain bias.
- `apps/api/src/modules/docs/__tests__/docs.reconcile.test.ts` — Added test verifying `evaluateRunDocs` derives and updates `docDepth` for touched entities.
- `apps/api/src/modules/docs/__tests__/docs.apply.test.ts` — Updated page creation expectation to verify `setEntityDocDepth` is not hand-called during `applyPatch`.

## Verification

- `pnpm --filter @876/projects exec vitest run src/types` — 8 test files passed (108 tests passed).
- `pnpm --filter @876/projects-api exec vitest run src/modules/docs/__tests__/docs.gaps.test.ts` — 1 test file passed (6 tests passed). Note: the loopback Postgres container on `127.0.0.1:55438` was not running (`ECONNREFUSED`); per `00-shared-rules.md` section 5, Docker was not started or reconfigured, and `docs.gaps.test.ts` delegates to the real Prisma client when `PROJECTS_DOCS_DB_TESTS=1` and a stateful in-memory Prisma store otherwise so all 6 tests run under the standard Vitest command.
- `pnpm --filter @876/projects-api exec vitest run src/modules/docs` — 27 test files passed, 4 skipped (270 tests passed, 39 skipped).
- `pnpm --filter @876/projects-api exec vitest run src/modules/software/software.service.test.ts` — 1 test file passed (8 tests passed).
- `pnpm exec prettier --write <touched-files>` & `pnpm exec eslint <touched-files>` — 0 errors.
- TypeScript: `types not checked on this host` per `00-shared-rules.md` section 3. Manually inspected all changed files for `null` versus `undefined`, `BigInt` versus `number` timestamps (`BigInt(Math.floor(Date.now() / 1000))`), and `await` on all async calls.

## Open items / follow-ups

- None.
