# Software entities for endpoints, SDK methods, types and errors

Issue: PROJ-972 · Plan: Developer documentation publications and source discovery, Phase 4 · Worker: Codex Sol medium
Decisions: D05

## Objective

Every API endpoint, SDK, SDK resource, SDK method, public type and error code can exist as a software entity with a stable identity, whether or not a page documents it.

## Where you work

Worktree `/root/wt/docs-publications`, branch `feat/docs-contract-entities` from the integration branch `feat/documentation-publications`. Do not commit; the orchestrator commits after review and opens the PR into the integration branch. Edit `sdk/src/types/software.ts`, `apps/api/src/modules/software/`, `sdk/src/docs-templates.ts` (`DOCS_UNIT_ENTITY_SHAPE`), `apps/api/src/modules/docs/docs.coverage.ts`, a migration only if a column is needed, and tests.

## Current code

- `SOFTWARE_ENTITY_KINDS` in `sdk/src/types/software.ts` (line 18): `system`, `capability`, `setting`, `lifecycle`, `application`, `area`, `subsystem`, `feature`, `module`, `component`, `service`, `api-resource`, `data-model`, `workflow`, `business-rule`, `worker`, `ui-surface`, `integration`, `package`. `SoftwareEntity.kind` is a string column.
- `SoftwareBinding` (`software.prisma`) holds `identityKey` (unique per tenant), `symbolName`, `symbolKind`, `contractFingerprint`. `software.binding-identity.ts` builds identity keys; `software.binding-repair.repository.ts` handles moves.
- `SoftwareEntityRelation` has a free `type` and a unique `(from, to, type)`.
- `docsUnitKey(kind, container, name)` in `docs-templates.ts` (line 2164) builds unit keys such as `endpoint:apps/api/GET /v1/issues`.
- `docs.coverage.ts` counts entities up to `DOCS_COVERAGE_ENTITY_LIMIT` (500).

## Target shape

1. Add `api-endpoint`, `sdk`, `sdk-resource`, `sdk-method`, `type`, `error` to `SOFTWARE_ENTITY_KINDS`.
2. Canonical keys equal the page unit key for the matching unit kind (`api-endpoint` ↔ `endpoint`), so an entity and its page share one key. A helper `contractEntityKey(kind, container, name)` lives beside `docsUnitKey`.
3. `upsertContractEntities(tenantId, projectId, repositoryId, commit, entities[])`: idempotent on key; creates or reuses a `SoftwareBinding` per entity (identity from symbol, not path); updates `contractFingerprint`; sets `lifecycle: 'removed'` for entities of the same repository and adapter that the batch no longer contains; never deletes.
4. Relation types `implements` (SDK method to endpoint), `raises` (endpoint or method to error), `uses-type` (method or endpoint to type), validated by kind pair.
5. Coverage counts per kind and lifts the 500 limit for contract kinds by paginating, or reports the truncation explicitly.

## Tests

Idempotency (same batch twice, no new rows), a moved symbol keeps its entity, a dropped symbol becomes `removed`, relation kind-pair validation, coverage counts by kind. Run only the test files you changed or added (`pnpm vitest run <files>`). No full suite, no repository-wide `tsc`; the orchestrator runs one typecheck at the end of the delivery.

## Out of scope

The adapters that produce batches (Phases 5 and 6).

## Report

Write `plans/documentation-publications/reports/04-contract-entity-kinds.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations.
