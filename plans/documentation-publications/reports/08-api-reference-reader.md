# Report: Stripe-style API reference reader

Issue: PROJ-965 · Phase 8 · Branch `feat/docs-api-reader` (from `feat/docs-landing`) · Pull request into `feature/documentation-publications` · Worker: Claude Duet (Opus 5.5)

## Summary

An `api-reference` publication now opens with an introduction of thirteen sections (Introduction, Base URL, Authentication, Authorization and organization context, Requests and responses, Errors, Pagination, Idempotency, Rate limits, Request IDs, Versioning, Webhooks, SDKs). Each is filled only from stored evidence, and says "Not documented yet" or "Not supported" otherwise. Resources list the object first, then Create, Retrieve, Update, Delete, List and Search, then other operations. An endpoint page shows the codes the endpoint raises (from discovery, linking to the error reference), the SDK call of each SDK method that implements it in the right-hand code panel, and a visible "Not documented yet" gap for Parameters, Returns or Errors when nothing is stored. Every page has a "Copy link" action beside "Copy as Markdown".

## Changes

- `sdk/src/docs-templates.ts`:
  - Endpoint template gains an optional `idempotency` field (Side effects section).
  - `API_OPERATION_ORDER`, `apiOperationOf(label)` (first word of a title, or last segment of a dotted SDK name) and `apiOperationRank(label, isObject)`.
  - `API_INTRODUCTION_SECTIONS`, `ApiIntroductionEvidence` and `apiIntroduction(evidence)`: each section is `documented` with facts built from evidence, `not-supported` (webhooks with no events, idempotency on an API with endpoints but no idempotency header), or `not-documented`.
- `sdk/src/docs-page-shapes.ts`: the endpoint shape names `idempotency`.
- `sdk/src/types/docs-publications.ts`: publication detail carries optional `introduction` sections, each with an optional `pageKey` of a written page that covers it.
- `sdk/src/types/docs.ts`: page detail carries optional `contract` (endpoint entity key, `raises` with code, status and message, `sdkMethods` with key, name and signature).
- `sdk/src/types/docs-catalog.ts`: menu operations add `search` and put `delete` before `list`.
- API:
  - `docs.reference-contracts.ts` (new): `endpointContract` reads the `api-endpoint` entity whose key is the page's unit key, its `raises` relations and the `sdk-method` entities that `implements` it, skipping removed entities. `apiIntroductionEvidence` reads endpoint paths and parameters, error codes (429 for rate limits), SDK packages and documented event pages. `introductionWithPages` matches sections to written pages by last key segment or title.
  - `docs.reads.ts`: endpoint page details include `contract`.
  - `docs.publications.ts`: `retrievePublication` adds `introduction` for `api-reference`.
  - `docs.catalog.ts`: `GET …/search` is a `search` operation; the resource order is object, create, retrieve, update, delete, list, search. `docs.catalog-labels.ts` labels it "Search <resources>".
- Web:
  - `docs-endpoint-contract.ts` and `components/docs-endpoint-contract.tsx` (new): gap detection, error reference links (`<docs>/error-reference#<code>`), SDK panel examples, the errors list and the gap line.
  - `docs-detail.tsx`: on endpoint pages, the discovered errors render as an Errors section when no errors are stored, then the gap sections.
  - `docs-data.tsx`: `docsPagePanelExamples` appends the SDK calls to whatever examples the page has.
  - `components/docs-api-introduction.tsx` (new) on the publication landing (`docs-publication-view.tsx`).
  - `docs-publications.ts`: `referenceOrder` sorts reference publication pages by operation rank, recursively, keeping stored order on ties.
  - `docs-page-actions.tsx`: "Copy link".

## Changed files

