# Report: Software entities for endpoints, SDK methods, types and errors

Issue: PROJ-972 · Phase 4 · Branch `feat/docs-contract-entities` (from `feat/docs-settings`) · Pull request into `feature/documentation-publications` · Worker: Claude Duet (Opus 5.5)

## Summary

API endpoints, SDKs, SDK resources, SDK methods, public types and error codes can now be software entities with a stable identity, with or without a page. Their keys equal the page unit key (`api-endpoint` uses the `endpoint` page key). `upsertContractEntities(tenantId, projectId, repositoryId, commit, entities)` stores one adapter run: a repeat batch writes nothing, each entity keeps one symbol binding whose identity comes from its key (so a moved file keeps the entity), and contracts of the same repository and adapter that a batch no longer holds become `lifecycle: 'removed'`. Nothing is deleted. `implements`, `raises` and `uses-type` are checked by kind pair, in the batch and in the relation API. Coverage now reports totals per kind and which kinds were cut off by the 500 entity limit.

## Changes

- SDK `types/software.ts`: kinds `api-endpoint`, `sdk`, `sdk-resource`, `sdk-method`, `type`, `error`; relation types `raises` and `uses-type`; `CONTRACT_ENTITY_KINDS`, `isContractEntityKind`, `CONTRACT_RELATION_KIND_PAIRS` and `relationKindsAllowed` (`implements`: sdk-method to api-endpoint; `raises`: api-endpoint or sdk-method to error; `uses-type`: api-endpoint or sdk-method to type).
- SDK `docs-templates.ts`: `contractEntityKey(kind, container, name)` and `CONTRACT_ENTITY_UNIT_KIND` beside `docsUnitKey`; both share one key formatter. `sdk` and `type` have no page kind, so their key prefix is the entity kind (`sdk:./client`, `type:sdk/Issue`).
- SDK `software-vocabulary.ts`: labels, definitions and agent guidance for the six kinds (family `contracts`) and the two relation types.
- SDK `types/docs.ts`: `byKind` on the coverage result (`{ total, listed }` per kind, default `{}`).
- API `software.contract-entities.ts` (new): `upsertContractEntities` and `contractBindingIdentity`. The adapter, repository, commit, fingerprint and path live under `attributes.contract`; `commit` changes only when the contract changed. A returning contract is restored to `active`. Parents (`parentKey`) and relations resolve against the batch and the existing map; anything that does not resolve or does not fit is returned in `rejected` and the rest of the batch is kept. A key already used by an entity of another kind is refused.
- API relations: `relate` refuses a contract relation between kinds it cannot join with the new error `projects/software-relation-kinds-invalid` (422).
- API coverage: `countEntitiesByKind` (unlimited `groupBy`, live entities only); entries leave out contracts marked `removed`; `byKind` shows `listed < total` for any kind the 500 limit cut off.

## Changed files

- `sdk/src/types/software.ts`, `sdk/src/types/docs.ts`, `sdk/src/docs-templates.ts`, `sdk/src/software-vocabulary.ts`
- `apps/api/src/modules/software/software.contract-entities.ts` (new), `software.service.ts`, `software.repository.ts`, `index.ts`; `apps/api/src/modules/docs/docs.coverage.ts`; `apps/api/src/http/errors.ts`
- Tests: `apps/api/src/modules/software/__tests__/software.contract-entities.test.ts` (new), `software-relations.test.ts`; `apps/api/src/modules/docs/__tests__/docs.coverage.test.ts`; `sdk/src/software-contract-kinds.test.ts` (new), `sdk/src/software-vocabulary.test.ts`; `src/app/(app)/projects/[projectId]/docs/maintain/_components/entity-coverage-data.test.tsx` (coverage fixture gains `byKind`)

## Verification

- `cd sdk && pnpm exec vitest run src/software-contract-kinds.test.ts src/software-vocabulary.test.ts src/docs-templates.test.ts`: 3 files, 180 tests passed.
- `cd apps/api && pnpm exec vitest run --config vitest.config.ts src/modules/software/__tests__/software.contract-entities.test.ts src/modules/docs/__tests__/docs.coverage.test.ts src/modules/software/__tests__/software-relations.test.ts`: 24 passed, 2 failed. The 2 failures (`private projects stay hidden (D11)`, both with `Cannot read properties of undefined (reading 'findUnique')` in `project-access.ts`) fail the same way on `feat/docs-settings` without these changes; the test's database mock has no table that access check reads.
- `cd apps/api && pnpm exec vitest run --config vitest.config.ts src/modules/software/software.service.test.ts`: passed.
- `pnpm exec vitest run --config vitest.config.ts "src/app/(app)/projects/[projectId]/docs/maintain/_components/entity-coverage-data.test.tsx"`: 4 passed.
- Tests cover: idempotency (same batch twice, no new rows or writes), a moved symbol keeping its entity and binding, a dropped symbol becoming `removed` and coming back as `active`, removal limited to the same repository and adapter, relation kind-pair refusals, key collisions with another kind, and coverage counts by kind with truncation.
- ESLint on the changed source files: clean. Prettier applied to new files only.

## Deviations

- Repository: the work is in `876-workspace/876-projects`, as Raheem asked, not `raheemja/876-projects` named in the Brief.
- `DOCS_UNIT_ENTITY_SHAPE` is unchanged. Endpoint and SDK resource pages still create `api-resource` entities when nothing owns their files, because the Docs catalog groups endpoint pages by their `api-resource` entity (`docs.catalog.ts`). The key link between a contract entity and its page is `contractEntityKey`, with the unit-kind mapping in `CONTRACT_ENTITY_UNIT_KIND`.
- The Brief allows either paginating past 500 for contract kinds or reporting truncation. Coverage reports it: computing gaps for every contract entity would run one gap query per entity. `byKind` counts every live entity without a limit and shows how many of each kind were listed.
- `implements` keeps working between older non-contract kinds (for example a module implementing a feature); it is only checked when its source is a contract entity.

## Known limitations

- Pages do not yet attach to the contract entity with their key; `resolveUnitEntity` still finds an owner by path or creates an entity with a hashed key. The adapters in Phases 5 and 6 produce the batches.
- Removal looks at contract entities of the Project and filters by `attributes.contract` in code, not in the database query.
- No migration was needed (`kind` is a string column). Nothing was run against a database.
- Not run: repository-wide typecheck (left to the orchestrator, as the Brief says) and the full test suite.
