# Error reference and documentation coverage views

Issue: PROJ-967 · Plan: Developer documentation publications and source discovery, Phase 10 · Worker: Claude Duet (Opus 5.5)
Decisions: D05, D11

## Objective

An `error-reference` publication lists every error code with filters, and coverage is shown per publication, resource and entity, counted from discovered entities.

## Where you work

Repository `raheemja/876-projects`. Create branch `feat/docs-error-coverage` from `origin/feat/docs-sdk-reader` (the previous phase's branch, so you build on its code). Commit, push and open one pull request from `feat/docs-error-coverage` into `feature/documentation-publications`. Follow the Duet working rules in `plans/documentation-publications/runbook.md`. Edit `src/features/docs/components/docs-error-catalog.tsx`, new coverage components, `apps/api/src/modules/docs/docs.coverage.ts` and `docs.gaps.ts` for per-publication counts, the docs saved views, and tests.

## Current code

- `docs-error-catalog.tsx` renders a catalog from the error registry snapshot inside the API reference.
- `docs.coverage.ts` `getProjectDocsCoverage` returns entries with `DocsCoverageState`; `docs.gaps.ts` `computeDocsGaps`.
- Issue lists use the shared resource list with saved views.

## Target shape

1. Error reference: table by code with status, category, retryable, owner and operations count; filters for service, status, category, retryable; a detail page per code (description, triggering conditions, recovery, endpoints and SDK methods that raise it, the SDK representation). The API reference errors page and SDK error handling page link here.
2. Coverage API: counts by state (`missing`, `partial`, `current`, `outdated`, `unverified`, `excluded`) per publication, resource and kind; an overview page never marks its children documented.
3. Coverage views: a coverage panel on each publication, and saved views "Undocumented endpoints", "Undocumented SDK methods", "Outdated pages", "Missing error references", "Awaiting publication", using the existing resource list.

## Tests

Coverage counting with an overview page plus undocumented methods; error filters; a code shown in all four places. Run only the test files you changed or added (`pnpm vitest run <files>`). No full suite, no repository-wide `tsc`; the orchestrator runs one typecheck at the end of the delivery. A test that needs a database you do not have is reported as not run, with the reason.

## Out of scope

Discovery and docs check changes.

## Report

Write `plans/documentation-publications/reports/10-error-reference-and-coverage.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations. Commit the report on your branch with the code, in its own `docs(plans):` commit.
