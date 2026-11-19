# Phase 3a review: docs archive API

Verdict: **fix needed** (no blocker; F01 to F04 are major).

Checked: Brief steps 1 to 6 against the diff and the untracked files. Ran `vitest run src/modules/docs/__tests__/docs.archive.test.ts`: 8 passed. The report claims 9 new tests (F10).

Confirmed correct, no action:
- The permission check is `resolveApprovalActor`, the same call `docs.approval.ts` uses.
- The routes use the same middleware as `/pages/:pageRef/approve`.
- The 100-id cap is enforced in `bulkPageIdsSchema` and again in `normalizePageIds`.
- `confirm: true` is enforced twice, by `z.literal(true)` and by the service.
- Delete removes revisions and pages inside one `prisma.$transaction`.
- The migration SQL matches the schema, and the index name equals Prisma's default name.

## Findings

### F01 (major): archived pages still count in reader-adjacent and progress reads
Several readers filter only `lifecycle` and never `archivedAt: null`, so archived pages leak into counts, coverage, progress and the system map.

Fix: add `archivedAt: null` to each `where` below.
- `apps/api/src/modules/docs/docs.context.repository.ts`: the three `lifecycle: { not: 'archived' }` clauses, at about lines 9, 25 and 56 (`countUnboundPages`, `listCoveredPages`, `listPagesByEntityIds`).
- `apps/api/src/modules/docs/docs.gaps.ts:238`: the `docsPage.findMany` that has `lifecycle: { not: 'archived' }`.
- `apps/api/src/modules/docs/docs.progress.ts:11`: `activeUnits` (`lifecycle: 'active'`). Archived units currently count toward Project progress.
- `apps/api/src/modules/docs/docs.readiness.repository.ts`: `countUnitReadiness`. Check whether it filters `lifecycle: 'active'` and add `archivedAt: null` there too (not read in this review).
- `apps/api/src/modules/docs/docs.known.ts:151`: add `archivedAt: null` after `lifecycle: 'active'`.
- `apps/api/src/modules/docs/docs.reconcile.ts:577` (the `lifecycle: { not: 'archived' }` where) and the `listUnitPagesWithFields` where, which has `lifecycle: 'active'` and `unitKey: { not: null }`.
- `apps/api/src/modules/software/software.repository.ts:1248` (`listSystemMapUnitPages`): add `archivedAt: null` to the `where`.

Add one test per touched function that asserts an archived page is excluded.

Note: `apps/api/src/modules/docs/docs.teamspaces.routes.ts:445` (adding a page to a teamspace) uses `lifecycle: 'active'`. Add `archivedAt: null` there too, so archived pages cannot be added.

### F02 (major): maintainers cannot see archived pages in the lists and menus they are meant to restore from
- `docs.reads.ts:286-296` filters `visible` through `(row as { archivedAt?: Date | null }).archivedAt`. That cast is dead code. `NAV_SELECT` (`docs.reads.repository.ts:~10-22`) does not select `archivedAt`, so the value is always `undefined`.
- With `includeArchived=true`, the nav, catalog and menu payloads never tell the client which pages are archived. `toNavPage` does not map `archivedAt`.

Fix:
1. Add `archivedAt: true` to `NAV_SELECT`.
2. Add `archivedAt: string | null` (ISO) to `DocsNavPage` and `toNavPage`.
3. Extend the strict `docsNavPageSchema` and `docsPageSchema`, plus the catalog and menu item schemas, with an optional nullable `archivedAt`. This touches `sdk/src/types/docs.ts`, which is outside this Brief's scope. If it stays out of scope, record it as a blocking dependency for 3c in the runbook.
4. Delete the cast-based `visible` filter in `listNav`. `listReaderPages` already gates on `READER_PAGE`.

### F03 (major): workflow registration (Brief step 4) is not done
`docs.archive`, `docs.restore` and `docs.delete` are not registered. The report defers them as forbidden paths and gives snippets.

Fix: the orchestrator must apply them (the files are in `mcp/**` and `sdk/**`).