- `sdk/src/docs-templates.ts`, `sdk/src/docs-page-shapes.ts`, `sdk/src/types/docs.ts`, `sdk/src/types/docs-publications.ts`, `sdk/src/types/docs-catalog.ts`
- `apps/api/src/modules/docs/docs.reference-contracts.ts` (new), `docs.reads.ts`, `docs.publications.ts`, `docs.catalog.ts`, `docs.catalog-labels.ts`
- `src/features/docs/docs-endpoint-contract.ts` (new), `docs-publications.ts`; `src/features/docs/components/docs-endpoint-contract.tsx` (new), `docs-api-introduction.tsx` (new), `docs-detail.tsx`, `docs-data.tsx`, `docs-publication-view.tsx`, `docs-page-actions.tsx`
- Tests: `sdk/src/docs-api-reference.test.ts` (new); `apps/api/src/modules/docs/__tests__/docs.reference-contracts.test.ts` (new), `docs.catalog.test.ts`, `docs.publications.service.test.ts`; `src/features/docs/components/docs-api-reference.test.tsx` (new)

## Verification

- `pnpm exec vitest run --config vitest.config.ts src/features/docs/components/docs-api-reference.test.tsx`: 5 passed (endpoint with every field, endpoint with missing fields showing gaps and linked discovered errors, the Errors gap, resource order, introduction statuses and page link).
- `pnpm exec vitest run --config vitest.config.ts src/features/docs "src/app/(app)/projects/[projectId]/docs"`: 378 passed, 1 failed (`maintain/page.test.tsx` filter menu test, failing the same way on the base branch).
- `cd sdk && pnpm exec vitest run src/docs-api-reference.test.ts`: 10 passed. `src/types/docs-publications.test.ts src/types/docs-catalog.test.ts src/types/docs.test.ts`: 30 passed.
- `cd apps/api && pnpm exec vitest run --config vitest.config.ts src/modules/docs/__tests__/docs.reference-contracts.test.ts src/modules/docs/__tests__/docs.publications.service.test.ts src/modules/docs/__tests__/docs.catalog.test.ts src/modules/docs/__tests__/docs.publications.test.ts src/modules/docs/__tests__/docs.publications-missing.test.ts`: 74 passed.
- Type check of the touched files (web, API, SDK, filtered to changed paths): no errors. ESLint and Prettier on the changed files: clean.

Not run:

- `src/modules/docs/__tests__/docs.reads.routes.test.ts` (API): 20 of its tests fail on the base branch before any route code runs (the test's tenant mock does not cover the module-state lookup), so the new `contract` field is covered by the unit test of `endpointContract` instead.

## Deviations

- Repository: `876-workspace/876-projects`, as in earlier phases.
- Introduction pages are computed sections on the publication landing, not provisioned page rows. Provisioning thirteen stored pages per publication would write documentation nobody reviewed; computed sections stay current with discovery and link to a written page when one exists. A maintainer or worker can still write a page with the section's key or title, and the section then links to it.
- Stored endpoint fields carry little evidence today (discovery stores method, path, resource, framework and summary), so most introduction sections read "Not documented yet" until discovery or writers add parameters, auth and base URLs. Base URL is never inferred.
- Errors: when a page already stores an `errors` field, that text is shown and the discovered list is not, to avoid listing the same codes twice.
- The SDK call shows the stored method signature, not a generated call with sample values.
- The Brief listed `docs-reference.tsx`, `docs-api-explorer.tsx` and `docs-code-panel.tsx`. The endpoint page is assembled in `docs-detail.tsx` and its code panel is fed by `docsPagePanelExamples` in `docs-data.tsx`, so the changes went there; the existing two-column layout (code panel on the right at desktop widths, below on phones) is kept as is.
- Search documents: endpoint pages are docs pages, so the existing docs search already indexes each one; nothing was added.
- Fixed two `docs.catalog.test.ts` tests that Phase 2 broke when it moved the error catalog into the `error-reference` publication, and the `docs.publications.service.test.ts` list test that Phase 7 broke when the list started reading the policy and entity counts.

## Known limitations

- The error reference anchors (`#<code>`) are rendered by Phase 10; until then the links open the error reference publication.
- Resource order on the publication sidebar is computed from page titles; a page titled without an operation verb sorts after the standard operations.
