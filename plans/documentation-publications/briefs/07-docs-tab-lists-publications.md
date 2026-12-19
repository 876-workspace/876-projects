# Docs tab lists publications

Issue: PROJ-973 · Plan: Developer documentation publications and source discovery, Phase 7 · Worker: Claude Duet (Opus 5.5)
Decisions: D02

## Objective

Opening a project's Docs shows its publications (for example "876 Projects API reference", "876 Projects SDK reference") with kind, coverage and last update, and shows required publications that are missing.

## Where you work

Repository `raheemja/876-projects`. Create branch `feat/docs-landing` from `origin/feat/docs-error-catalog` (the previous phase's branch, so you build on its code). Commit, push and open one pull request from `feat/docs-landing` into `feature/documentation-publications`. Follow the Duet working rules in `plans/documentation-publications/runbook.md`. Edit `src/app/(app)/projects/[projectId]/docs/page.tsx`, new route `src/app/(app)/projects/[projectId]/docs/[publicationSlug]/` (move the existing catch-all page route under it), `src/features/docs/` and tests. Keep the existing reader shell (`docs-shell.tsx`), header and design system; add no new visual language.

## Current code

- `docs/page.tsx` renders the docs hub (`docs-hub-data.tsx`, `docs-project-block.tsx`, `docs-set-switcher.tsx`, `docs-product-tabs.tsx`).
- Set and product routes: `docs/sets/[setKey]`, `docs/products/[productKey]/[setKey]`. Pages: `docs/[...key]`.
- Phase 2 adds `GET /projects/:projectId/docs/publications` and the SDK method `docs.publications.list`. Phase 3 adds the effective policy with required publications.

## Target shape

1. Landing page: a list of publication cards in `position` order, each with title, kind label, page count, coverage summary (from Phase 10 when present, otherwise page count only), last updated time and visibility. Required publications from the effective policy that do not exist show as missing cards with a "Not written yet" state, no create button for readers.
2. Each publication opens at `docs/<publicationSlug>` with its own sidebar built from its page tree; the set switcher becomes a publication switcher.
3. Replace the `sets/[setKey]` and `products/...` routes with publication routes; delete the old routes (pre-launch, no redirects).
4. Existing deep links to pages by key keep working under their publication.
5. Phone layout follows the existing list page pattern.

## Tests

Component tests for the list, the missing state and the switcher; a route test that every page key resolves under its publication. Browser test using the existing docs browser config (`vitest.docs-browser.config.ts`) for the landing page. Run only the test files you changed or added (`pnpm vitest run <files>`). No full suite, no repository-wide `tsc`; the orchestrator runs one typecheck at the end of the delivery. A test that needs a database you do not have is reported as not run, with the reason.

## Out of scope

The reference layouts (Phases 8 to 10).

## Report

Write `plans/documentation-publications/reports/07-docs-tab-lists-publications.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations. Commit the report on your branch with the code, in its own `docs(plans):` commit.
