# Build adaptive resource lists in Console

Phase 5 · Issues CON-152, CON-135 · Plan `plans/adaptive-console/plan.md` · Decisions D06, D09, D12 · Builds on Phase 4.

## Objective

A `ResourceList` compound that mounts exactly one body, chosen by size class and the `?layout=` parameter: the desktop table (or cards or condensed list) with 20/50/100 pagination on `medium`/`expanded`, and phone rows with scroll loading on `compact`. Phone rows reuse `@876/ui/phone-list` (Invoice's), so Console phone lists read like Invoice's. Going back from a record restores the list and scroll position. Filter and Display become two pills under the title on compact, each opening an `inspector` overlay. Users, Organizations and Applications move to it. This delivers CON-135.

## How to work

- Branch `feat/adaptive-console-5-resource-lists` from `feat/adaptive-console-4-phone-shell` (the previous phase's branch; phases are stacked). PR into `feat/adaptive-console-4-phone-shell`, title `feat(console): adaptive resource lists`.
- pnpm only, conventional commits, delete what you replace. Do the whole phase yourself; do not delegate.
- Read first: D12, inventory §4.8, §4.9, §4.14; `packages/ui/src/phone-list/*` and its tests; Invoice's use of it in `apps/invoice/src/app/(app)/_components/use-phone-list-page.ts` and one `*-phone-row.ts` file (`rg -l "PhoneRowDefinition" apps/invoice/src`).

## Current code

| File | Today |
| --- | --- |
| `design-system/data/data-table.tsx` | renders table (`max-md:hidden`) and phone rows (`md:hidden`) together; columns' `meta.mobile` picks phone roles |
| `design-system/data/data-table-pagination.tsx` | cursor pager, 20/50/100; on phones a count and two round buttons |
| `lib/views/use-console-view-list.ts` | client loader for one page; `{ state, retry, q, limit }` |
| Users: `users/_components/users-list-data.tsx`, `users-list.tsx`, `users-table.tsx`, `columns.tsx`, `users-cards.tsx`, `users-condensed-list.tsx`, `users-list-shell.tsx`, `users-list-loading.tsx` | client-loaded list in three layouts + pager |
| Organizations: `orgs/_components/orgs-list-data.tsx`, `orgs-list.tsx`, `org-table.tsx`, `columns.tsx`, `orgs-cards.tsx`, `orgs-condensed-list.tsx` | same pattern |
| Applications: `apps/_components/apps-list-data.tsx`, `apps-table.tsx`, `apps-cards.tsx`, `apps-condensed-list.tsx`, `apps-list-frame.tsx`, `apps-search-bar.tsx` | same pattern plus a search bar |
| `design-system/views/resource-view-parts.tsx` | `ResourceViewHeading`, `ResourceViewSubbar` (pinned views and filter chips) |
| `design-system/views/filter-panel.tsx` | `Overlay intent="inspector"` after Phase 2 |
| `design-system/data/data-table-settings.tsx` | column and density settings |
| `packages/ui/src/phone-list/use-phone-list-pages.ts` | scroll loading; no abort, no initial page (inventory §4.14) |

## Target

### Files

```
design-system/adaptive/resource-list/
  resource-list.tsx        Root, Header, Controls, Body, Footer
  phone-list-body.tsx      'use client'; compact body over @876/ui/phone-list
  display-sheet.tsx        'use client'; Overlay intent="inspector" id="<resource>.display": layout, density, columns, sort
  list-pills.tsx           Filter (with count) and Display pills for compact
  use-list-restore.ts      bounded back-restore cache
  types.ts
app/(app)/users/_components/user-phone-row.ts
app/(app)/orgs/_components/org-phone-row.ts
app/(app)/apps/_components/app-phone-row.ts
app/dev/adaptive/_sections/lists-section.tsx
tests/ui/console/adaptive/lists.spec.ts
```

### Composition

```tsx
<ResourceList.Root resource="console.users">              {/* container-type: inline-size; owns query state */}
  <ResourceList.Header title={<ResourceViewHeading label="Users" … />} actions={actions} />   {/* PageHeader inside */}
  <ResourceList.Controls>
    <ResourceViewSubbar />                                   {/* desktop: as today; compact: Filter and Display pills */}
  </ResourceList.Controls>
  <ResourceList.Body
    desktop={<UsersDesktopBody />}                           {/* client island: table / cards / condensed by ?layout */}
    phoneRow={userPhoneRow}                                  {/* PhoneRowDefinition<UserSummary>, defined in a 'use client' module */}
    load={usersPhoneLoader}                                  {/* client module reference */}
  />
  <ResourceList.Footer />                                    {/* desktop pager; compact: load-more sentinel and "All N loaded" */}
</ResourceList.Root>
```

`Body` reads `useSizeClass()`; on `compact` it renders only `PhoneListBody`, otherwise only `desktop`. Never both.

### Phone rows

- Use `PhoneRecordList`, `PhoneRecordRow` and `PhoneRecordListSkeleton` from `@876/ui/phone-list` with Console tokens via `bridge.css` (add bridge names if a token is missing; do not fork the components).
- Row definitions follow today's phone rows and the screenshot `console-users-phone-today.png`, with its defects fixed: no country flag or globe before the name, one leading avatar (initials when no image, 40px), name on line one, `organization · email` on line two truncating as one string, status pill only when it is not the normal state (DESIGN rule 8: on an "Active users" view nothing says Active), chevron.

| Resource | primary | secondary | leading | trailing |
| --- | --- | --- | --- | --- |
| Users | display name or email | first organization, email | avatar | status when not active |
| Organizations | name | slug, member count | org avatar | plan or status when not normal |
| Applications | name | kind, slug | app icon | status when not live |

- Swipe actions: none in this phase.

### Loading on compact

Extend `usePhoneListPages` in `packages/ui` additively:

```ts
load: (cursor: string | undefined, ctx?: { signal: AbortSignal }) => Promise<PhoneListPageResult<T>>
initial?: { rows: Row[]; hasMore: boolean }     // skip the first fetch when given
```

Abort the in-flight request on `resetKey` change and unmount; ignore aborted results; Invoice's tests must pass unchanged. Console's loader wraps the same `api.list` that `useConsoleViewList` calls with the view's collection query and `after` cursor (`limit` 30 on compact).

### Back restore

`use-list-restore.ts`: an in-memory `Map` (max 5 entries, newest wins) keyed by `pathname + search`, storing `{ rows, hasMore, scrollY }` when a row link is followed; on returning to the same key within 10 minutes, `PhoneListBody` starts from `initial` and restores `window.scrollY` after the first paint. Clear it on sign-out (`use-account-sign-out.ts`) and when the signed-in user id changes.

### Rows and performance

- Rows get `content-visibility: auto; contain-intrinsic-size: auto var(--console-row-h)`.
- The load-more sentinel uses `IntersectionObserver` with `rootMargin: '600px 0px'`; a "Load more" button appears when loading more fails.
- Skeleton rows match the row geometry (`PhoneRecordListSkeleton`); `loading.tsx` for the three routes renders the compact skeleton on compact (use the server hint).

### Filter and Display on compact

Under the large title: `[⚟ Filter · n]  [Display]` pills (`list-pills.tsx`, 36px tall, 16px gutter, matching the screenshot's pills). Filter opens the existing filter builder (`views.filter` overlay). Display opens `display-sheet.tsx`: layout (only on medium/expanded; hidden on compact since phones always use rows), sort, density, and the page's `secondary` actions from Phase 3. Desktop keeps `ResourceViewSubbar` and `ListViewSwitcher` as today.

### DataTable

Remove the phone branch from `design-system/data/data-table.tsx` (the `md:hidden` rows and `mobileRoleOf`). Pages not yet migrated keep working on phones because `ResourceList` is not used there yet: for those, render the desktop table at all sizes until Phases 7–8 migrate them, but only if that does not make any of them unusable at 390 px; if it does, keep the phone branch behind a `legacyPhoneRows` prop that Phase 8 deletes. State which in the report.

### Empty, error and access states

`design-system/data/empty.tsx` is the only empty state today, and errors render whatever each page chose. Add `design-system/adaptive/states/`:

| Component | Use | compact | medium / expanded |
| --- | --- | --- | --- |
| `EmptyState` (replaces `data/empty.tsx`; move its callers) | no records, or no results for the filters | centred in the remaining viewport above the dock: icon 40px, title, one line, one action as a full-width button | inside the list frame, left-aligned title and line, action as a normal button |
| `NoResultsState` | filters or search matched nothing | "No matches" with "Clear filters" | same, inline |
| `ErrorState` | a load failed (`useConsoleViewList` error, phone page failure) | title, the safe message, "Try again" calling `retry`; for a later page, an inline row with retry instead | same, inside the frame |
| `AccessState` | the viewer lacks the permission for this section | "You don't have access to <section>" with who to ask; no actions that would fail | same |
| `OfflineState` | the first load failed because `navigator.onLine` is false | "You're offline" with "Try again" | same |

`ResourceList.Body` chooses the state from the loader result; pages pass only copy overrides. Each state has `role="status"` (errors `role="alert"`), and focus is not moved to it. Add all five to the gallery `lists` section.

### Gallery section `lists`

Fixture users (60 rows) through `ResourceList` at every size, with simulated latency, failure on page 3, and back-restore via a fixture record link.

### Playwright `lists.spec.ts`

- Phone: server HTML has no `<table>`; exactly one of table or `[data-slot=phone-record-list]` exists after load (T15).
- Phone: scrolling to the end loads page two; no duplicate ids; failure shows retry; retry recovers.
- Phone: open fixture record, go back, scroll position and rows restored.
- Desktop: pager 20/50/100 unchanged; `?layout=cards` renders cards only.
- No horizontal overflow at 320 px; `checkAdaptivePage` (axe, light and dark) on the gallery section.
- Each state renders on phone and desktop; Try again recovers.
- Signed-in (skipped without D14 session): `/users`, `/orgs`, `/apps` load page one, scroll loads page two, back restores.

## Constraints

- Saved views, filter chips, sort, `RecordCollectionScope` behaviour unchanged on desktop.
- `packages/ui` changes additive only; run Invoice's phone-list tests.
- Tokens only (D09).

## Out of scope

Record pages (Phase 6), other lists (Phases 7–8), a server-rendered first page (follow-up).

## Verification

| Check | Command |
| --- | --- |
| Console unit tests | `pnpm --filter @876/console-app exec vitest run src/design-system/adaptive src/design-system/data src/design-system/views "src/app/(app)/users" "src/app/(app)/orgs" "src/app/(app)/apps/_components" --maxWorkers=1` |
| Shared phone list tests | `pnpm --filter @876/ui exec vitest run src/phone-list --maxWorkers=1` |
| Invoice phone list users | `pnpm --filter @876/invoice-app exec vitest run $(rg -l "usePhoneListPages|PhoneRecordList" apps/invoice/src --glob "*.test.*" | sed 's#apps/invoice/##') --maxWorkers=1` |
| Type check | Console and `packages/ui` (`node --max-old-space-size=3800 ../../node_modules/typescript/bin/tsc --noEmit` in each) |
| Playwright | `pnpm exec playwright test tests/ui/console/adaptive --project=console-phone-android --project=console-phone-ios --project=console-chromium --trace off` |

## Deliverables

PR into `feat/adaptive-console`; `plans/adaptive-console/reports/05-resource-lists.md` with gallery screenshots of the three resources at 390×844 and 1440×900, and the `DataTable` decision stated.
