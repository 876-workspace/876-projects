# Phase 3c Report: Maintainer UI for bulk archive, restore and delete of docs pages

- Brief: `plans/ecosystem-docs-engine/briefs/03c-docs-maintainer-ui.md`
- Shared rules: `plans/ecosystem-docs-engine/briefs/00-shared-rules.md`
- Binding decision: `plans/ecosystem-docs-engine/decisions/D06-no-docs-in-codebases.md`
- Repository: `/root/projects/876-projects`
- Branch: `feature/ecosystem-docs-engine`
- Date: 2026-11-19

## Outcome

Complete — implemented the maintainer Docs page list with multi-select checkboxes, the `Show archived` filter (`includeArchived=true`), bulk `Archive`, `Restore`, and `Delete permanently` actions with sequential `<= 100` ID batching, destructive confirmation naming exact count and irreversibility (`confirm: true` sent only after confirmation), per-page `{ updated, missing }` result rendering, archived row marking, accessible focus restoration, and same-origin Next.js API routes gated on `docs.maintain`. Readers never see any bulk controls or archived rows.

All verification checks pass: `pnpm vitest run src/features/docs` passes all 39 files / 310 tests (0 failed); all 13 Phase 3c & maintain test files (55 tests) pass; `pnpm tsc --noEmit` exits 0 with 0 errors across the entire web app; ESLint exits 0 with 0 errors and 0 warnings across all 19 created/modified files; `fleet-reap` exits 0 with no leftovers.

## Work performed

1. **Audited Phase 3a API contracts and existing Docs maintainer surfaces:**
   - Verified `apps/api/src/modules/docs/docs.routes.ts`, `docs.controller.ts`, `docs.archive.ts`, `docs.reads.scope.ts`, and `docs.schemas.ts`:
     - `POST /docs/pages/archive`, `/restore`, `/delete` enforce `docs.maintain` via `resolveApprovalActor` and require the signed-in maintainer's bearer session access token (never the service credential), accept 1–100 `pageIds`, require `confirm: true` on `delete`, and return `{ updated: string[], missing: string[] }` (with already-in-target-state pages idempotently omitted from both arrays).
     - `GET /docs/pages?includeArchived=true` enforces `docs.maintain` via `requireInternalKey` + `resolveDocsReadScope` (service credential + `x-actor-membership-id`) and returns `DocsNavPage[]` with ISO `archivedAt`.
   - Verified `src/app/(app)/projects/[projectId]/docs/maintain/page.tsx` had no maintainer page list yet, only software concepts and coverage.
2. **Built shared bulk contracts and server-side API adapter (`src/features/docs/docs-bulk-contracts.ts`, `src/features/docs/docs-bulk-server.ts`):**
   - Added Zod schemas matching Phase 3a (`DOCS_BULK_BATCH_SIZE = 100`, `docsBulkPagesBodySchema`, `docsDeletePagesBodySchema`, `docsBulkPagesResultSchema`), `chunkPageIds` (deduplicating and slicing into batches of at most 100 IDs), and `isDocsPageArchived`.
   - Added `listMaintainerDocsPages` (delegating to `projects.docs.pages` when `!includeArchived`, and calling `GET /v1/organizations/:orgId/projects/:projectId/docs/pages?includeArchived=true` with service credential + `x-actor-membership-id`, failing closed with `503 projects/identity-unavailable` if membership resolution returns `null`).
   - Added `runBulkDocsPageAction` forwarding `POST /docs/pages/{archive|restore|delete}` with `Authorization: Bearer <session.accessToken>` and `retry: false`, plus shared Pattern-A route handler `handleBulkDocsActionRoute`.
3. **Added same-origin Next.js API route handlers (`src/app/api/projects/[projectId]/docs/pages/**`):**
   - `GET /api/projects/[projectId]/docs/pages` (`?includeArchived=true|false`)
   - `POST /api/projects/[projectId]/docs/pages/archive`
   - `POST /api/projects/[projectId]/docs/pages/restore`
   - `POST /api/projects/[projectId]/docs/pages/delete`
   - Every handler enforces `requireApiAccess({ module: 'documentation', permission: 'docs.maintain' })`, validates query/body schemas with Zod, and returns canonical `{ data, error }` envelopes with mapped HTTP statuses.
