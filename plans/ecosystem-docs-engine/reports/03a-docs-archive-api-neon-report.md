# Phase 3a Report: Archive, restore and delete docs pages in bulk (API)

- Brief: `plans/ecosystem-docs-engine/briefs/03a-docs-archive-api.md` (including Continuation 2026-11-19)
- Repository: `/root/projects/876-projects`
- Branch: `feature/ecosystem-docs-engine`
- Date: 2026-11-19

## Outcome

Completed Steps 1–6 of Phase 3a within the allowed API scope: audited and fixed all pre-existing uncommitted work from the crashed attempt, implemented `archivedAt: null` filtering and maintainer `includeArchived=true` support across reader and catalog paths, and added a comprehensive Supertest + unit test suite in `apps/api/src/modules/docs/__tests__/docs.archive.test.ts`. All 35 non-DB unit test files in `apps/api/src/modules/docs/__tests__/` (396 tests, including all 8 new tests in `docs.archive.test.ts`) pass, Prisma schema validation passes, ESLint passes with 0 errors across all touched files, and `tsc --noEmit` in `apps/api` reports 0 errors in any touched or created file. Workflow registrations for `docs.archive`, `docs.restore`, and `docs.delete` live under `mcp/**` / `sdk/**` / `plans/mcp-tool-surface/**`, which were forbidden to edit; exact copy-paste registration snippets are included in **Notes for the orchestrator**.

## Work performed

1. **Step 1 (Prisma schema & migration):** Kept `archivedAt DateTime? @map("archived_at")` and `archivedBy String? @map("archived_by")` on `model DocsPage` in `apps/api/prisma/schema/docs.prisma` and `apps/api/prisma/migrations/20261118182000_docs_page_archive/migration.sql`. Added `@@index([tenantId, projectId, archivedAt])` and the matching `CREATE INDEX "projects_docs_pages_tenant_id_project_id_archived_at_idx"` statement so reader queries filtering `archivedAt: null` are indexed. Validated with `prisma validate`.
2. **Step 2 (`docs.archive.repository.ts`):** Reviewed and tightened `archivePages(projectId, pageIds, actorId)`, `restorePages(projectId, pageIds)`, and `deletePages(projectId, pageIds)`. Kept the 100-ID cap (`MAX_BULK_PAGE_IDS = 100`), deduplication, `{ updated, missing }` partitioning, and single-transaction deletion of `docsRevision` rows followed by `docsPage` rows. Wrapped `archivePages` and `restorePages` in `prisma.$transaction` as well, and updated `updatedAt: BigInt(nowUnixSeconds())` on archive/restore.
3. **Step 3 (`docs.archive.ts`):** Kept maintainer authorization via `resolveApprovalActor` (exact same check `docs.approval.ts` uses) and tenant/project resolution. Fixed a critical fail-open bug where `deletePages` defaulted `options` to `{ confirm: true }`, changing it to fail closed (`options: { confirm?: boolean } = {}`, rejecting whenever `options.confirm !== true`). Replaced generic invalid-request errors with field-attributed errors (`param: 'confirm'` / `zodErrorToProjectsError` with `rootParam: 'pageIds'`). Removed unused dead-code export `DOCS_ARCHIVE_WORKFLOWS`.
4. **Step 4 (`docs.routes.ts`, `docs.controller.ts`, `docs.schemas.ts`):** Removed bogus double-prefixed route paths (`'/docs/pages/archive'`, `'/docs/pages/restore'`, `'/docs/pages/delete'`) from `docs.routes.ts` since `createDocsRouter()` is already mounted at `/v1/organizations/:organizationId/projects/:projectId/docs`. Tightened `bulkPagesBodySchema` to `.min(1).max(100)` and `deletePagesBodySchema` to `confirm: z.literal(true)`, using `parseRequestInput` in `docs.controller.ts`. Removed duplicate controller alias exports and extracted `ensureMaintainerReadScope` for `includeArchived=true` on `listNav`, `catalog`, and `catalogSet`.
5. **Step 5 (Read-path filtering & `includeArchived=true`):**
   - Added `archivedAt: null` to `LIVE_PAGE` in `docs.reads.repository.ts` (so `READER_PAGE`, `listReaderPages`, `getPageWithSections`, `getPendingPageWithSections`, `listPageRevisions`, `searchDocs`, `relevantPageIds`, `listCatalogPages`, and `openApiPageIds` all exclude archived pages by default) and to `listEntityDocs` / `projectUnitPageScope`.
   - Added `READER_PAGE_INCLUDING_ARCHIVED` and optional `{ includeArchived?: boolean }` on `listReaderPages` (`docs.reads.repository.ts`) and `listCatalogPages` (`docs.catalog.repository.ts`).
   - Added `archivedAt: null` to `LIVE_PAGE` and alias resolution in `docs.repository.ts` (`resolvePageRef`, `docsPageExists`).
   - Added optional `archivedAt?: Date | null` to `CatalogPage` and default `archivedAt == null` filtering (opt-out via `includeArchived: true`) in `buildCatalog`, `selectPlacedPages`, and `buildSetMenu` in `docs.catalog.ts`.
   - Added optional `{ includeArchived?: boolean }` to `listNav`, `readCatalog`, and `readSetMenu` in `docs.reads.ts`, plus defensive `archivedAt != null` guards in `listNav`, `retrieveDetail` (page, full row, and breadcrumb parents), and `listRevisions`.
   - Updated `docs.reads.repository.test.ts` expectations for the added `archivedAt: null` clause in `READER_PAGE` and `getPendingPageWithSections`.
