# Software entities for endpoints, SDK methods, types and errors

Issue: PROJ-972 · Plan: Developer documentation publications and source discovery, Phase 4 · Worker: Claude Duet (Opus 5.5)
Decisions: D05

## Objective

Every API endpoint, SDK, SDK resource, SDK method, public type and error code can exist as a software entity with a stable identity, whether or not a page documents it.

## Where you work

Repository `raheemja/876-projects`. Create branch `feat/docs-contract-entities` from `origin/feat/docs-settings` (the previous phase's branch, so you build on its code). Commit, push and open one pull request from `feat/docs-contract-entities` into `feature/documentation-publications`. Follow the Duet working rules in `plans/documentation-publications/runbook.md`. Edit `sdk/src/types/software.ts`, `apps/api/src/modules/software/`, `sdk/src/docs-templates.ts` (`DOCS_UNIT_ENTITY_SHAPE`), `apps/api/src/modules/docs/docs.coverage.ts`, a migration only if a column is needed, and tests.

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

Idempotency (same batch twice, no new rows), a moved symbol keeps its entity, a dropped symbol becomes `removed`, relation kind-pair validation, coverage counts by kind. Run only the test files you changed or added (`pnpm vitest run <files>`). No full suite, no repository-wide `tsc`; the orchestrator runs one typecheck at the end of the delivery. A test that needs a database you do not have is reported as not run, with the reason.

## Out of scope

The adapters that produce batches (Phases 5 and 6).

## Report

Write `plans/documentation-publications/reports/04-contract-entity-kinds.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations. Commit the report on your branch with the code, in its own `docs(plans):` commit.
