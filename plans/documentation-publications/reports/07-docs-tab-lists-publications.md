# Report: Docs tab lists publications

Issue: PROJ-973 · Phase 7 · Branch `feat/docs-landing` (from `feat/docs-error-catalog`) · Pull request into `feature/documentation-publications` · Worker: Claude Duet (Opus 5.5)

## Summary

Opening a project's Docs now shows its publications as cards, in position order: title, kind, page count, last update and who can read it. Publications the documentation policy requires but that have no pages yet follow as dashed "Not written yet" cards with the reason (for example "The project has 12 API endpoints."), with no create action. Each publication has its own landing at `/projects/<id>/docs/<publication slug>`, with its page tree as the sidebar, and every page is read at `/projects/<id>/docs/<publication slug>/<page key>`. The publication switcher in the reader header moves between publications. Links from before publications keep working: they redirect to the page's publication.

## Changes

- Contracts (`sdk/src/types/docs-publications.ts`): the publication list carries `missing` (kind, title, reason; defaults to an empty list). `requiredPublicationKinds(policy, entityCounts)` returns the reference publications a `required` or `strict` policy needs for the contract kinds the project has (API reference for endpoints, SDK reference for SDK methods, error reference for error codes), with an overview first when the scope is `all`.
- API (`apps/api/src/modules/docs/docs.publications.ts`): `listPublications` also loads the effective policy, the project's entity counts by kind and the project name, and lists each required kind that has no publication with pages as missing, titled "<project> <set label>".
- Web data: `loadDocsPublications` and `loadDocsPublication` (cached) in `docs-unit-data.ts`. New `docs-publications.ts`: publication base and page hrefs, `findPublication` (by slug, or by kind for a publication without a subject), switcher tabs for written publications, landing cards (written, then missing) and the sidebar menu built from the publication's page tree (leaf roots under "Pages", then one group per parent page). New `docs-page-location.ts` finds the publication a page key belongs to and returns its href.
- Routes:
  - `docs/page.tsx` renders `DocsPublicationsData` (the card list) in place of the old hub block.
  - New `docs/[publicationSlug]/page.tsx`: the publication landing. An unknown segment that is the start of an old page key redirects to that page; otherwise not found.
  - `docs/[...key]` moved to `docs/[publicationSlug]/[...key]`. A first segment that is not a publication is read as the start of an old page key and redirected. A page opened under the wrong publication redirects to its own. Pages that belong to no publication are read under `/docs/pages/<key>`. Sidebar, continuous reader, previous/next and feature links stay inside the publication being read.
  - Removed `docs/sets/[setKey]` and `docs/products/[productKey]` (and `[setKey]`): set and product links now resolve through the publication route (`docsSetHref`, `docsProjectSetHref`, `docsProductSetHref` return `/docs/<set key>`, which matches the publication of that kind).
- Components: `DocsPublicationList`, `DocsPublicationsData`, `DocsPublicationView` (the publication landing inside the existing reader shell and header). The set switcher accepts a `layerKey` so publications group by layer, and its labels say "Publication" and "Publications". No new visual language: the cards use the existing border, text and grid tokens.

## Changed files

- `sdk/src/types/docs-publications.ts`; `apps/api/src/modules/docs/docs.publications.ts`
- `src/app/(app)/projects/[projectId]/docs/page.tsx`; `docs/[publicationSlug]/page.tsx` (new); `docs/[publicationSlug]/[...key]/page.tsx` (moved from `docs/[...key]`); removed `docs/sets/[setKey]/page.tsx`, `docs/products/[productKey]/page.tsx`, `docs/products/[productKey]/[setKey]/page.tsx`
- `src/features/docs/docs-publications.ts` (new), `docs-page-location.ts` (new), `docs-unit-data.ts`, `docs-catalog.ts`, `docs-layers.ts`; `components/docs-publication-list.tsx`, `docs-publications-data.tsx`, `docs-publication-view.tsx` (new), `docs-set-switcher.tsx`, `docs-reader-header.tsx`
- Tests: `sdk/src/types/docs-publications.test.ts` (new); `apps/api/src/modules/docs/__tests__/docs.publications-missing.test.ts` (new); `src/features/docs/docs-publications.test.ts` (new), `components/docs-publication-list.test.tsx` (new), `components/docs-publications.browser.test.tsx` (new), `docs/[publicationSlug]/page.test.tsx` (new), `docs/[publicationSlug]/[...key]/page.test.tsx` (moved and updated), `docs-catalog.test.ts`, `docs-layers.test.ts`, `components/docs-catalog-ui.test.tsx`, `docs-data.test.tsx`, `docs-layer-nav-toggle.test.tsx`; tests of the removed routes removed; `vitest.docs-browser.config.ts` includes the new browser test

## Verification

- `pnpm exec vitest run --config vitest.config.ts src/features/docs "src/app/(app)/projects/[projectId]/docs"`: 373 passed, 1 failed. The failure, `maintain/page.test.tsx > consolidates review_state into the single Filter menu…`, fails the same way on the base branch and this phase does not touch that page.
- `pnpm exec vitest run --config vitest.config.ts "src/app/(app)/projects/[projectId]/docs/[publicationSlug]"`: 22 passed (landing by slug and by kind, switcher and sidebar hrefs, legacy key redirects, not found, every placement resolving under its publication, unplaced pages under `pages`).
- `cd apps/api && pnpm exec vitest run --config vitest.config.ts src/modules/docs/__tests__/docs.publications.test.ts src/modules/docs/__tests__/docs.publications-missing.test.ts`: 10 passed.
- `cd sdk && pnpm exec vitest run src/types/docs-publications.test.ts`: 4 passed.
- Type check of the touched files (web, API and SDK projects, filtered to the changed paths): no errors. ESLint and Prettier on the changed files: clean.

Not run:

- `pnpm exec vitest run --config vitest.docs-browser.config.ts src/features/docs/components/docs-publications.browser.test.tsx`: this machine has no Chromium for Playwright, and the task limits allow no browser. The test is committed for the orchestrator to run.

## Deviations

- Repository: the work is in `876-workspace/876-projects`, as in the earlier phases, because `raheemja/876-projects` cannot be reached from this session.
- The Brief describes the old hub as `docs-hub-data.tsx`, `docs-project-block.tsx` and `docs-product-tabs.tsx`. The project Docs page rendered `DocsHomeData` from `docs-data.tsx`; that is what the landing replaces. `DocsHomeData` and the org-wide hub stay in place for other callers.
- Product and set routes were removed rather than kept beside the publication route: the publication route answers a set key (by kind) and redirects old page keys, so the old links still land. The reader header now shows the project, not a product crumb, because publications replace products as the reader's grouping.
- Pages with no publication need a URL segment; they use `pages` (`/docs/pages/<key>`). A publication with slug `pages` would hide them, so the slug should stay reserved.
- The switcher's accessible labels changed from "Doc set" to "Publication".
- `docs-layers.test.ts` gained `error-reference` in its layer map; Phase 2 added that set key and the test had been failing since.

## Known limitations

- A card's coverage is its page count only. Contract coverage per publication arrives with Phase 10.
- Required publications are computed when the list is read, from the policy and entity counts; nothing provisions them. A reader sees them as missing until a maintainer or a worker writes pages.
- The browser test has not been run (see Verification).
