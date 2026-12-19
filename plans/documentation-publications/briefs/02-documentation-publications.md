# Documentation publications

Issue: PROJ-971 · Plan: Developer documentation publications and source discovery, Phase 2 · Worker: Claude Duet (Opus 5.5)
Decisions: D02, D03

## Objective

Add a publication record that groups pages into a typed book, migrate every existing page into one, and rename today's publish-event table so "publication" means only the book.

## Where you work

Repository `raheemja/876-projects`. Create branch `feat/docs-publications-model` from `origin/fix/implementation-worker-docs-drafts` (the previous phase's branch, so you build on its code). Commit, push and open one pull request from `feat/docs-publications-model` into `feature/documentation-publications`. Follow the Duet working rules in `plans/documentation-publications/runbook.md`. Edit `apps/api/prisma/schema/docs.prisma`, a new migration under `apps/api/prisma/migrations/`, `apps/api/src/modules/docs/`, `apps/api/src/platform/ids.ts`, `sdk/src/types/docs*.ts`, `sdk/src/docs-templates.ts`, the SDK docs resource, the MCP docs tools that list sets, and their tests.

## Current code

- `DocsPublication` (`projects_docs_publications`) is one publish event: `pageId`, `revisionId`, `visibility`, `publishedAt`, `publishedBy*`. Referenced from `project.prisma`, `tenant.prisma`, `docs.revisions.repository.ts`, `docs.collectors.repository.ts`, `docs.generators.repository.ts`, `apps/api/src/platform/ids.ts`, `sdk/src/types/docs.ts`, `apps/api/src/scripts/merge-comm-cloud-into-proj.ts` and tests.
- `DOCS_SETS` and `docsSetForPage({ unitKind, generator })` in `sdk/src/docs-templates.ts` (line 2215 and 2338) decide a page's set from its kind or generator. Sets have `grouping` and `reference` flags. The web reader uses `sets/[setKey]` and `products/[productKey]/[setKey]` routes.
- `DocsPage` has `parentPageId` and `navigationOrder` but no book.

## Target shape

1. Rename `DocsPublication` to `DocsPageRelease`, table `projects_docs_page_releases`, id prefix renamed in `ids.ts`; update every reference. No alias (D03).
2. New `DocsPublication` model, table `projects_docs_publications` reused for the new meaning only after the rename migration: `id`, `tenantId`, `projectId`, `kind` (`DocsSetKey` plus `error-reference`), `title`, `slug`, `description?`, `subjectEntityId?` (FK to `SoftwareEntity`, set null), `visibility` (default `internal`), `profile` (default `stripe`), `position`, `createdAt`, `updatedAt`. Unique `(tenantId, projectId, slug)` and `(tenantId, projectId, kind, subjectEntityId)` with nulls not distinct.
3. `DocsPage.publicationId` (required after backfill) with an index.
4. Add `error-reference` to `DOCS_SET_KEYS` with kinds `['error']` and generator `error-catalog`; remove `error` and `error-catalog` from `api-reference`.
5. Migration backfill: for each project, create one publication per set key that has pages, titled `<Project name> <Set label>` (for example "876 Projects API reference"), and set each page's `publicationId` from `docsSetForPage`. Pages with no set go to `knowledge-base`.
6. Service `provisionPublication({ projectId, kind, subjectEntityId?, title? })`: idempotent upsert on the unique key. Used by `docs.write` when a unit's publication does not exist.
7. Read API: `GET /projects/:projectId/docs/publications` and `GET .../publications/:publicationRef` (with its page tree), SDK methods `docs.publications.list` and `docs.publications.retrieve`, MCP read tool.

## Tests

Migration test on a fixture database: every page gets one publication; two runs create no duplicates. Service tests for provisioning idempotency, two `sdk-reference` publications with different subjects, and the slug collision path. Route authorization tests mirror the existing docs read routes. Run only the test files you changed or added (`pnpm vitest run <files>`). No full suite, no repository-wide `tsc`; the orchestrator runs one typecheck at the end of the delivery. A test that needs a database you do not have is reported as not run, with the reason.

## Out of scope

The landing page (Phase 7), settings (Phase 3), discovery.

## Report

Write `plans/documentation-publications/reports/02-documentation-publications.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations. Commit the report on your branch with the code, in its own `docs(plans):` commit.
