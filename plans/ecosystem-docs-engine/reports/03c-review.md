# Phase 3c review: maintainer UI for bulk archive, restore and delete

Verdict: **accept**, with five small follow-ups (F01 to F05). None blocks committing.

Checked:
- `pnpm vitest run src/features/docs` passes (39 files, 310 tests). I ran it myself.
- Authorization is enforced server-side. All four routes call `requireApiAccess({ module: 'documentation', permission: 'docs.maintain' })` before anything else (`docs-bulk-server.ts:~255`, `pages/route.ts:15`). The API also enforces it independently (`docs.routes.ts:20-26`, `docsTeamAuthorization` and `ensureMaintainerReadScope`). Hiding the controls in the UI is only a second layer.
- Token tiers match Phase 3a. Mutations send the signed-in person's `Bearer session.accessToken` with `retry: false` and never the service credential. `GET ?includeArchived=true` uses the service credential plus `x-actor-membership-id`, and returns 503 `projects/identity-unavailable` when the membership cannot be resolved, so it fails closed.
- `confirm: true` for delete is enforced at four layers: the UI sends it only from the dialog's confirm button, the client refuses without it, the route schema is `z.literal(true)`, and the server adapter refuses without it. The dialog names the count and says "This action cannot be undone", and its initial focus is on Cancel.
- Batching: `chunkPageIds` deduplicates and caps at 100, `executeBulkDocsAction` sends the batches sequentially, and `batchSize` can only lower the cap. On a later failure the earlier results are kept and only the unsent ids stay selected. The route and adapter schemas also reject more than 100 ids.
- `package.json` and `pnpm-lock.yaml` are unchanged, so there are no new dependencies. Nothing under `apps/api`, `sdk`, `mcp`, `cli`, or the Phase 6 export files was touched. `plans/mcp-tool-surface/**` and `scripts/agent-tools/fleet-reap.sh` are listed as untracked or modified in git status but are not part of this phase's files. The orchestrator must keep them out of the Phase 3c commit.
- Tests are honest. Route tests mock auth and the upstream transport, which is the right seam. The component tests drive real DOM events against a stubbed `fetch` and assert the request bodies (`confirm: true` on every delete batch, at most 100 ids per call, `includeArchived=true`). Reader hiding, the confirm flow, partial failure and result rendering are all covered. Focus return is asserted for Cancel, Escape and after confirm.

## F01 (medium): keyboard focus is lost after Archive, Restore and Show archived
- File: `src/features/docs/components/docs-bulk-actions.tsx:327,343,372-381,570`.
- Problem: the Show archived checkbox, the Archive and Restore buttons, and all row checkboxes become `disabled` while `busy || loadingPages`. A browser drops focus from an element that becomes disabled, so a keyboard user who toggles Show archived or presses Archive or Restore lands on `<body>` and has to tab in from the top. Only the delete dialog restores focus (`finalFocus`). The brief asks for focus handling to be accessible, and the report only claims it for the dialog.
- Fix: use `aria-disabled` (and ignore clicks while busy) instead of `disabled` for the controls that can hold focus when an action starts: the Show archived checkbox, Archive and Restore. For the row checkboxes it is enough to leave them enabled and ignore `toggleRow` while busy. Alternatively, move focus to `resultRegionRef` (it already has `tabIndex={-1}`) after `runBulkAction` finishes, and to `showArchivedRef` after the toggle load finishes. Add a test that `document.activeElement` is not `body` after Archive and after toggling Show archived.

## F02 (medium): the Maintain page gate and the API gate use different modules
- File: `src/app/(app)/projects/[projectId]/docs/maintain/page.tsx:54-57` against `pages/route.ts:15-18` and `docs-bulk-server.ts` (`requireApiAccess({ module: 'documentation', ... })`).
- Problem: the page keeps `requireAppAccess({ module: 'projects', permission: 'docs.maintain' })`, but every new route needs module `documentation`. `canMaintain = canAccess(access, 'docs.maintain')` is always true after that gate, so the panel renders for anyone who passes it. A user with `docs.maintain` but without the documentation module sees the panel and gets 403 on every action. The report notes the mismatch but leaves it unresolved.
- Fix: derive `canMaintain` from both conditions: `canAccess(access, 'docs.maintain') && canAccessModule(access, 'documentation')` (`canAccessModule` is exported from `@/lib/auth/access-context`). Add a page test with an access context that has `docs.maintain` and lacks the documentation module, and assert that `DocsBulkData` receives `canMaintain={false}`.

## F03 (low): the UI fabricates `archivedAt` after Archive
- File: `src/features/docs/components/docs-bulk-actions.tsx:258,267`.
- Problem: when Show archived is on, the row is marked with `new Date().toISOString()` from the browser clock, which can differ from the server's `archivedAt`. The row then shows a made-up date until the next reload.
- Fix: after a successful archive or restore with Show archived on, refetch with `fetchMaintainerDocsPages(projectId, { includeArchived: true })` and replace `pages`, or show "Archived" without a date for locally updated rows (`archivedAt: null` plus a local `archivedIds` set). Keep the existing marking test.

## F04 (low): Archive and Restore send ids they will not change
- File: `src/features/docs/components/docs-bulk-actions.tsx:247-253`.
- Problem: `pageIds: selectedOrderedIds` contains every selected row. Archive sends already archived rows and Restore sends active rows, so these show up as "Already archived/active" noise and use batch capacity. A selection of 101 pages, where 100 are archived, needs two calls for a no-op.
- Fix: send only the relevant ids: for archive `selectedPages.filter(p => !isDocsPageArchived(p))`, for restore the archived ones, and for delete all selected. Pass them to `executeBulkDocsAction`. Update the batching test so it asserts the filtered counts.

## F05 (low): the Show archived choice is not reflected in the URL
- File: `src/features/docs/components/docs-bulk-actions.tsx:190-227` and `page.tsx:62`.
- Problem: the page seeds from `?includeArchived=true`, but toggling the checkbox does not update the query. A reload or a shared link loses the state, and reloading with the param set after toggling it off shows archived rows again.
- Fix: after a successful load, call `window.history.replaceState` to set or remove `includeArchived`, as the layer toggle does with `view`. Add a test that the URL changes.