6. **Step 6 (`docs.archive.test.ts`):** Created `apps/api/src/modules/docs/__tests__/docs.archive.test.ts` using Supertest against `createDocsRouter()` + `errorHandler` backed by a stateful fake Prisma store, plus direct service, repository, and pure `docs.catalog.ts` tests covering all required cases (archive hides from catalog/nav/set menu/detail/by-key/search, maintainer `includeArchived=true` shows archived while non-maintainer gets 403, restore makes page visible again, delete without `confirm: true` fails at both HTTP and service layers, delete with `confirm: true` removes revisions and pages in one transaction, non-maintainer and spoofed service credentials get 403, identity outage returns 503, >100 IDs rejected across HTTP/service/repository while 100 IDs succeed, cross-project IDs reported in `missing` and untouched).

## Changes (each file)

- `apps/api/prisma/schema/docs.prisma`: Kept `archivedAt DateTime? @map("archived_at")` and `archivedBy String? @map("archived_by")` on `DocsPage`; added `@@index([tenantId, projectId, archivedAt])`.
- `apps/api/prisma/migrations/20261118182000_docs_page_archive/migration.sql`: Kept `ALTER TABLE "projects_docs_pages"` adding `archived_at` and `archived_by`; added matching `CREATE INDEX "projects_docs_pages_tenant_id_project_id_archived_at_idx"`.
- `apps/api/src/modules/docs/docs.schemas.ts`: Exported `MAX_BULK_PAGE_IDS = 100` and `bulkPageIdsSchema`; tightened `bulkPagesBodySchema` (`.min(1).max(100)`) and `deletePagesBodySchema` (`confirm: z.literal(true)`); kept `optionalBooleanQuery`, `listPagesQuerySchema`, `catalogQuerySchema`, and `setMenuQuerySchema.includeArchived`; removed unused `includeArchived` from unused `summariesQuerySchema`.
- `apps/api/src/modules/docs/docs.archive.repository.ts`: Implemented transactional `archivePages`, `restorePages`, and `deletePages` with 100-ID limit, deduplication, `{ updated, missing }` result, `updatedAt` updates on archive/restore, and single-transaction deletion of `docsRevision` then `docsPage`.
- `apps/api/src/modules/docs/docs.archive.ts`: Implemented maintainer-authorized `archivePages`, `restorePages`, and fail-closed `deletePages` (`options: { confirm?: boolean } = {}`) with field-attributed validation errors; removed unused `DOCS_ARCHIVE_WORKFLOWS`.
- `apps/api/src/modules/docs/docs.routes.ts`: Registered `POST /pages/archive`, `POST /pages/restore`, and `POST /pages/delete` with `maintainPagesAccess` (`requireInternalKeyOrSession({ module: 'documentation' })` + `docsTeamAuthorization()`); removed duplicate `/docs/pages/*` paths.
- `apps/api/src/modules/docs/docs.controller.ts`: Cleaned up `archivePages`, `restorePages`, `deletePages` handlers using `parseRequestInput`; extracted `ensureMaintainerReadScope` for `includeArchived=true` checks on `listNav`, `catalog`, and `catalogSet`.
- `apps/api/src/modules/docs/docs.reads.ts`: Added `{ includeArchived?: boolean }` options to `listNav`, `readCatalog`, and `readSetMenu` and defensive `archivedAt == null` guards across `listNav`, `retrieveDetail`, and `listRevisions`.
- `apps/api/src/modules/docs/docs.catalog.ts`: Added optional `archivedAt?: Date | null` to `CatalogPage`; filtered `page.archivedAt == null` by default (opt-out via `includeArchived: true`) in `buildCatalog`, `selectPlacedPages`, and `buildSetMenu`.
- `apps/api/src/modules/docs/docs.reads.repository.ts`: Added `archivedAt: null` to `LIVE_PAGE`, `listEntityDocs`, and `projectUnitPageScope`; exported `READER_PAGE_INCLUDING_ARCHIVED`; added optional `{ includeArchived?: boolean }` parameter to `listReaderPages`.
- `apps/api/src/modules/docs/docs.catalog.repository.ts`: Added optional `{ includeArchived?: boolean }` parameter to `listCatalogPages` (selecting `READER_PAGE_INCLUDING_ARCHIVED` vs `READER_PAGE`) and selected `archivedAt: true`.
- `apps/api/src/modules/docs/docs.repository.ts`: Added `archivedAt: null` to `LIVE_PAGE` and rejected `alias.page.archivedAt !== null` in `resolvePageRef`.
- `apps/api/src/modules/docs/__tests__/docs.reads.repository.test.ts`: Updated `READER_WHERE` and `getPendingPageWithSections` assertions to include `archivedAt: null`.
- `apps/api/src/modules/docs/__tests__/docs.archive.test.ts`: New test suite verifying bulk archive, restore, delete, confirm guard, maintainer authorization, 100-ID cap, cross-project isolation, read-path hiding, `includeArchived=true`, and pure catalog filtering.

## Pre-existing edits kept/changed/removed