4. **Built browser bulk client (`src/features/docs/docs-bulk-client.ts`):**
   - Calls same-origin `/api/projects/:projectId/docs/pages*` endpoints.
   - Splits selections larger than 100 into sequential batches of at most 100 IDs, fails closed on `delete` unless `confirm === true`, preserves earlier completed batch results if a later batch fails, and reports `{ updated, missing, unchanged, failed, error }`.
5. **Built maintainer UI (`src/features/docs/components/docs-bulk-actions.tsx`, `docs-bulk-data.tsx`) and mounted it in `src/app/(app)/projects/[projectId]/docs/maintain/page.tsx`:**
   - Gated by `canMaintain`: renders `null` (and skips server fetch in `DocsBulkData`) when `false` so readers never see checkboxes, `Show archived`, action buttons, or archived rows.
   - Real `<input type="checkbox">` controls wired to real `<label htmlFor>` elements for every row, `Select all` (with indeterminate state), and `Show archived` (toggling `includeArchived=true|false` with stale-request abort/cancellation and error reversion).
   - Archived rows marked semantically (`data-archived="true"`) and visually (`bg-sunken/40`, `StatusDot` `Archived` + UTC date, non-link title).
   - `Delete permanently` opens a `ProjectsDialog` naming exact count and irreversibility (`This action cannot be undone.`), sets `initialFocus` on `Cancel`, sends `confirm: true` only after confirmation, and restores focus via `finalFocus` to the `Delete permanently` button on cancel/Escape/close or into the `role="status"` results region when the trigger disables after clearing selection.
   - Renders per-page results from `{ updated, missing }` (plus `Already archived` / `Already active` and partial-failure `Failed` rows).
6. **Added co-located unit, route, and component tests** covering reader hiding, labeled checkboxes, `Show archived`, batching > 100 (Archive and Delete), confirm flow + Cancel/Escape/post-confirm focus return, per-page result rendering, archived row marking, partial batch failure, and route authorization/validation.

## Changes

- `src/features/docs/docs-bulk-contracts.ts` (new): Shared constants (`DOCS_BULK_BATCH_SIZE = 100`), Zod schemas (`docsBulkPagesBodySchema`, `docsDeletePagesBodySchema`, `docsBulkPagesResultSchema`), `chunkPageIds`, and `isDocsPageArchived`.
- `src/features/docs/docs-bulk-server.ts` (new): Server-only Projects API adapter (`listMaintainerDocsPages`, `runBulkDocsPageAction`, `docsBulkErrorStatus`, `handleBulkDocsActionRoute`).
- `src/features/docs/docs-bulk-server.test.ts` (new): Unit tests for server adapter auth tiers, fail-closed membership resolution, fail-closed delete confirm guard, and 100-ID cap.
- `src/features/docs/docs-bulk-client.ts` (new): Client-side API wrapper with sequential `<= 100` ID batching, `includeArchived=true` fetching, partial-failure preservation, and `{ updated, missing, unchanged, failed }` aggregation.
- `src/features/docs/docs-bulk-client.test.ts` (new): Unit tests for chunking, `includeArchived=true`, >100 batching, confirm guard, partial batch failures, and error handling.
- `src/features/docs/components/docs-bulk-actions.tsx` (new): Maintainer bulk docs page list & controls (`DocsBulkActions`).
- `src/features/docs/components/docs-bulk-actions.test.tsx` (new): Component tests for reader hiding, labeled checkboxes, `Show archived` toggle + error reversion, >100 batching (Archive + Delete), delete confirm flow + initial/return focus (Cancel, Escape, post-confirm), per-page results rendering, archived row marking, and partial batch failure.
- `src/features/docs/components/docs-bulk-data.tsx` (new) + `src/features/docs/components/docs-bulk-data.test.tsx` (new): Server loader for `DocsBulkActions` with reader gate and error notice, plus tests.
- `src/app/api/projects/[projectId]/docs/pages/route.ts` + `route.test.ts` (new): `GET` route handler for maintainer page list (`includeArchived=true|false`) and tests.
- `src/app/api/projects/[projectId]/docs/pages/archive/route.ts` + `route.test.ts` (new): `POST` route handler for bulk archive and tests.
- `src/app/api/projects/[projectId]/docs/pages/restore/route.ts` + `route.test.ts` (new): `POST` route handler for bulk restore and tests.
- `src/app/api/projects/[projectId]/docs/pages/delete/route.ts` + `route.test.ts` (new): `POST` route handler for bulk permanent delete requiring `confirm: true` and tests.
- `src/app/(app)/projects/[projectId]/docs/maintain/page.tsx` + `page.test.tsx`: Mounted `<DocsBulkData>` behind `<Suspense>` in `DocsMaintainPage` with `canMaintain` and optional `includeArchived` search param, plus page test.

