# Phase 3a: Archive, restore and delete docs pages in bulk (API)

Role: implementer. Model: Gemini Argon high (small Brief). Owns: `apps/api/src/modules/docs/docs.archive.ts` (new), `apps/api/src/modules/docs/docs.archive.repository.ts` (new), `apps/api/src/modules/docs/__tests__/docs.archive.test.ts` (new), one Prisma migration file, and the route lines in `apps/api/src/modules/docs/docs.controller.ts`, plus workflow registration lines where `docs.write` is registered.

## Binding decisions
- D06: maintainers can archive (reversible), restore and permanently delete pages in bulk. The reader never shows archived pages.

## Steps (each ends with its proving command)
1. Find the docs page model in the Prisma schema (`grep -n "model Docs" -r apps/api/prisma`). Add nullable `archivedAt DateTime?` and `archivedBy String?` to the page model in a new migration file named `<timestamp>_docs_page_archive`. Prove: `pnpm --filter ./apps/api exec prisma validate`.
2. `docs.archive.repository.ts`: functions `archivePages(projectId, pageIds, actorId)`, `restorePages(projectId, pageIds)`, `deletePages(projectId, pageIds)`; each accepts at most 100 ids and returns `{ updated: string[], missing: string[] }`. Delete removes the page and its revisions in one transaction.
3. `docs.archive.ts`: services that check the caller holds the docs maintainer permission (use the same check `docs.approval.ts` uses for approval), then call the repository.
4. Routes in `docs.controller.ts`: `POST /docs/pages/archive`, `POST /docs/pages/restore`, `POST /docs/pages/delete` (body `{ pageIds: string[] }`; delete also requires `confirm: true`). Register workflows `docs.archive`, `docs.restore`, `docs.delete` (delete marked destructive) next to `docs.write`.
5. Every read path that lists or resolves pages for the reader (`docs.reads.ts`, `docs.catalog.ts`) filters `archivedAt: null`. Maintainer list endpoints accept `includeArchived=true`.
6. Tests in `docs.archive.test.ts`: archive hides a page from the catalog; restore shows it; delete without confirm fails; non-maintainer gets 403; more than 100 ids rejected. Prove: `pnpm vitest run apps/api/src/modules/docs/__tests__/docs.archive.test.ts` and `pnpm tsc --noEmit -p apps/api`.

## Continuation (2026-11-19, Gemini Neon xhigh)
A crashed attempt left uncommitted work: `docs.archive.ts`, `docs.archive.repository.ts`, edits to `docs.controller.ts`, `docs.routes.ts`, `docs.schemas.ts`, `apps/api/prisma/schema/docs.prisma` and migration `20261118182000_docs_page_archive/`. Treat it as unreviewed: read it critically, fix it, and finish every step, including the read-path filtering (step 5) and the test file (step 6), which do not exist yet. You may edit `docs.reads.ts`, `docs.catalog.ts`, `docs.routes.ts` and `docs.schemas.ts` for this.
Another worker is doing Phase 2 at the same time. Do not touch `apps/api/src/modules/workflows/**`, `apps/api/src/modules/delivery/**`, `apps/api/src/modules/plans/**`, `sdk/**`, `cli/**` or `mcp/**` (another orchestrator owns it). If the `docs.archive|restore|delete` workflow registration needs a line in a file you may not touch, write the exact lines in your report under "Notes for the orchestrator" instead.
Your report must list which pre-existing edits you kept, changed or removed.
