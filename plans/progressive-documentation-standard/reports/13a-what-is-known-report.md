# Phase 13a Report: What is known

## Confirm first checks

1. **Brief context and Execution/Run context builders in `apps/api/src/modules/delivery/delivery.context-service.ts`**:
   - Brief context is built by `getBriefContext` (returning `BriefContextPayload`, `object: 'projects.brief-context'`, with `docs: docs.BriefDocs` and `markdown` containing `docs.formatBriefDocs(briefDocs)`).
   - Run context is built by `getRunContext` (returning `RunContextPayload`, `object: 'projects.run-context'`, with `markdown`), and we added `getExecutionContext` (returning `ExecutionContextPayload`, `object: 'projects.execution-context'`, with `known?: docs.KnownContext` and `markdown`) to `delivery.context-service.ts` so both Execution and Run context builders include `known` and `formatKnown(known)` when the Docs & Software module is enabled.
2. **What `software_context` returns and which service function builds it**:
   - The MCP `software_context` tool (`mcp/src/software-tools.ts`) queries `software.service.list` (`searchSoftwareEntities` in `apps/api/src/modules/software/software.service.ts`) and `software.service.detail` to return up to 3 entities (`id`, `key`, `name`, `kind`, `summary`, `verificationState`, `docPageId`, `parentEntityId`, `bindings`, `relations`, `recentRuns`).
   - For path-to-owner entity resolution (longest path binding locator wins), `apps/api/src/modules/docs/docs.requirements.repository.ts` provides `ownerEntitiesForPaths(db, tenantId, projectId, paths)`, which `knownForPaths` reuses directly.
3. **How governing Decisions of an entity are listed**:
   - Reverse lookup on `DecisionReference` with `targetType: 'software-entity'` and `relation: 'governs'` (`listForTarget` in `apps/api/src/modules/delivery/delivery.decision-references.ts`, backed by `listReferencesToTarget` on `prisma.decisionReference`). In `knownForPaths`, we batch-query `prisma.decisionReference.findMany` for `tenantId`, `targetType: 'software-entity'`, `targetId: { in: entityIds }`, `relation: 'governs'`, and `decision: { status: 'accepted' }`, selecting only `id`, `number`, `title`, and `status`.
4. **Where a Brief's scope paths and an Execution's changed paths are available**:
   - In `getBriefContext`, the Brief's scope paths are on `briefRow.scopePaths` (normalized through `docs.scopeLiteralPrefix`).
   - In `getExecutionContext`, when `executionRow.briefId` resolves a Brief (`briefRow`), its `briefRow.scopePaths` (normalized through `docs.scopeLiteralPrefix`) are used; otherwise the Run's recorded changed paths from `software.listRunChanges(tenant.id, run.data.id)` (`change.changedPaths.map(entry => entry.path)`) are used.

## Summary

- Created `apps/api/src/modules/docs/docs.known.ts` exporting `KNOWN_MAX_ENTITIES` (`10`), `KNOWN_MAX_PAGES_PER_ENTITY` (`8`), `KnownEntity`, `KnownContext`, `knownForPaths`, and `formatKnown`, using the verbatim heading and templates from `plans/progressive-documentation-standard/guidance/agent-text.md` §13.
- Re-exported `scopeLiteralPrefix` from `./docs.brief.js` and `KNOWN_MAX_ENTITIES`, `KNOWN_MAX_PAGES_PER_ENTITY`, `knownForPaths`, `formatKnown`, `KnownContext`, and `KnownEntity` from `apps/api/src/modules/docs/index.ts`.
- Added `knownEntitySchema`, `KnownEntity`, `knownContextSchema`, `KnownContext`, `executionContextSchema`, and `ExecutionContext` to `sdk/src/types.ts`, and added optional `known: knownContextSchema.optional()` to `briefContextSchema` and `runContextSchema`.
- Integrated `knownForPaths` and `formatKnown` into `getBriefContext`, `getExecutionContext`, and `getRunContext` in `apps/api/src/modules/delivery/delivery.context-service.ts`, gated on `software.softwareModuleEnabled(tenant.id)` and placing `formatKnown(known)` directly before `docs.formatBriefDocs(briefDocs)` (`## Docs you must publish`) in `getBriefContext`.
- Added unit and context-integration tests in `apps/api/src/modules/docs/__tests__/docs.known.test.ts`.

## Files changed

