# Report: Documentation publications

Issue: PROJ-971 · Phase 2 · Branch `feat/docs-publications-model` (from `fix/implementation-worker-docs-drafts`) · Pull request into `feature/documentation-publications` · Worker: Claude Duet (Opus 5.5)

## Summary

A publication is now a record: a named, typed book of pages inside a project, with a kind (the doc set keys plus `error-reference`), title, slug, optional subject entity, visibility, profile and position. Every page belongs to exactly one publication. The old publish-event model is renamed `DocsPageRelease` (`projects_docs_page_releases`) so "publication" means only the book. Errors and the error catalog move from the API reference to a new `error-reference` set. Publications can be listed and read with their page tree through the API, the SDK (`docs.publications.list` and `docs.publications.retrieve`) and two MCP read tools.

## Changes

- Schema: `DocsPublication` renamed `DocsPageRelease` (table `projects_docs_page_releases`, id prefix `drel_`); new `DocsPublication` (table `projects_docs_publications`, id prefix `dpbk_`) with unique `(tenant, project, slug)` and `(tenant, project, kind, subject entity)` with nulls not distinct; `DocsPage.publicationId` required, indexed, foreign key with no action on delete.
- Migration `20261219150000_docs_publications`: renames the table, its constraints and indexes (checked before renaming); creates the publication table; adds SQL functions for a page's set key, the set label and position, and idempotent provisioning; backfills every page from its generator (renderer key, then unambiguous section owner) or unit kind, else `knowledge-base`; sets `publication_id` not null; adds a before-insert trigger that places a page inserted without a publication by its unit kind.
- SDK: `error-reference` added to `DOCS_SET_KEYS` and `DOCS_SETS` (kinds `error`, generator `error-catalog`), removed from `api-reference`; publication types in `sdk/src/types/docs-publications.ts`; release schema renamed `docsPageReleaseSchema`; `docs.publications.list` and `docs.publications.retrieve`.
- API: `docs.publications.repository.ts` (`provisionPublicationTx`, listing with page counts, lookup by id or slug, page listing) and `docs.publications.ts` (list, retrieve with page tree, provision). Routes `GET /projects/:projectId/docs/publications` and `GET /projects/:projectId/docs/publications/:publicationRef` with the docs read access; worker authorization allows both for `documentation.read` in the granted project.
- Generated reference pages created by collectors (`api`, `api/reference`, `api/errors`, `api/mcp-tools`) set their publication from the generator, because they have no unit kind.
- MCP: `docs_publication.list` and `docs_publication.get` (read, `documentation.read`), with catalog and summary entries.
- Web: `error-reference` added to the Reference layer in `src/features/docs/docs-layers.ts` so error pages stay reachable in the reader.

## Changed files

- `apps/api/prisma/schema/docs.prisma`, `project.prisma`, `tenant.prisma`, `software.prisma`
- `apps/api/prisma/migrations/20261219150000_docs_publications/migration.sql` (new)
- `apps/api/src/platform/ids.ts`
- `apps/api/src/modules/docs/docs.publications.ts`, `docs.publications.repository.ts` (new); `docs.controller.ts`, `docs.routes.ts`, `docs.schemas.ts`, `docs.collectors.repository.ts`, `docs.revisions.repository.ts`, `docs.generators.repository.ts`
- `apps/api/src/modules/delivery/delivery.worker-authorization.ts`
- `apps/api/src/scripts/merge-comm-cloud-into-proj.ts`
- `sdk/src/docs-templates.ts`, `sdk/src/contracts.ts`, `sdk/src/types/docs.ts`, `sdk/src/types/docs-publications.ts` (new), `sdk/src/resources/docs.ts`
- `mcp/src/docs-publication-tools.ts` (new), `mcp/src/tool-definitions.ts`, `mcp/src/tool-policy.ts`, `mcp/src/operations/catalog.ts`, `mcp/src/gateway/summaries.ts`
- `src/features/docs/docs-layers.ts`
- Tests: `apps/api/src/modules/docs/__tests__/docs.publications.test.ts`, `docs.publications.service.test.ts`, `docs.publications.migration.test.ts` (new); `docs.collectors.test.ts`, `docs.revisions.repository.test.ts`, `docs.persistence.integration.test.ts`; `apps/api/src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts`; `apps/api/src/scripts/__tests__/merge-comm-cloud-into-proj.integration.test.ts`; `sdk/src/docs-templates.test.ts`, `sdk/src/resources/docs.test.ts`, `sdk/src/types/docs.test.ts`; `mcp/src/docs-publication-tools.test.ts` (new), `mcp/src/operations/registry.test.ts`