- `apps/api/prisma/schema/docs.prisma`: **Kept and extended** — kept `archivedAt` and `archivedBy` fields on `DocsPage`; added `@@index([tenantId, projectId, archivedAt])`.
- `apps/api/prisma/migrations/20261118182000_docs_page_archive/migration.sql`: **Kept and extended** — kept `ALTER TABLE` adding `archived_at` and `archived_by`; added matching index DDL.
- `apps/api/src/modules/docs/docs.archive.repository.ts`: **Kept and changed** — kept function signatures, `MAX_BULK_PAGE_IDS`, `BulkPagesResult`, deduplication, partitioning, and transactional `deletePages`; changed `archivePages`/`restorePages` to run inside `prisma.$transaction`, set `updatedAt`, and import `MAX_BULK_PAGE_IDS` from `docs.schemas.ts`.
- `apps/api/src/modules/docs/docs.archive.ts`: **Changed and removed dead code** — kept `resolveApprovalActor` + tenant/project resolution; **fixed** `deletePages` default argument from `{ confirm: true }` (fail-open bug) to `{}` (fail-closed) and simplified signature to `options: { confirm?: boolean } = {}`; **changed** validation errors to field-attributed `projects/invalid-request`; **removed** unused `DOCS_ARCHIVE_WORKFLOWS` constant.
- `apps/api/src/modules/docs/docs.routes.ts`: **Changed** — kept `maintainPagesAccess` middleware stack; **removed** bogus double-prefixed routes `'/docs/pages/archive'`, `'/docs/pages/restore'`, `'/docs/pages/delete'` (router is already mounted under `/docs`); updated handler names to `controller.archivePages`, `controller.restorePages`, `controller.deletePages`.
- `apps/api/src/modules/docs/docs.controller.ts`: **Changed** — kept `archivePages`, `restorePages`, `deletePages` and `includeArchived` wiring on `listNav`, `catalog`, `catalogSet`; **removed** redundant duplicate alias exports (`archive` / `restore`); switched bulk body parsing to `parseRequestInput`; extracted `ensureMaintainerReadScope`.
- `apps/api/src/modules/docs/docs.schemas.ts`: **Changed** — kept `optionalBooleanQuery`, `listPagesQuerySchema`, `catalogQuerySchema`, `pageKeyQuerySchema` refactor, and `setMenuQuerySchema.includeArchived`; **changed** `bulkPagesBodySchema` to enforce `.min(1).max(100)` and `deletePagesBodySchema` to enforce `confirm: z.literal(true)`; **removed** unused `includeArchived` addition on unused `summariesQuerySchema`.

## Decisions taken

- **Preserve `DocsPage.lifecycle` on archive/restore:** `archivePages` sets `archivedAt` and `archivedBy` (and `restorePages` clears both to `null`) without overwriting `lifecycle`, so a page that was `'deprecated'` keeps its lifecycle value if archived and restored. Reader queries filter both `lifecycle: { not: 'archived' }` and `archivedAt: null`.
- **Route paths under `/docs` mount:** Mounted at `/pages/archive`, `/pages/restore`, `/pages/delete` inside `createDocsRouter()` (giving full paths `/v1/organizations/:organizationId/projects/:projectId/docs/pages/{archive,restore,delete}`), matching existing `/pages/:pageRef/approve` and `/pages/patch`.
- **Keep `readDocs` internal-key guard on `GET /pages`, `GET /catalog`, `GET /catalog/sets/:setKey`:** Existing test `docs.reads.routes.test.ts` explicitly asserts that `GET /catalog` requires the internal key. Maintainer checks for `includeArchived=true` reuse `resolveDocsReadScope`, returning `403 projects/docs-approval-forbidden` for non-maintainers and failing closed when identity lookup is unavailable.
- **Keep `docsNavPageSchema` strictness:** Did not add `archivedAt` to serialized `DocsNavPage` output because `sdk/src/types/docs.ts` defines `docsNavPageSchema` as `z.strictObject` and `sdk/**` is out of scope.
- **Defense-in-depth `archivedAt` filtering:** Enforced `archivedAt: null` both in Prisma repository queries (`docs.reads.repository.ts`, `docs.catalog.repository.ts`, `docs.repository.ts`) and in pure/service layers (`docs.catalog.ts`, `docs.reads.ts`).

## Verification