- `apps/api/src/modules/docs/docs.known.ts` — new module implementing `knownForPaths` and `formatKnown` with entity cap (`10`), per-entity page cap (`8`), accepted governing Decisions, and `undecided` extraction from `fields` (`business-rule` with `status === 'undefined'` and `openQuestions`) without loading prose sections.
- `apps/api/src/modules/docs/index.ts` — exported `scopeLiteralPrefix`, `KNOWN_MAX_ENTITIES`, `KNOWN_MAX_PAGES_PER_ENTITY`, `knownForPaths`, `formatKnown`, `KnownContext`, and `KnownEntity`.
- `apps/api/src/modules/delivery/delivery.context-service.ts` — integrated `known` into `getBriefContext`, `getRunContext`, and `getExecutionContext` (`ExecutionContextPayload`), gated by `software.softwareModuleEnabled(tenant.id)`.
- `sdk/src/types.ts` — added `knownEntitySchema`, `KnownEntity`, `knownContextSchema`, `KnownContext`, `executionContextSchema`, `ExecutionContext`, and optional `known` on `briefContextSchema` and `runContextSchema`.
- `apps/api/src/modules/docs/__tests__/docs.known.test.ts` — added 7 unit tests covering entity formatting, 12-entity truncation, empty-scope message, prose-body exclusion, Brief context ordering before "Docs you must publish", module-off omission, and Execution context path resolution with and without a Brief.

## Verification

- `pnpm --filter @876/projects-api exec vitest run src/modules/docs src/modules/delivery/delivery.context-service.test.ts` — **PASS** (`30 passed | 4 skipped (34)` test files; `301 passed | 39 skipped (340)` tests, including `7 passed` in `src/modules/docs/__tests__/docs.known.test.ts`).
- `pnpm exec prettier --write apps/api/src/modules/docs/docs.known.ts apps/api/src/modules/docs/index.ts apps/api/src/modules/docs/__tests__/docs.known.test.ts apps/api/src/modules/delivery/delivery.context-service.ts sdk/src/types.ts` — **PASS**.
- `pnpm exec eslint apps/api/src/modules/docs/docs.known.ts apps/api/src/modules/docs/index.ts apps/api/src/modules/docs/__tests__/docs.known.test.ts apps/api/src/modules/delivery/delivery.context-service.ts sdk/src/types.ts` — **PASS** (`0 errors, 1 pre-existing warning`).
- `pnpm test:api:delivery-db` — **could not run here** (loopback Postgres `876-projects-issues-test-postgres` on `127.0.0.1:55438` is not running and host available RAM is ~904 MB, below the 1200 MB threshold in `00-shared-rules.md`).
- Typecheck: **types not checked on this host** per `00-shared-rules.md`; manually inspected all touched files for `null` vs `undefined`, `BigInt` vs `number`, and `await`.

## Decisions made

- None beyond the brief.

## Known limitations / notes for dependent briefs

- `knownForPaths` normalizes input paths via `scopeLiteralPrefix` and queries only the `fields` section (`where: { key: 'fields' }`) of active unit pages so prose page bodies are never loaded from the database or included in context payloads.
- Phase 13b ("Do next") can import `knownForPaths` / `formatKnown` from `../docs/index.js` and extend `delivery.context-service.ts` alongside the `known` block.

## Fix pass

Cause: `delivery.context-service.ts` now calls `software.softwareModuleEnabled` and `docs.knownForPaths`, which reached Prisma in tests that mocked only the older calls (24 failures in `delivery.brief-context`, `delivery.brief-snapshots`, `delivery.takeover`).

- Mocks fixed (no call made optional): `../../software/index.js` mocked with `softwareModuleEnabled` and `listRunChanges` in all three files; `../../docs/index.js` mocks gained `scopeLiteralPrefix`, `knownForPaths`, `formatKnown` in brief-context and brief-snapshots.
- Added two tests in `delivery.brief-context.test.ts`: known block appears before the docs section when Documentation is on (and `known` is in the payload); no `known` field or block when it is off.
- Context payload types: the `known?:` / `known:` lines in `delivery.context-service.ts` and `sdk/src/types.ts` sit on different types (Run, Execution, Brief context) and are not duplicates; no change.

Commands and results (all observed):
- `cd apps/api && pnpm exec vitest run src/modules/docs src/modules/delivery --maxWorkers=2`: 88 files passed, 18 skipped; 1113 tests passed, 162 skipped.
- `cd sdk && pnpm exec vitest run`: 207 files passed; 1990 tests passed.
- `prettier --write` on the three test files: run. Types not checked on this host.