## Decisions

1. **Mount maintainer page list in `/projects/[projectId]/docs/maintain`:** No maintainer page list existed in `src/features/docs/**` or `src/app/(app)/projects/[projectId]/docs/maintain/page.tsx` (only software concepts and coverage). Adding a `Pages` section (`DocsBulkData` -> `DocsBulkActions`) inside `/projects/[projectId]/docs/maintain` keeps reader routes clean while exposing bulk page management where maintainers already work.
2. **Match Phase 3a auth boundaries without touching forbidden `sdk/**`:**
   - Bulk mutations (`POST /docs/pages/archive|restore|delete`) use the signed-in person's bearer `session.accessToken` (matching `src/app/api/projects/[projectId]/docs/approve/route.ts`), because `apps/api`'s `resolveApprovalActor` rejects service credentials with `403`.
   - `GET /docs/pages?includeArchived=true` uses the service credential + `x-actor-membership-id` (matching `apps/api`'s `requireInternalKey` + `resolveDocsReadScope`) and fails closed with `503` if `resolveTeamActorMembershipId` returns `null`. When `includeArchived` is false, `projects.docs.pages` is called directly.
   - Because `sdk/**` is forbidden to edit in this Brief, the HTTP adapter lives in `src/features/docs/docs-bulk-server.ts` using `@876/projects/shared/core/client/index` (`sendClientRequest`) and `docsNavPageSchema` from `@876/projects/contracts`, keeping browser traffic strictly same-origin through `/api/projects/[projectId]/docs/pages*` per `.agents/rules/app-api-routing.md`.
3. **Defense-in-depth reader hiding:** `DocsBulkActions` and `DocsBulkData` both check `canMaintain` (`docs.maintain`) and return `null` when false, ensuring readers never see controls or archived rows even if reused outside `/maintain`.
4. **Sequential batching with partial-failure preservation:** Selections over 100 IDs are deduplicated and split into sequential calls of at most 100 IDs. If a later batch fails, earlier `updated`/`missing`/`unchanged` results are preserved and displayed, and only `failed` IDs remain selected so the maintainer can retry.
5. **Accessible destructive dialog focus management:** `ProjectsDialogContent` uses `initialFocus={cancelDeleteRef}` so accidental Enter/Space cannot trigger permanent deletion, and `finalFocus` returning to the `Delete permanently` button on Cancel/Escape/close or into the `role="status"` results summary when the trigger button disables after selection clears.

## Verification

| Command | Result | Status |
|---|---|---|
| `pnpm vitest run src/app/(app)/projects/[projectId]/docs/maintain src/app/api/projects/[projectId]/docs/approve src/app/api/projects/[projectId]/docs/project-config` (baseline) | Passed (exit 0): 6 test files passed, 24 tests passed | observed |
| `pnpm vitest run src/features/docs` (baseline, before Phase 6 was committed) | Exit 1: 30 passed, 5 pre-existing failing files from uncommitted Phase 6 work (`docs-feature-links.test.tsx`, `docs-reference-article.test.tsx`, `docs-units.test.tsx`, `docs-tiers.test.tsx`, `docs-page-view.test.tsx`) | observed |
| `pnpm vitest run src/features/docs/docs-bulk-client.test.ts src/features/docs/docs-bulk-server.test.ts src/features/docs/components/docs-bulk-actions.test.tsx src/features/docs/components/docs-bulk-data.test.tsx src/app/api/projects/[projectId]/docs/pages src/app/(app)/projects/[projectId]/docs/maintain` | Passed (exit 0): 13 test files passed, 55 tests passed (0 failed) | observed |
| `pnpm vitest run src/features/docs` (final) | Passed (exit 0): 39 test files passed, 310 tests passed (0 failed) | observed |
| `NODE_OPTIONS="--max-old-space-size=4096" pnpm tsc --noEmit` | Passed (exit 0): 0 errors across the entire web app | observed |
| `pnpm exec eslint <all 19 created/modified Phase 3c files>` | Passed (exit 0): 0 errors, 0 warnings | observed |
| `fleet-reap` | Passed (exit 0): clean, no leftover sessions or processes | observed |
| `git status -s` / `git diff --stat` | Verified only Phase 3c Owns files (+ this report) were created/modified; untouched pre-existing other-session files (`plans/mcp-tool-surface/**`, `scripts/agent-tools/fleet-reap.sh`) left intact | observed |
| `next build` / `pnpm agent-tools:build` | Not run (prohibited by `00-shared-rules.md` and `03c-docs-maintainer-ui.md`) | not run |
| Live browser verification | Not run (covered in Phase 8 per `plans/ecosystem-docs-engine/plan.md`) | not run |

## Out-of-scope edits

None. All edits are strictly within `src/features/docs/**`, `src/app/**/docs/**`, and this report (`plans/ecosystem-docs-engine/reports/03c-maintainer-ui-neon-report.md`). Did not touch `apps/api/**`, `cli/**`, `sdk/**`, `mcp/**`, Phase 6 export files (`docs-markdown.ts`, markdown and llms routes), `plans/mcp-tool-surface/**`, or `scripts/agent-tools/fleet-reap.sh`.

## Not done

- Adding `archivePages`, `restorePages`, `deletePages`, and `pages(..., { includeArchived })` directly to `sdk/src/resources/docs.ts` and `sdk/src/session.ts` (forbidden path `sdk/**`; tracked in Notes for the orchestrator below).
- Adding a thin browser client entry on `src/lib/client/docs.ts` (outside Owns `src/features/docs/**` and `src/app/**/docs/**`; browser calls live cleanly in `src/features/docs/docs-bulk-client.ts`).

## Notes for the orchestrator

1. **Optional SDK follow-up when `sdk/**` is open:** Once `sdk/src/resources/docs.ts` adds `includeArchived?: boolean` on `pages(...)` and `sdk/src/session.ts` exposes `docs.archivePages`, `docs.restorePages`, and `docs.deletePages` (per Phase 3a report notes), `src/features/docs/docs-bulk-server.ts` can swap its `sendClientRequest` calls directly onto `projects.docs.pages(..., { includeArchived: true })` and `createProjectsSessionClient(...).docs.{archivePages,restorePages,deletePages}` without changing any route handler, browser client, or UI component contract.
2. **Module gate consistency on `/projects/[projectId]/docs/maintain`:** Kept the existing `requireAppAccess({ module: 'projects', permission: 'docs.maintain' })` in `src/app/(app)/projects/[projectId]/docs/maintain/page.tsx` unchanged to avoid breaking existing Maintain page expectations, while all new `/api/projects/[projectId]/docs/pages*` route handlers enforce `requireApiAccess({ module: 'documentation', permission: 'docs.maintain' })` matching `approve/route.ts`, `project-config/route.ts`, and `apps/api`'s `docs.routes.ts`.
3. **Commit boundary:** No commits, pushes, branch switches, stashes, resets, or checkouts were performed.

## Fix pass 1

- Review addressed: `plans/ecosystem-docs-engine/reports/03c-review.md`
- Scope: Fixed **F01**, **F02**, and **F04** (skipped **F03** and **F05** as instructed).

### Findings fixed

1. **F01 (medium) — Keyboard focus preserved across Show archived, Archive, Restore, and row checkboxes (`src/features/docs/components/docs-bulk-actions.tsx`):**
   - Replaced `disabled={busy || loadingPages}` on the `Show archived` checkbox, `Select all` checkbox (now `disabled={pages.length === 0}` only), `Archive` button (`disabled={selectedActiveCount === 0}`), `Restore` button (`disabled={selectedArchivedCount === 0}`), `Delete permanently` trigger (`disabled={selectedCount === 0}`), and row checkboxes (never HTML-disabled) with `aria-disabled={busy || loadingPages || undefined}` plus visual `aria-disabled:` styling in `checkboxClass` and busy/loading guards in `toggleSelectAll`, `toggleRow`, `handleToggleShowArchived`, `runBulkAction`, and action button `onClick` handlers.
   - Added a post-action focus effect moving focus to `resultRegionRef` (`tabIndex={-1}`, `role="status"`) after `archive` and `restore` finish (while keeping `ProjectsDialogContent`'s `finalFocus` for `delete`), and ensured `handleToggleShowArchived` restores focus to `showArchivedRef` if focus ever falls back to `document.body`.
   - Added component test (`keeps keyboard focus off document.body during and after toggling Show archived, Archive, and Restore`) asserting `aria-disabled` without `disabled` mid-flight, ignored clicks while busy/loading, and `document.activeElement !== document.body` after `Show archived`, `Archive`, and `Restore`.
2. **F02 (medium) — Aligned Maintain page `canMaintain` gate with the `documentation` module (`src/app/(app)/projects/[projectId]/docs/maintain/page.tsx`):**
   - Derived `canMaintain` as `canAccess(access, 'docs.maintain') && canAccessModule(access, 'documentation')` using `canAccessModule` from `@/lib/auth/access-context`.
   - Updated `src/app/(app)/projects/[projectId]/docs/maintain/page.test.tsx` to evaluate both `canAccess` and `canAccessModule` against the access context and added a test asserting `DocsBulkData` receives `canMaintain: false` when access has `docs.maintain` without the `documentation` module.
3. **F04 (low) — Filtered Archive and Restore payloads to only relevant page IDs (`src/features/docs/components/docs-bulk-actions.tsx`):**
   - Updated `runBulkAction` to send `selectedPages.filter((page) => !isDocsPageArchived(page)).map((page) => page.id)` for `archive`, `selectedPages.filter((page) => isDocsPageArchived(page)).map((page) => page.id)` for `restore`, and `selectedOrderedIds` for `delete`, returning early if `targetPageIds.length === 0`.
   - Updated the >100 batching test (`105` active + `10` archived = `115` selected -> Archive sends `[100, 5]` active IDs only), updated the mixed Archive/Restore row-marking test and Delete batching test (confirming Delete sends both active and archived IDs with `confirm: true`), and added dedicated tests verifying 100 archived + 1 active sends 1 Archive batch of 1 ID and 100 active + 2 archived sends 1 Restore batch of 2 IDs.

### Skipped findings

- **F03 (low)** and **F05 (low):** Left untouched per fix-pass instructions.

### Touched files (Fix pass 1)

- `src/features/docs/components/docs-bulk-actions.tsx`
- `src/features/docs/components/docs-bulk-actions.test.tsx`
- `src/app/(app)/projects/[projectId]/docs/maintain/page.tsx`
- `src/app/(app)/projects/[projectId]/docs/maintain/page.test.tsx`
- `plans/ecosystem-docs-engine/reports/03c-maintainer-ui-neon-report.md`

### Verification (Fix pass 1)

| Command | Result | Status |
|---|---|---|
| `pnpm vitest run src/features/docs` | Passed (exit 0): 39 test files passed, 313 tests passed (0 failed) | observed |
| `pnpm vitest run 'src/app/(app)/projects/[projectId]/docs/maintain/page.test.tsx' 'src/app/api/projects/[projectId]/docs/pages'` | Passed (exit 0): 5 test files passed, 15 tests passed (0 failed) | observed |
| `pnpm exec eslint src/features/docs/components/docs-bulk-actions.tsx src/features/docs/components/docs-bulk-actions.test.tsx 'src/app/(app)/projects/[projectId]/docs/maintain/page.tsx' 'src/app/(app)/projects/[projectId]/docs/maintain/page.test.tsx'` | Passed (exit 0): 0 errors, 0 warnings | observed |
| `NODE_OPTIONS="--max-old-space-size=4096" pnpm tsc --noEmit` | Passed (exit 0): 0 errors | observed |