| Command | Result | Status |
|---|---|---|
| `pnpm --filter ./apps/api prisma validate` | Failed (exit 1): pnpm requires `exec` because `apps/api/package.json` has no `"prisma"` script | observed |
| `pnpm --filter ./apps/api exec prisma validate` | Passed (exit 0): `The schemas at prisma/schema are valid` | observed |
| `pnpm vitest run apps/api/src/modules/docs/__tests__/docs.archive.test.ts` | Failed (exit 1): root `vitest.config.ts` excludes `apps/api/**` (`No test files found`) | observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/docs/__tests__/docs.archive.test.ts src/modules/docs/__tests__/docs.reads.repository.test.ts src/modules/docs/__tests__/docs.reads.routes.test.ts src/modules/docs/__tests__/docs.reads.test.ts src/modules/docs/__tests__/docs.catalog.test.ts src/modules/docs/__tests__/docs.approval.routes.test.ts` | Passed (exit 0): 6 test files passed, 116 tests passed (0 failed) | observed |
| `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/docs/__tests__/` | Passed (exit 0): 35 test files passed, 4 DB-guarded files skipped (396 tests passed, 39 skipped, 0 failed) | observed |
| `pnpm tsc --noEmit -p apps/api` | Failed (exit 1, SIGABRT): Node default ~2 GB heap OOM during typecheck | observed |
| `NODE_OPTIONS="--max-old-space-size=3584" pnpm tsc --noEmit -p apps/api` | Failed (exit 1, SIGABRT): 3.5 GB heap OOM during typecheck | observed |
| `NODE_OPTIONS="--max-old-space-size=5120" pnpm --filter @876/projects-api typecheck` | Exit 2 with 267 pre-existing errors across 59 untouched files; **0 errors in all 12 files created/modified by this Brief** (verified by grepping `^src/modules/docs/` in full output) | observed |
| `pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs src/modules/docs/docs.archive.ts src/modules/docs/docs.archive.repository.ts src/modules/docs/docs.controller.ts src/modules/docs/docs.routes.ts src/modules/docs/docs.schemas.ts src/modules/docs/docs.reads.ts src/modules/docs/docs.reads.repository.ts src/modules/docs/docs.catalog.ts src/modules/docs/docs.catalog.repository.ts src/modules/docs/docs.repository.ts src/modules/docs/__tests__/docs.archive.test.ts src/modules/docs/__tests__/docs.reads.repository.test.ts` | Passed (exit 0): 0 errors, 1 pre-existing warning (`_anchors` unused on line 100 of `docs.catalog.repository.ts`) | observed |
| `pnpm check:architecture` | Failed (exit 1): pre-existing `ENOENT` for removed `deploy/netlify/api/functions/api.mts` | observed |
| `fleet-reap` | Exit 0: reported only `hz-main disk / at 89% (limit 85%)`; no leftover sessions/processes from this run | observed |
| DB-backed migration/integration tests (`pnpm test:api:docs-db`) | Not run (shared rules prohibit running migrations against shared databases) | not run |
| `next build` / `pnpm agent-tools:build` | Not run (prohibited by `00-shared-rules.md`) | not run |

## Out-of-scope edits

To complete Step 5 at the actual Prisma/SQL layer and keep existing tests green, four closely related files inside `apps/api/src/modules/docs/` that were not individually named in the Continuation list were edited:
- `apps/api/src/modules/docs/docs.reads.repository.ts` — owns `LIVE_PAGE`, `READER_PAGE`, and `listReaderPages` (Prisma queries backing `docs.reads.ts`).
- `apps/api/src/modules/docs/docs.catalog.repository.ts` — owns `listCatalogPages` (Prisma query backing `docs.reads.ts` / `docs.catalog.ts`).
- `apps/api/src/modules/docs/docs.repository.ts` — owns `resolvePageRef` and `docsPageExists` (page resolution backing `docs.reads.ts`).
- `apps/api/src/modules/docs/__tests__/docs.reads.repository.test.ts` — asserts the exact `READER_PAGE` and `getPendingPageWithSections` Prisma `where` clauses.

Zero files outside `apps/api/prisma/schema/docs.prisma`, `apps/api/prisma/migrations/20261118182000_docs_page_archive/`, `apps/api/src/modules/docs/`, and this report were modified. In particular, `apps/api/src/modules/workflows/**`, `apps/api/src/modules/delivery/**`, `apps/api/src/modules/plans/**`, `sdk/**`, `cli/**`, `mcp/**`, `plans/mcp-tool-surface/**`, and `scripts/agent-tools/fleet-reap.sh` were untouched.

## Not done

- Workflow registrations for `docs.archive`, `docs.restore`, and `docs.delete` in `plans/mcp-tool-surface/inventory.csv` / `mcp/src/operations/catalog.ts`, `mcp/src/tool-policy.ts`, `mcp/src/docs-unit-tools.ts`, and matching SDK resource methods in `sdk/src/resources/docs.ts` (all in paths forbidden by the Continuation note; exact snippets are provided below).
- Prisma client regeneration (`pnpm --filter @876/projects-api db:generate`) was not re-run because the pre-existing generated client in `apps/api/src/db/generated/prisma/models/DocsPage.ts` already includes `archivedAt: Date | null` and `archivedBy: string | null`, and the added `@@index` does not change generated client types.

## Notes for the orchestrator

### 1. Exact lines to register `docs.archive`, `docs.restore`, and `docs.delete` workflows

`docs.write` is registered across `plans/mcp-tool-surface/inventory.csv` (which generates `mcp/src/operations/catalog.ts`), `mcp/src/tool-policy.ts`, `mcp/src/docs-unit-tools.ts`, and `sdk/src/resources/docs.ts`.

**A. `plans/mcp-tool-surface/inventory.csv`** (then run `node scripts/agent-tools/inventory-to-catalog.mjs`, which updates `mcp/src/operations/catalog.ts`):
```csv
docs_archive,docs.archive,workflow,write,agent orchestrator,0,handler mcp/src/docs-unit-tools.ts
docs_restore,docs.restore,workflow,write,agent orchestrator,0,handler mcp/src/docs-unit-tools.ts
docs_delete,docs.delete,workflow,destructive,agent orchestrator,0,handler mcp/src/docs-unit-tools.ts
```

Which produces in **`mcp/src/operations/catalog.ts`** (next to `'docs.write'`):
```ts
  'docs.archive': {
    route: 'workflow',
    effect: 'write',
    legacy: 'docs_archive',
  },
  'docs.delete': {
    route: 'workflow',
    effect: 'destructive',
    legacy: 'docs_delete',
  },
  'docs.restore': {
    route: 'workflow',
    effect: 'write',
    legacy: 'docs_restore',
  },
```

**B. `mcp/src/tool-policy.ts`** (next to `'docs.write'` around line 145):
```ts
  'docs.archive': {
    access: 'write',
    capability: 'documentation.manage',
    resource: 'Project',
  },
  'docs.restore': {
    access: 'write',
    capability: 'documentation.manage',
    resource: 'Project',
  },
  'docs.delete': {
    access: 'write',
    capability: 'documentation.manage',
    resource: 'Project',
  },
```

**C. `sdk/src/resources/docs.ts`** (add methods on `createDocsResource`, alongside `patch` / `pages`):
```ts
    archivePages(
      organizationId: string,
      projectId: string,
      input: { pageIds: string[] },
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/pages/archive`,
          body: input,
          signal: options.signal,
        },
        z.strictObject({
          updated: z.array(z.string()),
          missing: z.array(z.string()),
        })
      )
    },
    restorePages(
      organizationId: string,
      projectId: string,
      input: { pageIds: string[] },
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/pages/restore`,
          body: input,
          signal: options.signal,
        },
        z.strictObject({
          updated: z.array(z.string()),
          missing: z.array(z.string()),
        })
      )
    },
    deletePages(
      organizationId: string,
      projectId: string,
      input: { pageIds: string[]; confirm: true },
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId, projectId)}/pages/delete`,
          body: input,
          signal: options.signal,
        },
        z.strictObject({
          updated: z.array(z.string()),
          missing: z.array(z.string()),
        })
      )
    },
```

**D. `mcp/src/docs-unit-tools.ts`** (next to `server.registerTool('docs.write', ...)` at line 540):
```ts
  const bulkPagesOutputSchema = z.strictObject({
    updated: z.array(z.string()),
    missing: z.array(z.string()),
  })
  const pageIdsField = z
    .array(z.string().trim().min(1))
    .min(1)
    .max(100)
    .describe('Up to 100 Docs page IDs.')

  server.registerTool(
    'docs.archive',
    {
      outputSchema: bulkPagesOutputSchema,
      description:
        'Archive up to 100 Docs pages in bulk (reversible). Archived pages are hidden from readers.',
      inputSchema: lenientSchema(
        z.strictObject({ pageIds: pageIdsField, project })
      ),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      const ref = args.project ?? process.env.PROJECTS_PROJECT_ID
      if (!ref)
        return toolError(
          'projects/invalid-request',
          'Supply project or set PROJECTS_PROJECT_ID.'
        )
      const denial = requireWriteCapability(config, 'documentation.manage', {
        projectId: ref,
      })
      if (denial) return denial
      const result = await client.docs.archivePages(config.organizationId, ref, {
        pageIds: args.pageIds,
      })
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `Archived ${result.data.updated.length} page(s); ${result.data.missing.length} missing.`,
        result.data
      )
    })
  )

  server.registerTool(
    'docs.restore',
    {
      outputSchema: bulkPagesOutputSchema,
      description: 'Restore up to 100 previously archived Docs pages in bulk.',
      inputSchema: lenientSchema(
        z.strictObject({ pageIds: pageIdsField, project })
      ),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      const ref = args.project ?? process.env.PROJECTS_PROJECT_ID
      if (!ref)
        return toolError(
          'projects/invalid-request',
          'Supply project or set PROJECTS_PROJECT_ID.'
        )
      const denial = requireWriteCapability(config, 'documentation.manage', {
        projectId: ref,
      })
      if (denial) return denial
      const result = await client.docs.restorePages(config.organizationId, ref, {
        pageIds: args.pageIds,
      })
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `Restored ${result.data.updated.length} page(s); ${result.data.missing.length} missing.`,
        result.data
      )
    })
  )

  server.registerTool(
    'docs.delete',
    {
      outputSchema: bulkPagesOutputSchema,
      description:
        'Permanently delete up to 100 Docs pages and their revisions in bulk. Destructive; requires confirm: true.',
      inputSchema: lenientSchema(
        z.strictObject({
          pageIds: pageIdsField,
          confirm: z.literal(true).describe('Must be true to delete pages.'),
          project,
        })
      ),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      const ref = args.project ?? process.env.PROJECTS_PROJECT_ID
      if (!ref)
        return toolError(
          'projects/invalid-request',
          'Supply project or set PROJECTS_PROJECT_ID.'
        )
      const denial = requireWriteCapability(config, 'documentation.manage', {
        projectId: ref,
      })
      if (denial) return denial
      const result = await client.docs.deletePages(config.organizationId, ref, {
        pageIds: args.pageIds,
        confirm: args.confirm,
      })
      if (result.error) return toolError(result.error)
      return toolSuccess(
        `Deleted ${result.data.updated.length} page(s); ${result.data.missing.length} missing.`,
        result.data
      )
    })
  )
```

### 2. Auth interaction to verify before wiring MCP callers

Per Step 3 ("use the same check `docs.approval.ts` uses for approval"), `docs.archive.ts` calls `resolveApprovalActor(organizationId, verifiedUserId)`, which requires a **verified person session** (`Authorization: Bearer <session-token>` resolved via `getSessionPrincipal(res)`) and rejects internal service / agent credentials with `403 projects/docs-approval-forbidden`. That matches human-maintainer-only protection in the web UI (via session forwarding), but means an MCP server calling the API solely with a service token / delegation token will get `403` unless a verified maintainer session is forwarded or an intentional policy change is made for MCP.

### 3. Follow-ups for Phase 3c (UI)

When Phase 3c adds the maintainer UI (`includeArchived=true` toggle + multi-select archive/restore/delete), note that `sdk/src/types/docs.ts` (`docsNavPageSchema`, `docsPageSchema`) uses `z.strictObject` and does not yet expose `archivedAt` / `archivedBy`, and `sdk/src/resources/docs.ts` `pages`/`catalog`/`setMenu` methods do not yet forward `includeArchived` in query params. Add those in `sdk/` before wiring the UI.

### 4. Host disk notice

`fleet-reap` reported `hz-main disk / at 89% (limit 85%)` (8.1G free on `/dev/sda1`).


## Fix pass 1

Addressed review findings F01–F11 from `plans/ecosystem-docs-engine/reports/03a-review.md` within the allowed paths (`apps/api/src/modules/docs/**`, `apps/api/prisma/schema/docs.prisma`, migration `20261118182000_docs_page_archive`, and this report). Left F03 and all edits outside `apps/api/src/modules/docs/**` untouched and listed them under **Not done**.

### Findings F01–F11

- **F01 (major — partially done; 1 out-of-scope file deferred):** Added `archivedAt: null` (or `p.archived_at IS NULL`) to every in-scope reader-adjacent, progress, readiness, undecided, and teamspace query, plus one unit test per touched function asserting archived pages are excluded:
  - `apps/api/src/modules/docs/docs.context.repository.ts:10` (`countUnboundPages`), `:27` (`listCoveredPages`), `:59` (`listPagesByEntityIds`) — tested in `apps/api/src/modules/docs/__tests__/docs.archive-exclusions.test.ts:203,221,252`.
  - `apps/api/src/modules/docs/docs.gaps.ts:239` (`computeDocsGaps`) — defaulted `archivedAt: null` in mock `docsPage.create` (`docs.gaps.test.ts:186`) and added test at `apps/api/src/modules/docs/__tests__/docs.gaps.test.ts:840`.
  - `apps/api/src/modules/docs/docs.progress.ts:12` (`activeUnits`, exercised via `listActiveUnits`) — tested in `apps/api/src/modules/docs/__tests__/docs.archive-exclusions.test.ts:270`.
  - `apps/api/src/modules/docs/docs.readiness.repository.ts:28` (`countUnitReadiness` raw SQL: added `AND p.archived_at IS NULL` alongside `p.lifecycle = 'active'`) — tested in `apps/api/src/modules/docs/__tests__/docs.archive-exclusions.test.ts:299`.
  - `apps/api/src/modules/docs/docs.known.ts:152` (`knownForPaths`) — tested in `apps/api/src/modules/docs/__tests__/docs.known.test.ts:630`.
  - `apps/api/src/modules/docs/docs.reconcile.ts:286` (`evaluateRunDocs`, the `lifecycle: { not: 'archived' }` query) and `:584` (`docsPublishedByExecution`) — tested in `apps/api/src/modules/docs/__tests__/docs.reconcile.test.ts:279`.
  - `apps/api/src/modules/docs/docs.undecided.repository.ts:16` (`listUnitPagesWithFields`) — tested in `apps/api/src/modules/docs/__tests__/docs.archive-exclusions.test.ts:311`.
  - `apps/api/src/modules/docs/docs.teamspaces.routes.ts:446` (`POST /:teamspaceId/pages`) — tested in `apps/api/src/modules/docs/__tests__/docs.archive-exclusions.test.ts:335`.
  - **Deferred (out of scope):** `apps/api/src/modules/software/software.repository.ts:1248` (`listSystemMapUnitPages`) is outside `apps/api/src/modules/docs/**`; listed under **Not done**.
- **F02 (major — API side done; SDK schema & runbook deferred):**
  - Added `archivedAt: true` to `NAV_SELECT` in `apps/api/src/modules/docs/docs.reads.repository.ts:22` (tested in `apps/api/src/modules/docs/__tests__/docs.reads.repository.test.ts:58`).
  - Removed the dead cast-based `visible` filter in `listNav` (`apps/api/src/modules/docs/docs.reads.ts:297-333`), since `listReaderPages` already gates on `READER_PAGE`.
  - Added `archivedAt?: Date | null` to `NavRow`, `DocsNavPageWithArchive`, and `toNavPage(row, includeArchived)` in `apps/api/src/modules/docs/docs.reads.ts:108-169` so `GET /pages?includeArchived=true` emits `archivedAt: string | null` (ISO timestamp or `null`). Default reader `GET /pages` and detail breadcrumb `parents` continue omitting `archivedAt` so untouched `sdk/src/types/docs.ts` (`docsNavPageSchema`, which is `z.strictObject`) does not break live callers or strict schema parsing.
  - Updated `item` / `buildSetMenu` / `basicsGroup` in `apps/api/src/modules/docs/docs.catalog.ts:524-556,571-576,926-976` so `GET /catalog/sets/:setKey?includeArchived=true` emits `archivedAt: string | null` (ISO) on menu items while default reader menus stay unchanged.
  - Tested ISO `archivedAt` output on `GET /pages?includeArchived=true`, `GET /catalog/sets/...&includeArchived=true`, and pure `buildSetMenu` in `apps/api/src/modules/docs/__tests__/docs.archive.test.ts:581-642,1139-1166`.
  - **Deferred (out of scope):** Adding optional nullable `archivedAt` to `docsNavPageSchema`/`DocsNavPage` and `docsPageSchema` in `sdk/src/types/docs.ts`, extending `docsSetMenuSchema`/`docsCatalogSchema` in `sdk/src/types/docs-catalog.ts` (after which `toNavPage` and `toPage` can emit `archivedAt` unconditionally), and recording this blocking dependency for Phase 3c in `plans/ecosystem-docs-engine/runbook.md` are outside allowed paths (`sdk/**`, `plans/**`); listed under **Not done**.
- **F03 (major — intentionally left untouched):** Excluded per instructions (`mcp/**` and `sdk/**` are owned by another orchestrator). Listed under **Not done** along with the unresolved auth policy question (`resolveApprovalActor` person-session requirement vs service-token MCP calls).
- **F04 (major — done):**
  - Updated repository signatures to `archivePages(tenantId, projectId, pageIds, actorId)`, `restorePages(tenantId, projectId, pageIds)`, and `deletePages(tenantId, projectId, pageIds)` and added `tenantId` to every `findMany`, `updateMany`, and `deleteMany` `where` clause in `apps/api/src/modules/docs/docs.archive.repository.ts:53-157`.
  - Passed `scope.data.tenant.id` from `apps/api/src/modules/docs/docs.archive.ts:54-59,81-85,116-120`.
  - Updated existing repository calls and added a cross-tenant isolation test in `apps/api/src/modules/docs/__tests__/docs.archive.test.ts:805-876,1034-1042`.
- **F05 (minor — done):**
  - Selected `{ id: true, archivedAt: true }` and added `partitionIdempotentPageIds` in `apps/api/src/modules/docs/docs.archive.repository.ts:21-40,62-86,98-122`.
  - `archivePages` updates only rows with `archivedAt === null` (also guarded by `archivedAt: null` in `updateMany`); `restorePages` updates only rows with `archivedAt !== null` (guarded by `archivedAt: { not: null }` in `updateMany`). Rows already in the target state are skipped silently (omitted from both `updated` and `missing`; `missing` stays strictly for nonexistent IDs) and their timestamps/`archivedBy` are preserved.
  - Added idempotency tests in `apps/api/src/modules/docs/__tests__/docs.archive.test.ts:878-943`.
- **F06 (minor — done):**
  - Added a JSDoc comment on `deletePages` in `apps/api/src/modules/docs/docs.archive.repository.ts:126-133` documenting that deletion does not require archive-first (D06), deleting a parent re-parents children to root (`parentPageId = null`) via `onDelete: SetNull` on `DocsPageTree`, and explicit `docsRevision.deleteMany` runs in the same transaction before `docsPage.deleteMany`.
- **F07 (minor — done):**
  - Removed the four redundant `archivedAt != null` checks in `retrieveDetail` and `listRevisions` at `apps/api/src/modules/docs/docs.reads.ts:453,469,482,627`, and added a comment at `apps/api/src/modules/docs/docs.reads.ts:449-451` noting that `LIVE_PAGE`/`READER_PAGE` already exclude archived pages and `retrieveDetail` has no `includeArchived` preview path in this phase.
- **F08 (minor — done):**
  - Policy chosen: **reject writes targeting archived pages with a clear error** (never silently write into a hidden archived page and never silently unarchive a maintainer-archived page; `docs.init` skips existing archived stubs without unarchiving or colliding).
  - `apps/api/src/modules/docs/docs.units.repository.ts:136` (`checkState` adds `archivedAt: null`), `:293-307` (`writeBatch` refuses an archived target page with a per-unit `projects/invalid-request` error while still publishing sibling units), `:415-419` (avoids parenting a newly created unit under an archived container page). Tested in `apps/api/src/modules/docs/__tests__/docs.units.repository.test.ts:99-104,335-374`.
  - `apps/api/src/modules/docs/docs.unit-publication.repository.ts:81-96` (`validateBatch` throws `PublicationEvidenceError` when `page.archivedAt != null` or when `createPage` collides with an archived page's key, and adds `tenantId` to the key lookup). Tested in `apps/api/src/modules/docs/__tests__/docs.unit-publication.repository.test.ts:168-210`.
  - `apps/api/src/modules/docs/docs.collectors.repository.ts:254,279` (`ensureReferenceSection` returns `null` when parent or page is archived), `:563` (`prepareTypedocReferences` returns `projects/docs-section-conflict`), `:813` (`prepareSchemaReferences` returns `projects/docs-section-conflict`). Tested in `apps/api/src/modules/docs/__tests__/docs.collectors.test.ts:1315-1339`.
  - `apps/api/src/modules/docs/docs.init.repository.ts:163-165`: added policy comment explaining that `existing` intentionally matches archived pages so `docs.init` skips them (`created: false`) instead of unarchiving or colliding on `(projectId, key)`.
- **F09 (minor — done):**
  - Upgraded the Prisma mock in `apps/api/src/modules/docs/__tests__/docs.archive.test.ts:148-257` so `$transaction` passes a distinct `tx` client (separate from top-level `prisma`) with snapshot-and-rollback semantics.
  - Updated the delete test (`apps/api/src/modules/docs/__tests__/docs.archive.test.ts:743-761`) to assert both `docsRevision.deleteMany` and `docsPage.deleteMany` were called on `tx` (not top-level `prisma`) with `tenantId` and `projectId`, and added a rollback test (`apps/api/src/modules/docs/__tests__/docs.archive.test.ts:777-803`) where `tx.docsPage.deleteMany` throws and both revisions and pages are restored.
- **F10 (minor — done):**
  - Corrected line 10 of this report from `9 new tests` to `8 new tests` for the initial pass. After Fix pass 1, `docs.archive.test.ts` runs **11 tests** and new `docs.archive-exclusions.test.ts` runs **7 tests** (412 total passing tests across 36 non-DB files in `apps/api/src/modules/docs/__tests__/`).
- **F11 (minor — no action):** Migration `20261118182000_docs_page_archive` and its index kept unchanged per review.

### Not done (outside allowed paths)

- **F01 (`apps/api/src/modules/software/software.repository.ts:1248`):** Add `archivedAt: null` to the `where` clause in `listSystemMapUnitPages` (`apps/api/src/modules/software/**` is outside `apps/api/src/modules/docs/**`), plus a matching unit test.
- **F02 (`sdk/src/types/docs.ts`, `sdk/src/types/docs-catalog.ts`, `plans/ecosystem-docs-engine/runbook.md`):** Add optional nullable `archivedAt: z.string().nullable().optional()` to `docsNavPageSchema`, `docsPageSchema`, `docsSetMenuSchema` items, and catalog schemas if needed (`sdk/**` is forbidden), then emit `archivedAt` unconditionally from `toNavPage`/`toPage` if desired; record as a blocking dependency for Phase 3c in `plans/ecosystem-docs-engine/runbook.md` (`plans/**` is forbidden).
- **F03 (`mcp/**`, `sdk/**`, `plans/mcp-tool-surface/**`):** Register `docs.archive`, `docs.restore`, and `docs.delete` workflows (owned by another orchestrator; exact snippets already provided in **Notes for the orchestrator** above) and decide the person-session vs service-token MCP auth policy for `resolveApprovalActor` before Phase 3b.

### Verification (Fix pass 1)

| Command | Result | Status |
|---|---|---|
| `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/docs/__tests__/` | Passed (exit 0): 36 test files passed, 4 DB-guarded files skipped (412 tests passed, 39 skipped, 0 failed) | observed |
| `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/docs/__tests__/docs.archive.test.ts src/modules/docs/__tests__/docs.archive-exclusions.test.ts` | Passed (exit 0): 2 test files passed, 18 tests passed (11 in `docs.archive.test.ts`, 7 in `docs.archive-exclusions.test.ts`) | observed |
| `pnpm --filter ./apps/api exec prisma validate` | Passed (exit 0): `The schemas at prisma/schema are valid` | observed |
| `NODE_OPTIONS="--max-old-space-size=5120" pnpm --filter @876/projects-api typecheck` | Exit 2 with 266 pre-existing errors across untouched files/lines; **0 errors in any line/file created or modified in Fix pass 1** (verified by grepping `^src/modules/docs/` in full output) | observed |
| `pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs <all 26 touched/created files in src/modules/docs/>` | Passed (exit 0): 0 errors, 1 pre-existing warning (`_resolve` unused on `docs.teamspaces.routes.ts:942`) | observed |
| `pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs src/modules/docs/__tests__/docs.archive-exclusions.test.ts src/modules/docs/__tests__/docs.unit-publication.repository.test.ts` | Passed (exit 0): 0 errors, 0 warnings | observed |
| `fleet-reap` | Exit 0: reported only `hz-main disk / at 90% (limit 85%)`; no leftover sessions/processes | observed |
| DB-backed docs tests (`pnpm test:api:docs-db`) | Not run (shared rules prohibit running migrations against shared databases) | not run |

## Follow-ups (2026-11-19)

Completed the two remaining Phase 3a follow-ups from F01 (`software.repository.ts`) and F02 (`sdk` types + docs module cleanup):

### Changes

- **F01 (`apps/api/src/modules/software/software.repository.ts`):** Added `archivedAt: null` to the `prisma.docsPage.findMany` `where` clause in `listSystemMapUnitPages` so archived overview and workflow unit pages are excluded from the system map.
- **F01 test (`apps/api/src/modules/software/__tests__/software.repository.test.ts`):** Added unit test verifying `listSystemMapUnitPages` passes `archivedAt: null` and excludes archived docs pages for both `'overview'` and `'workflow'` unit kinds while still parsing fields for live pages.
- **F02 SDK (`sdk/src/types/docs.ts`):** Added optional nullable ISO-8601 datetime `archivedAt: z.iso.datetime({ offset: true }).nullable().optional()` to `docsPageSchema` and `docsNavPageSchema` (which updates the inferred `DocsNavPage` type), matching what the API emits when `includeArchived=true`.
- **F02 SDK (`sdk/src/types/docs-catalog.ts`):** Added optional nullable ISO-8601 datetime `archivedAt: z.iso.datetime({ offset: true }).nullable().optional()` to the set menu item schema inside `docsSetMenuSchema`.
- **F02 SDK tests (`sdk/src/types/docs.test.ts`, `sdk/src/types/docs-catalog.test.ts`):** Added tests verifying `docsPageSchema`, `docsNavPageSchema`, and `docsSetMenuSchema` items accept omitted `archivedAt`, `archivedAt: null`, and ISO datetime strings (preserving them in parsed output) while rejecting non-ISO strings and numeric timestamps.
- **F02 API cleanup (`apps/api/src/modules/docs/docs.reads.ts`):** Removed temporary `DocsNavPageWithArchive` intersection type and `toNavPage` overloads; `toNavPage` and `listNav` now return `DocsNavPage` / `ServiceResult<DocsNavPage[]>` directly.
- **F02 API cleanup (`apps/api/src/modules/docs/docs.catalog.ts`):** Removed `& { archivedAt?: string | null }` intersection from `type MenuItem = DocsSetMenu['groups'][number]['items'][number]`.
- **F02 API test cleanup (`apps/api/src/modules/docs/__tests__/docs.archive.test.ts`):** Removed the casts that worked around missing SDK `archivedAt` types (`maintainerNav.body.data as Array<...>`, `maintainerMenu.body.data as { ... }`, `(maintainerNav.body.data as { id: string }[])`, and `(i as { archivedAt?: string | null }).archivedAt`), validating `includeArchived=true` responses directly through `docsNavPageSchema.array().parse(...)` and `docsSetMenuSchema.parse(...)`.

### Verification (Follow-ups)

| Command | Result | Status |
|---|---|---|
| `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/docs/__tests__/` | Passed (exit 0): 38 test files passed, 4 DB-guarded files skipped (426 tests passed, 39 skipped, 0 failed) | observed |
| `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/software/__tests__/software.repository.test.ts` | Passed (exit 0): 1 test file passed, 1 test passed | observed |
| `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/software/__tests__/software.repository.test.ts src/modules/software/__tests__/software-relations.repository.test.ts src/modules/software/__tests__/software.system-map.test.ts` | Passed (exit 0): 3 test files passed, 8 tests passed | observed |
| `pnpm --filter @876/projects exec vitest run src/types` | Passed (exit 0): 8 test files passed, 119 tests passed | observed |
| `pnpm --filter @876/projects exec vitest run src/resources/docs.test.ts` | Passed (exit 0): 1 test file passed, 16 tests passed | observed |
| `pnpm --filter @876/projects typecheck` | Failed (exit 134): Node default 2 GB heap OOM | observed |
| `NODE_OPTIONS="--max-old-space-size=4096" pnpm --filter @876/projects typecheck` | Exit 2 with 1 pre-existing error in untouched `src/resources/reviews.test.ts:83`; **0 errors in `sdk/src/types/**` and all touched files** | observed |
| `NODE_OPTIONS="--max-old-space-size=5120" pnpm --filter @876/projects-api typecheck` | Exit 2 with 266 pre-existing errors across untouched files; **0 errors in any file created or modified in this follow-up** | observed |
| `pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs src/modules/software/software.repository.ts src/modules/software/__tests__/software.repository.test.ts src/modules/docs/docs.reads.ts src/modules/docs/docs.catalog.ts src/modules/docs/__tests__/docs.archive.test.ts` | Exit 1 with 1 pre-existing `no-restricted-syntax` error on untouched `software.repository.ts:1248` (`prisma.docsPage.findMany`); **0 errors and 0 warnings on all other touched/created files** | observed |
| `pnpm --filter @876/projects exec eslint src/types/docs.ts src/types/docs.test.ts src/types/docs-catalog.ts src/types/docs-catalog.test.ts` | Passed (exit 0): 0 errors, 5 pre-existing unused-import warnings in `src/types/docs.test.ts` | observed |
