# Report: Docs check based on discovered entities

Issue: PROJ-974 · Phase 11 · Branch `feat/docs-entity-check` (from `feat/docs-error-coverage`) · Pull request into `feature/documentation-publications` · Worker: Claude Duet (Opus 5.5)

## Summary

`docs.check` now turns changed paths into the exact documentation work. The MCP tool runs discovery first and stores the touched containers' contracts, then the API maps each changed path to the contract entities bound to it and returns `affectedEntities`, `requiredChanges` (entity, create, update or verify, the publication with its slug and whether it exists, missing template fields, a compact template and the reason), `unrelatedGaps` (a count and the first 20, never blocking) and `completionBlocked`. An affected SDK method also requires the types it uses that have no page, the endpoint it implements when that endpoint is undocumented, and the new error codes that endpoint raises; an affected endpoint requires its new error codes. Nothing else. Path rules still apply to kinds discovery does not cover. `docs.write` provisions the reference publication a page needs when it is missing, and the post-merge reconcile no longer promotes a draft whose contract changed after the draft was written: it lists it as outdated and marks the page possibly stale.

## Changes

- SDK:
  - `sdk/src/types/docs-units.ts`: the check result gains `affectedEntities`, `requiredChanges`, `unrelatedGaps` and `completionBlocked` (all defaulted, so older callers still parse); `DocsCheckUnitsResult` is exported.
  - `sdk/src/docs-rules.ts`: `DOCS_DISCOVERED_UNIT_KINDS` (endpoint, SDK resource, SDK method, type, error), the kinds whose requirements come from discovery.
  - `sdk/src/types/docs.ts`: the merge result gains `outdatedDrafts`.
- API:
  - `docs.requirements.entities.ts` (new): `entitiesForPaths` (bindings whose locator is a changed path, through their entity links), `planRequiredChanges` (the pure planner), `entityCheck` (relations two hops deep, coverage states from Phase 10, publications, pages with drafts; unrelated gaps are missing or outdated items outside the required set), `outdatedDrafts`.
  - `docs.units.ts`: `checkUnits` runs the entity check, drops path-rule requirements of discovered kinds for paths that bind to discovered entities, and returns the new fields. `writeUnits` provisions the subject-less reference publication of each reference kind in the batch before writing (`referencePublicationKinds`).
  - `docs.merge.ts` and `docs.merge.repository.ts`: outdated drafts are skipped, listed in `outdatedDrafts`, and their page's live sections are marked possibly stale.
  - Migration `20261219180000_docs_type_pages`: the page-to-publication trigger's kind map now sends `type` pages to the SDK reference (Phase 9 added the kind; without this a type page would join the knowledge base).
- MCP (`mcp/src/docs-unit-tools.ts`): `docs.check` stores discovered contracts before calling the API (Phase 5 did it after), and prints one line per required change with its publication, missing fields and reason, the completion block, and the unrelated gap count (`requiredChangeLines`).

## Changed files

- `sdk/src/types/docs-units.ts`, `sdk/src/types/docs.ts`, `sdk/src/docs-rules.ts`
- `apps/api/src/modules/docs/docs.requirements.entities.ts` (new), `docs.units.ts`, `docs.merge.ts`, `docs.merge.repository.ts`; `apps/api/prisma/migrations/20261219180000_docs_type_pages/migration.sql` (new)
- `mcp/src/docs-unit-tools.ts`
- Tests: `apps/api/src/modules/docs/__tests__/docs.requirements.entities.test.ts` (new), `docs.set-key-sql.test.ts` (new), `docs.units.test.ts`, `docs.merge.test.ts`; `mcp/src/docs-required-changes.test.ts` (new), `mcp/src/docs-unit-tools.test.ts`

## Verification

- `cd apps/api && pnpm exec vitest run --config vitest.config.ts src/modules/docs/__tests__/docs.units.test.ts src/modules/docs/__tests__/docs.requirements.entities.test.ts src/modules/docs/__tests__/docs.merge.test.ts src/modules/docs/__tests__/docs.set-key-sql.test.ts`: 41 passed. These cover: one changed SDK method yields that method, its new type, its undocumented endpoint and that endpoint's new error code, and nothing else (a type and an error that already have pages are left out); a missing SDK reference is reported with `exists: false` for provisioning; unrelated gaps are listed and `completionBlocked` is false under a gate once the affected entity has a draft, and true while it has none; a draft whose entity changed after it was written is not promoted; the migration's kind map matches the SDK's doc sets for every unit kind; the provisioning kinds of a write batch.
- `cd mcp && pnpm exec vitest run src/docs-unit-tools.test.ts src/docs-required-changes.test.ts src/discovery/`: 44 passed.
- `cd sdk && pnpm exec vitest run src/docs-requirements.test.ts src/docs-templates.test.ts`: 202 passed.
- Type check of the touched files (API, SDK, MCP; filtered to changed paths): no new errors. `mcp/src/docs-unit-tools.ts` keeps its seven zod-version errors from the base branch. ESLint: one warning on an unchanged line. Prettier: clean except `docs.merge.repository.ts`, unformatted on the base branch and left as is.

Not run:

- The migration was not applied to any database (no database here, and the task limits forbid applying migrations).
- `docs.units.integration.test.ts` and the merge repository integration tests need a database.

## Deviations

- Repository: `876-workspace/876-projects`, as in earlier phases.
- Finalize: post-merge reconcile runs in the API on the provider's merge event, where no checkout exists, so it cannot run the adapters on the merge commit. Discovery runs in the agent session on each `docs.check` and `docs.init`, and the reconcile compares the entity's last discovery time with the draft's creation time to find drafts written against an older contract. An outdated draft is not given a new revision state (that would change every reader of draft states); it stays a draft, is listed in `outdatedDrafts`, and its page's sections are marked possibly stale, which Phase 10 coverage reads as `outdated`.
- `docs.write` provisions publications by unit kind with no subject. The database trigger from Phase 2 already provisions the same publication on a page insert; the explicit call makes it visible in code and keeps working if the trigger changes. Subject-scoped SDK references are still provisioned by `docs.init`.
- Action rules: `update` when the entity's last discovery is newer than its page, `verify` when its page is newer, `create` when it has no page. A change counts as satisfied when its page has a draft revision, or when it only needs verifying and its page has every required field.
- The migration for `type` pages belongs to Phase 9's new kind; it is added here because this phase is where publications are provisioned from required changes.

## Known limitations

- Path-to-entity mapping uses discovery bindings, whose locator is the file that declares the contract; a change to a file that only helps implement a contract (a service called by a handler) is not mapped to that contract. Path rules still cover such files when a rule matches them.
- `completionBlocked` is reported, not enforced; Phase 12 adds issue completion holds.
