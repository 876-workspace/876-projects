# Report: Error reference and documentation coverage views

Issue: PROJ-967 · Phase 10 · Branch `feat/docs-error-coverage` (from `feat/docs-sdk-reader`) · Pull request into `feature/documentation-publications` · Worker: Claude Duet (Opus 5.5)

## Summary

The `error-reference` publication now lists every discovered error code in a table (code, status, category, retryable, owner, operations count) with filters for service, status, category and retryable. Each code has its own page at `/docs/error-reference/<code>` with its description, when it happens, how to recover, the endpoints and SDK methods that raise it and how the SDK represents it. Coverage is counted from discovered entities: each endpoint, SDK resource, SDK method, type and error code is `missing`, `partial`, `current`, `outdated`, `unverified` or `excluded`, and only a page bound to that item's key (or, for an error code, its annotation) covers it, so an overview page never marks its children documented. Each reference publication shows a coverage panel, and Maintain gains a Coverage list with the five saved views: Undocumented endpoints, Undocumented SDK methods, Outdated pages, Missing error references, Awaiting publication.

## Changes

- SDK (`sdk/src/types/docs-contract-coverage.ts`, new): the six states, `contractCoverageState` (excluded when a reason is recorded; a page is outdated when a section may be stale, unverified until published, partial when its unit status is `stub`, otherwise current; an error code without a page goes by its annotation), `CONTRACT_KIND_PUBLICATION`, `DOCS_COVERAGE_VIEWS`, the coverage query and response schemas, and the error reference entry schema. Publication detail carries optional `coverage` and `errors`. New SDK method `docs.contractCoverage`.
- API:
  - `docs.contract-coverage.ts` (new): `loadContractItems` (entities, bound pages, stale sections, error annotations), `summarizeContractCoverage` (counts by state per publication, kind and resource; entries filtered by saved view, publication, kind and state; capped with `hasMore`), `errorReference` (codes with owner, status, category, retryable, annotation, state, raising endpoints and the SDK methods that implement them).
  - `docs.coverage.ts`: `getContractCoverage`; route `GET /projects/:projectId/docs/coverage/contracts` with `controller.contractCoverage`.
  - `docs.publications.ts`: reference publications include their coverage counts; the error reference includes its entries.
- Web:
  - `components/docs-error-reference.tsx` (table and filters, rows anchored by code), `components/docs-error-detail.tsx` (code page), `components/docs-coverage-panel.tsx`.
  - `docs-publication-view.tsx` shows the coverage panel and the error table, and opens a code's page when the route asks for one; the `[publicationSlug]/[...key]` route renders a code's page when the error reference has that code and no written page has that key.
  - The API reference Errors section and the SDK Error handling section link to the error reference.
  - `docs/maintain/coverage/page.tsx` (new) with `_lib/coverage-views.ts`: the saved views as a filter on the existing Maintain toolbar, filter menu and chips.

## Changed files

- `sdk/src/types/docs-contract-coverage.ts` (new), `sdk/src/types/docs-publications.ts`, `sdk/src/resources/docs.ts`, `sdk/src/contracts.ts`
- `apps/api/src/modules/docs/docs.contract-coverage.ts` (new), `docs.coverage.ts`, `docs.controller.ts`, `docs.routes.ts`, `docs.publications.ts`
- `src/features/docs/components/docs-error-reference.tsx`, `docs-error-detail.tsx`, `docs-coverage-panel.tsx` (new), `docs-publication-view.tsx`, `docs-api-introduction.tsx`; `src/app/(app)/projects/[projectId]/docs/[publicationSlug]/[...key]/page.tsx`; `src/app/(app)/projects/[projectId]/docs/maintain/coverage/page.tsx` and `maintain/_lib/coverage-views.ts` (new)
- Tests: `sdk/src/types/docs-contract-coverage.test.ts` (new); `apps/api/src/modules/docs/__tests__/docs.contract-coverage.test.ts` (new), `docs.publications.service.test.ts`; `src/features/docs/components/docs-error-reference.test.tsx` (new); `maintain/_lib/coverage-views.test.ts` (new)

## Verification

- `cd apps/api && pnpm exec vitest run --config vitest.config.ts src/modules/docs/__tests__/docs.contract-coverage.test.ts src/modules/docs/__tests__/docs.publications.service.test.ts src/modules/docs/__tests__/docs.publications.test.ts src/modules/docs/__tests__/docs.publications-missing.test.ts`: 17 passed (an overview page bound to a resource counts only for itself while the methods below it stay missing; counts per publication, kind and resource; saved views; the error reference with raising endpoints and SDK methods).
- `cd sdk && pnpm exec vitest run src/types/docs-contract-coverage.test.ts src/resources/docs.test.ts src/types/docs-publications.test.ts`: 46 passed.
- `pnpm exec vitest run --config vitest.config.ts src/features/docs/components/docs-error-reference.test.tsx "src/app/(app)/projects/[projectId]/docs/maintain/_lib/coverage-views.test.ts"`: 6 passed (error filters, one code in the table, its page, an endpoint page and an SDK method page, the coverage panel, the saved views).
- `pnpm exec vitest run --config vitest.config.ts src/features/docs "src/app/(app)/projects/[projectId]/docs"`: 388 passed, 1 failed (the `maintain` page filter test that fails the same way on the base branch).
- Type check of the touched files (web, API, SDK, filtered to changed paths): no errors. ESLint on the changed files: clean. Prettier: clean, except `sdk/src/contracts.ts`, which is unformatted on the base branch and was left as is apart from the one export line.

## Deviations

- Repository: `876-workspace/876-projects`, as in earlier phases. The Brief names the branch `feat/docs-error-coverage`; that is the branch used.
- Coverage uses a new set of states and a new endpoint beside the existing `GET /docs/coverage` (whose states describe entity documentation depth). `docs.gaps.ts` is unchanged: gaps stay per template field, while per-publication counts come from the contract coverage.
- The saved views are a filter on a new Maintain Coverage list rather than stored per-user saved views; the five views are fixed presets, as the Brief names them.
- An SDK resource counts for its own page only. A publication's coverage counts every contract of its kind in the project, not only the subject SDK of a subject-scoped SDK reference.
- Error code pages are built from the error reference data when no written page has the code's key; a written page with that key still wins.
- The "In the SDK" part names the error class only when discovery stored the class name in the error's details; current discovery stores it on the symbol binding instead, so most codes show the `code` field form. Discovery changes were out of scope.

## Known limitations

- The error reference payload holds every code; for a project with thousands of codes the landing page is large. Paging can follow if needed.
- The legacy `DocsErrorCatalog` (snapshot-based, inside the API reference) still renders for pages generated by the error catalog generator.