## Verification

After `pnpm install --frozen-lockfile` and `pnpm generate` in `apps/api` (local Prisma client only):

- `cd apps/api && pnpm exec vitest run --config vitest.config.ts src/modules/docs/__tests__/docs.publications.test.ts src/modules/docs/__tests__/docs.publications.service.test.ts src/modules/docs/__tests__/docs.publications.migration.test.ts src/modules/docs/__tests__/docs.collectors.test.ts src/modules/docs/__tests__/docs.revisions.repository.test.ts src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts`: all passed (12 + 4 + 26 + 8 + 47 tests across the files). They cover provisioning twice creating one publication, two `sdk-reference` publications with different subjects, the slug collision path, the page tree, list and retrieve, generated pages joining their generator's publication, and worker read authorization.
- `cd sdk && pnpm exec vitest run src/resources/docs.test.ts src/types/docs.test.ts src/docs-templates.test.ts`: passed.
- `cd mcp && pnpm exec vitest run src/docs-publication-tools.test.ts`: 4 passed.
- `PROJECTS_DATABASE_URL=<placeholder> prisma validate` and `pnpm generate`: schema valid.
- Prettier and ESLint on new and changed files: clean.

Checks not run, with the reason:

- The migration test on a fixture database, `docs.persistence.integration.test.ts` and `merge-comm-cloud-into-proj.integration.test.ts`: no database in this environment. `docs.publications.migration.test.ts` checks statically that the SQL mapping, labels and positions match `DOCS_SETS` and `DOCS_SET_KEYS`, but the SQL itself has not been executed.
- `mcp/src/operations/registry.test.ts`: the inventory list now includes the two tools, but the file fails on the base branch too (25 tests in the MCP registry, policy and schema files fail with a zod JSON Schema error while building the server), so it could not confirm the change.
- Full suite and repository-wide `tsc`: excluded by the runbook.

## Deviations

- `DocsPage.publicationId` is required with `@default(dbgenerated())`: the database trigger fills it when an insert omits it. Making it a plain required Prisma field would have forced every page-creating call site and its mocked tests to provision a publication. With the trigger, `docs.write` and every other page insert provision a missing publication in the same transaction. `provisionPublicationTx` holds the same rule in TypeScript (same title, slug and position) for callers that need a subject entity or a custom title; collectors use it for generated reference pages.
- The kind and generator mapping exists twice, in `DOCS_SETS` and in the migration's SQL functions. `docs.publications.migration.test.ts` fails if they drift.
- The catalog defaults a page with no set to `guides`; the backfill and trigger use `knowledge-base` as the Brief says.
- The internal-endpoint rule in the catalog (internal endpoints shown under For maintainers) is a reader rule and does not move pages; those pages join the API reference publication.
- Publication visibility uses the existing docs visibilities (`internal`, `customer`); profile is `stripe` or `general`. Neither has a database check, so Phase 3 can extend them.
- Outside the Brief's edit list: `delivery.worker-authorization.ts` (worker read access to the new routes), `src/features/docs/docs-layers.ts` (one line so error pages stay in the Reference layer), and the MCP registry files the new tools need.
- MCP has two read tools (`docs_publication.list`, `docs_publication.get`) rather than one, following the `resource.verb` naming of the other read tools.

## Known limitations

- `merge-comm-cloud-into-proj.ts` only had the rename applied. A page it moves to another project keeps its publication from the source project; the script is a past one-off merge.
- Pages whose generator is only known after their sections exist are placed by unit kind when inserted outside the collectors; the backfill used the generator.
- No write route for publications yet; provisioning is internal.