Also decide the auth conflict the report raised itself. `resolveApprovalActor` rejects any caller without a verified person session, so service-token MCP calls get 403. Either document that these workflows are person-session only, or accept this as a known limit. This must be resolved before 3b.

### F04 (major): repository queries are not tenant-scoped
`docs.archive.repository.ts:40-44` (archive), `:66-70` (restore), `:92-96` (delete), and all `updateMany` and `deleteMany` calls at about lines 47, 73, 99 and 103, filter on `projectId` only. The Brief requires scoping on every query.

Project IDs are unique and are resolved under the tenant in the service, so this is safe today. It is still a defence-in-depth gap.

Fix:
1. Change the signatures to `archivePages(tenantId, projectId, pageIds, actorId)`, `restorePages(tenantId, projectId, pageIds)` and `deletePages(tenantId, projectId, pageIds)`.
2. Add `tenantId` to every `where` in these functions.
3. Pass `scope.data.tenant.id` from `docs.archive.ts`.
4. Update the tests.

### F05 (minor): archive and restore are not idempotent-aware
- Re-archiving an archived page overwrites `archivedAt` and `archivedBy`, and bumps `updatedAt`.
- Restoring a page that is not archived reports it as `updated`.

Fix: select `{ id, archivedAt }` in the `findMany` calls.
- Archive: put only pages with `archivedAt === null` in `updated`, and update only those. Report the rest as `updated: []` and not in `missing` (keep `missing` strictly for pages that do not exist), or skip them silently.
- Restore: do the same for pages with `archivedAt !== null`.

Pick one behaviour and cover it with a test.

### F06 (minor): delete does not require the page to be archived first, and `parentPageId` is silently nulled
- The Brief does not require delete-after-archive, so this is acceptable. Still, `onDelete: SetNull` on `parent` orphans the children without any report.
- The explicit `docsRevision.deleteMany` is redundant given `onDelete: Cascade`. It does match the Brief wording, so keep it.

Fix: add a comment, or have delete include `pageIds` of orphaned children in the result. At minimum, add a code comment on `deletePages` stating that children are re-parented to the root by `SetNull`.

### F07 (minor): the detail check on `archivedAt` is dead code, and maintainers cannot open archived pages
- `docs.reads.ts:424, 440, 453, 598` check `archivedAt` after `resolvePageRef` and `getPageWithSections`. Both already filter `archivedAt: null` through `LIVE_PAGE` and `READER_PAGE`.
- The checks are harmless, but they hide that `retrieveDetail` has no `includeArchived` path.

Fix: remove the redundant checks, or keep them with a comment. If 3c needs to preview archived pages, add the option in a later phase.

### F08 (minor): `docs.write` unit upserts will silently write into an archived page
`docs.unit-publication.repository.ts:83` (`findFirst({ where: { projectId, key } })`) and other key lookups (`docs.units.repository.ts`, `docs.collectors.repository.ts`, `docs.init.repository.ts`) match archived pages. A write to an archived key updates the hidden page.

Fix: decide the policy. Either skip or restore on write, or reject with a clear error. Add one test.

### F09 (minor): the delete test does not prove atomicity
`docs.archive.test.ts:~695` asserts `txLog` order `tx.start ... tx.end`. The Prisma mock cannot show rollback.

Fix: add a test where `docsPage.deleteMany` throws and assert that the revisions are restored (mock rollback), or at minimum assert that both `deleteMany` calls receive the `tx` object. Alternatively, mark the test as a structural check and accept the gap.

### F10 (minor): the report overstates the test count
It says 9 new tests. The file runs 8.

Fix: correct the report to "8 tests".

### F11 (minor): migration file naming and Brief step 1 text
The migration is `20261118182000_docs_page_archive`, which matches the required name suffix. The index adds `(tenant_id, project_id, archived_at)`, which the Brief does not ask for. Keep it. The Brief says "one migration file", and this is one folder. No action.

## Accept criteria
Re-review after F01 to F04 are applied. Run `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/docs`, `prisma validate`, and `tsc --noEmit -p apps/api`.
