# Build action descriptors and the Console page header

Phase 3 · Issue CON-150 · Plan `plans/adaptive-console/plan.md` · Decisions D05, D06, D08, D09 · Builds on Phase 2 (stacked branch).

## Objective

Replace the props-bag `ResourceToolbar` on the three reference list pages (Users, Organizations, Applications) with a compound `PageHeader` that receives serializable `PageAction` descriptors. On desktop the header shows the title, controls, primary and secondary buttons and a `⋯` menu (today's look). On compact it shows the large title and controls in the page, and hands primary and overflow actions to the phone top bar's actions capsule through a small client registry, which Phase 4 renders inside `PhoneTopBar`. Until Phase 4, the registry renders into today's `.ds-capsule` position so nothing regresses.

## How to work

- Branch `feat/adaptive-console-3-actions` from `feat/adaptive-console-2-overlays` (the previous phase's branch; phases are stacked). PR into `feat/adaptive-console-2-overlays`, title `feat(console): page actions and page header`.
- pnpm only, conventional commits. Do the whole phase yourself; do not delegate.
- Read first: D05, D06, D08, inventory §4.6–§4.8, Phase 2's `Overlay intent="menu"`.

## Current code

| File | Today |
| --- | --- |
| `design-system/data/resource-toolbar.tsx` | props-bag toolbar; desktop buttons hidden below `md`; `FloatingActions` portalled for phones (inventory §4.7) |
| `design-system/layout/floating-actions.tsx` | capsule with icon primary and `⋯` menu (now an `Overlay intent="menu"` after Phase 2) |
| `app/(app)/users/_components/users-toolbar.tsx` | `ResourceToolbar titleView={ResourceViewHeading} desktopActions={ListViewSwitcher} primaryLabel="Add" primaryHref="/users/new"` + `ResourceViewSubbar` |
| `app/(app)/orgs/_components/orgs-toolbar.tsx` | same shape + `dropdownActions` Import and Export (both disabled) |
| `app/(app)/apps/_components/apps-toolbar.tsx` | `refresh={triggerRefresh}`, Add → `/apps/new`, dropdown "Sync from code" → `sync.start` (opens a dialog), disabled without permission |
| `design-system/views/resource-view-parts.tsx` | `ResourceViewHeading` (title switcher), `ResourceViewSubbar` (pinned views, filter chips) |
| `design-system/data/list-view-switcher.tsx` | table / list / cards switch, URL `?layout=` |

## Target

### Files

```
design-system/adaptive/actions/
  types.ts               PageAction, ActionIconKey, JsonValue
  action-icon.tsx        ACTION_ICONS map: add, import, export, refresh, edit, delete, archive, restore, sync, share, settings, more, filter, display
  action-commands.tsx    'use client'; ActionCommandsProvider, useActionCommands(handlers), useRunAction()
  place-actions.ts       placeActions(actions, size) → { primary, secondary, overflow } (pure)
  phone-actions.tsx      'use client'; PhoneActionsRegistry (context) + usePublishPhoneActions(actions, status?)
design-system/adaptive/page-header/
  page-header.tsx        PageHeader.Root / Title / Controls / Actions
app/dev/adaptive/_sections/actions-section.tsx
tests/ui/console/adaptive/actions.spec.ts
```

### Types

```ts
export type ActionIconKey = keyof typeof ACTION_ICONS
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

type PageActionBase = {
  id: string                          // 'users.add', 'apps.sync'
  label: string
  icon?: ActionIconKey
  placement: 'primary' | 'secondary' | 'overflow'
  tone?: 'default' | 'destructive'
  disabled?: boolean
  disabledReason?: string             // tooltip on desktop, second line in the phone menu
  group?: string                      // overflow items render in groups with a divider between them, in first-seen order
}
export type PageAction = PageActionBase & (
  | { kind: 'link'; href: string }
  | { kind: 'command'; command: string; args?: JsonValue }
  | { kind: 'overlay'; overlay: string }     // opens the Overlay with this id (Phase 2 ids)
)
```

### Placement

| Placement | expanded / medium | compact |
| --- | --- | --- |
| `primary` (at most one) | charcoal button with label (icon + label) | icon button in the top-bar actions capsule, rightmost |
| `secondary` | outline buttons before the primary (for example the layout switcher as a control, see below) | rows in the Display sheet (Phase 5); until then, in the `⋯` menu |
| `overflow` | `⋯` menu (`Overlay intent="menu"`) | `⋯` in the actions capsule, same menu anchored to the capsule |

`placeActions` throws in development when more than one action is `primary`, and when an `overflow` action has no `icon` (every menu row carries an icon, as in `reference/screenshots/claude-overflow-menu-grouped.png`; today the phone user menu shows Ban without one, `console-user-record-menu-today.png`).

### The `⋯` menu look

Target `reference/screenshots/claude-overflow-menu-grouped.png`: a rounded panel (`--console-menu-radius`, about 28px on compact) anchored under the actions capsule and right-aligned with it, rows 48px tall on compact with a 20px icon at the left and the label in body size, groups separated by a full-width hairline, destructive rows last in their own group in the danger colour. On compact the panel uses the glass surface on the full tier and a solid raised surface on lite (D10). It never covers the back button or the title capsule's left edge more than its own width needs. All values are tokens (D09). Grouping comes from `group`; `separatorBefore` is removed.

### Commands

```tsx
'use client'
// in the page's client island
useActionCommands({
  'apps.sync': () => sync.start(),
  'views.refresh': () => triggerRefresh(),
})
```

- `refresh` is built in: `router.refresh()` unless the page registers `refresh`.
- A command action whose handler is not registered renders disabled with `disabledReason: 'Not available'` and logs a development warning.
- `kind: 'overlay'` actions call the overlay registry from Phase 2 (`openOverlay(id)`); add that tiny registry to `adaptive/overlay` if Phase 2 did not.

### Page header

```tsx
<PageHeader.Root>
  <PageHeader.Title>{/* ResourceViewHeading or <h1> */}</PageHeader.Title>
  <PageHeader.Actions actions={actions} />            {/* desktop buttons; publishes to the phone capsule on compact */}
  <PageHeader.Controls>{/* search, ResourceViewSubbar, filters */}</PageHeader.Controls>
</PageHeader.Root>
```

- `Root` is a server-compatible wrapper (no `'use client'`): grid `[title][actions]` on expanded, title alone on compact, controls on their own row. Spacing comes from new tokens `--console-header-gap`, `--console-header-controls-gap` (D09); remove the `[&>[data-slot=resource-toolbar]]:mb-0` overrides callers use today.
- `Actions` is a client island. On compact it renders nothing in the page and calls `usePublishPhoneActions(actions)`. The phone shell reads the registry and draws the capsule. Because the server already knows the size class (Phase 1), the capsule is in the first HTML when the shell renders it from the registry's server snapshot: pass the same `actions` to the shell via the registry provider seeded on the server where possible; otherwise accept one client render and record it.
- The `ListViewSwitcher` becomes a control: on expanded it stays beside the actions (inside `PageHeader.Actions` as `extra`), on compact it is hidden (the Display sheet in Phase 5 carries layout choice).

### Phone actions registry and the interim capsule

`PhoneActionsRegistry` (context in the shell, provider in `Shell`) holds `{ actions: PageAction[]; status?: ReactNode }` for the current page. Phase 4's `PhoneTopBar` reads it. In this phase, add a temporary `PhoneActionsCapsule` that renders exactly what `FloatingActions` renders today (same `.ds-capsule` recipe, same marker for the reserved row) from the registry, mounted once in `MobileDock`. `ResourceToolbar` keeps using `FloatingActions` for the 56 pages not migrated yet, so both paths coexist until Phase 8.

### Migrations

| Page | `actions` (built in the server layout or page, after permission checks) |
| --- | --- |
| Users (`users/layout.tsx` → `UsersSection` → header) | `users.add` primary link `/users/new` (only with create permission; today it always shows — keep today's behaviour if no permission check exists and note it) |
| Organizations | `orgs.add` primary link `/orgs/new`; `orgs.import`, `orgs.export` overflow, disabled with `disabledReason: 'Coming soon'` (today they are disabled without a reason) |
| Applications | `apps.add` primary link `/apps/new`; `refresh` overflow command; `apps.sync` overflow command, disabled unless `canSync` |

Move the action arrays to server code: `users/_lib/users-actions.ts` etc. returning `PageAction[]`. The toolbar components become thin client islands (`'use client'` only where hooks are needed). Delete `users-toolbar.tsx`, `orgs-toolbar.tsx` and `apps-toolbar.tsx` if nothing else uses them.

### Gallery section `actions`

A fixture page header with one primary, two secondary and four overflow actions (one destructive, one disabled with reason), at all sizes, and the interim capsule on compact.
- Every gallery section this phase adds passes `checkAdaptivePage` (Phase 1 helper: axe, no overflow, light and dark) and `expectReducedMotionRespected`; update only the visual baselines this phase is meant to move and list them in the report.

## Constraints

- `PageAction` must stay JSON-serializable (test: `JSON.parse(JSON.stringify(actions))` deep-equals).
- Hiding an action is not authorization; endpoints keep their checks. Do not remove any server permission check.
- Do not touch the 56 other `ResourceToolbar` call sites.

## Out of scope

`PhoneTopBar` and its layout (Phase 4), Display sheet (Phase 5), record actions (Phase 6).

## Verification

| Check | Command |
| --- | --- |
| Unit tests | `pnpm --filter @876/console-app exec vitest run src/design-system/adaptive src/design-system/data src/components/shell "src/app/(app)/users" "src/app/(app)/orgs" "src/app/(app)/apps/_components" --maxWorkers=1` |
| Type check | `cd apps/console && node --max-old-space-size=3800 ../../node_modules/typescript/bin/tsc --noEmit` |
| Lint | changed files |
| Playwright | `pnpm exec playwright test tests/ui/console/adaptive --project=console-phone-ios --project=console-chromium --trace off` |

Unit tests: `placeActions` table above; one primary only; command without handler is disabled; desktop renders buttons and `⋯`; compact renders nothing in the page and publishes to the registry; Users, Organizations and Applications headers render the same actions as before on desktop (snapshot of labels and hrefs).

## Deliverables

PR into `feat/adaptive-console`; `plans/adaptive-console/reports/03-actions-and-page-header.md` with screenshots of Users, Organizations and Applications headers from the gallery at 390×844 and 1440×900.
