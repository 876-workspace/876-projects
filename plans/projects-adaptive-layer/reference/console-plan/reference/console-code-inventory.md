# Console code inventory for the adaptive layer

Read from `876-workspace/876` at `main` commit `6f7e147a0` on 2026-12-15. Every excerpt below is copied from the file named above it; `…` marks lines left out. This file is written for a reviewer who cannot open the repository. Where it corrects the owner's draft (`owner-adaptive-ui-draft.md`, written without repository access), it says so.

## 1. Stack

| Item | Version or fact | Where |
| --- | --- | --- |
| Next.js | 16.3.1, App Router, `next dev --turbopack`, production build `next build --webpack` | `apps/console/package.json` |
| React | 19.2.8 with `babel-plugin-react-compiler` 1.0.0 | same |
| Tailwind CSS | 4.3.3 (`@tailwindcss/postcss`), `tw-animate-css` | same |
| Primitives | **Base UI** `@base-ui/react` 1.7.0 (Dialog, Drawer, Menu, Popover, AlertDialog). Not Radix, not vaul. Base UI's Drawer already supports `snapPoints`. | `design-system/overlays/*` |
| Animation | `motion` 13.1.0 is a dependency | same |
| State | `zustand` 5, `@tanstack/react-table` 9, `@tanstack/react-form` 1 | same |
| Tests | Vitest 4 + Testing Library + jsdom per app; Playwright 1.62 at the repo root (`playwright.config.ts`, `tests/ui/console/*.spec.ts`, desktop Chromium, Firefox and WebKit only, unauthenticated pages only) | root |
| Lint | ESLint 9 flat config, `eslint-config-next` | `apps/console/eslint.config.mjs` |
| PWA | `app/manifest.ts`, Serwist worker precompiled to `public/sw.js` by `scripts/build-serwist.mjs`; navigations are `NetworkOnly`; `offline.html` precached | `scripts/serwist-shell-worker.ts` |
| Hosting | hostbox now (`pnpm ship`), Vercel later. Cloudflare only for dev tunnels | repo `AGENTS.md` |

No Storybook. A token and primitive gallery exists at `/design` (behind login), and a development-only, no-login gallery pattern exists at `/dev/dashboard-preview`.

## 2. Folder map

```
apps/console/src/
  app/
    layout.tsx                 root: fonts, metadata, viewport, ThemeScript, ServiceWorkerRegistration, Toaster
    manifest.ts                PWA manifest
    (app)/layout.tsx           authenticated shell: session, features, widgets → <Shell>
    (app)/@sidebar/**          desktop sidebar per route (parallel route)
    (app)/@mobilenav/**        phone dock per route (parallel route)
    (app)/users/**             Users list + record (reference page)
    (app)/orgs/**              Organizations
    (app)/apps/**              Applications and app records
    (app)/design/page.tsx      token and primitive gallery (670 lines)
    dev/dashboard-preview/     dev-only gallery outside auth
  components/shell/            shell, sidebar, mobile-dock, account-sheet, console-search, nav config
  design-system/
    data/                      data-table, resource-toolbar, list-pane, view-heading, pagination, …
    forms/                     input, select, switch, inline-search-input, …
    layout/                    app-shell, page, floating-actions, phone-title-bar, list-detail-shell
    navigation/                destinations, grouped-list
    overlays/                  dialog, alert-dialog, sheet (+ BottomSheet), dropdown-menu, popover, command, tooltip
    primitives/                button, avatar, badge, tone, filter-chip, …
    theme/                     tokens.css, tokens.json, theme.css, components.css, phone.css, phone-screens.css, bridge.css
    views/                     876 Views: filter-panel, save-view-dialog, record-navigator, …
  lib/views/                   use-console-view-list, load-resource-views
```

Console's design system is Console-only today (`apps/console/DESIGN.md`: "Everything here stays in apps/console. The later plan for the other apps promotes these tokens into a shared package."). 876 Projects (a separate open-source repository) carries a near-identical copy of this design system, including `phone.css` and the `--console-*` tokens.

## 3. Design rules already in force (`apps/console/DESIGN.md`)

1. Surfaces go frame, card, raised. White means raised.
2. Components read tokens. No raw Tailwind palette colours, no hex in components, no `dark:` colour overrides. `no-raw-colours.test.ts` enforces this.
3. Seven tones: blue, violet, pink, green, amber, teal, slate.
4. Primary button is charcoal (near-white in dark mode).
5. Blue is the one accent.
6. … 13. Comfortable density: 56px table rows, 14px desktop body, 15px phone body. Pages stop widening at 1360px.

Values live in `theme/tokens.css` (and `tokens.json`, kept equal by `theme-tokens.test.ts`); Tailwind names in `theme/theme.css` (`bg-panel`, `text-fg-muted`, `rounded-card` …); recipes in `components.css` and `phone.css` as `.ds-*` classes.

## 4. The application shell today

### 4.1 Authenticated layout — `app/(app)/layout.tsx`

```tsx
export default async function ConsoleRootLayout({ children, sidebar, mobilenav }: {
  children: ReactNode; sidebar: ReactNode; mobilenav: ReactNode
}) {
  const sessionUser = await requireSession('/')
  const [user, { enabledWidgetIds, uiFeatures }, personalRegional] = await Promise.all([
    requireConsoleAccount(sessionUser.id, sessionUser),
    getConsoleFeatures({ userId: sessionUser.id, widgets: widgetCatalog }),
    loadPersonalRegional(),
  ])
  …
  return (
    <PersonalRegionalProvider value={personalRegional}>
      <BrowserApiBoundary /><SessionKeepalive /><AnalyticsIdentity user={…} />
      <UserStoreProvider initialUser={…}>
        <FontSizePreferenceProvider>
          <Shell sidebar={sidebar} mobileNav={mobilenav} userId={user.id}
                 user={{ name: displayName, email: user.email, avatar: user.avatar }}
                 uiFeatures={uiFeatures}
                 widgetRail={enabledWidgetIds.length > 0 ? <WidgetBar … /> : null}>
            {children}
          </Shell>
        </FontSizePreferenceProvider>
      </UserStoreProvider>
    </PersonalRegionalProvider>
  )
}
```

### 4.2 Shell — `components/shell/shell.tsx` (server component)

```tsx
export async function Shell({ children, sidebar, mobileNav, widgetRail, user, uiFeatures }) {
  const cookieStore = await cookies()
  const defaultSidebarOpen = cookieStore.get(CONSOLE_SIDEBAR_COOKIE)?.value !== 'false'
  return (
    <ShellChromeProvider value={{ user, showAppSwitcher: uiFeatures.appSwitcher }}>
      <AppShell defaultOpen={defaultSidebarOpen}>
        <a href="#console-page-content" className="sr-only focus:not-sr-only …">Skip to main content</a>
        <NavProgress />
        <AppShellSidebarArea>{sidebar}</AppShellSidebarArea>
        <AppShellContent>
          <AnnouncementRegion />
          <AppShellBody>
            <AppShellMain>
              {mobileNav}   {/* phone: fixed dock, back button, title bar, in-flow section row */}
              <span id="console-page-content" tabIndex={-1} className="sr-only">Main content</span>
              {children}
            </AppShellMain>
            {widgetRail}
          </AppShellBody>
        </AppShellContent>
      </AppShell>
    </ShellChromeProvider>
  )
}
```

### 4.3 Frame — `design-system/layout/app-shell.tsx` (client)

The shell is a fixed-height frame; **the page scrolls inside `<main>`, not the document**:

```tsx
function AppShell({ defaultOpen = true, className, ...props }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <SidebarProvider data-console-ds="" open={open} onOpenChange={(next) => { setOpen(next); document.cookie = `${CONSOLE_SIDEBAR_COOKIE}=${next}; …` }}
      className={cn('bg-frame text-fg h-svh min-h-0 overflow-hidden', className)} {...props} />
  )
}
function AppShellContent(props)  // 'flex h-svh min-h-0 min-w-0 flex-1 flex-col overflow-hidden'
function AppShellBody(props)     // 'flex min-h-0 min-w-0 flex-1 flex-row overflow-hidden'
function AppShellMain(props) {   // the scrolling page column
  return <main data-console-main="" className={cn('min-h-0 min-w-0 flex-1 overflow-y-auto',
    'pt-[var(--console-page-pad-top)] pr-[var(--console-page-pad-right)] pb-[var(--console-page-pad-bottom)] pl-[var(--console-page-pad-left)]')} {...props} />
}
```

Consequence: in a phone browser the address bar never collapses (only document scroll does that), and pull-to-refresh behaviour differs. `PhoneTitleBar` observes headings with `root: main`, so it depends on this inner scroller.

### 4.4 Phone shell — `components/shell/mobile-dock.tsx` (client, 394 lines)

Rendered from the `@mobilenav` parallel route. It already implements an iPhone-style shell (plan `app-and-identity-themes`, decision D05):

- Dock tabs from `ROOT_DOCK_ORDER = ['home', 'users', 'organizations', 'requests']` plus **More**; labels from `dockLabel()` (max 9 characters); red count badges.
- A separate round **Search** button (`ConsoleSearch appearance="dock"`) that searches destinations only.
- **More** is a `BottomSheet` with grouped destination rows and an account row that opens `AccountSheet` (full height: profile, appearance, notifications, sessions, sign out).
- `phoneBackTarget()` decides a round **back** button (`.ds-back`, fixed top-left) for pushed sections; `sectionRowEntries()` renders a scrolling chip row of section pages.
- `PhoneTitleBar` fades in a translucent bar with the page name when the page's `<h1>` scrolls out.

```tsx
export function MobileDock({ navigation, contexts = navContexts, badges = {}, accountDestinations }) {
  const pathname = usePathname()
  …
  return (
    <>
      {rowEntries ? <nav className="ds-chip-row mb-4 md:hidden">…</nav> : null}
      {back ? <Link href={back.href} aria-label={`Back to ${back.label}`} data-slot="context-back" className="ds-back md:hidden"><ChevronLeft /></Link> : null}
      <PhoneTitleBar />
      <div data-slot="mobile-dock" className="ds-dock-bar md:hidden">
        <nav aria-label="Console navigation" className="ds-dock">{/* tabs + More BottomSheet */}</nav>
        <ConsoleSearch appearance="dock" contexts={all} />
      </div>
    </>
  )
}
```

The **owner's draft assumed Console had no phone tab bar or menu sheet. That is wrong**: Console already has dock, More sheet, account sheet, destination search, back button and collapsing large titles. The work here is to put them under one component with fixed slots, fix their spacing and alignment, and make the top row match the Claude app (see §7).

### 4.5 Phone top-row pieces and their positioning

Three independent `position: fixed` elements share the top row, each with its own offsets:

```css
/* theme/tokens.css */
--console-phone-bar-top: calc(env(safe-area-inset-top, 0px) + 4px);
--console-phone-bar-height: 48px;
--console-phone-title-gap: 8px;
--console-phone-bar-clearance: calc(var(--console-phone-bar-top) + var(--console-phone-bar-height) + var(--console-phone-title-gap));
--console-page-pad-top: calc(env(safe-area-inset-top, 0px) + var(--console-phone-title-gap));

/* theme/phone.css */
.ds-back    { position: fixed; top: calc(var(--console-phone-bar-top) + 2px); left: var(--console-page-pad-left); width: 44px; height: 44px; … backdrop-filter: blur(20px) saturate(1.6); }
.ds-capsule { position: fixed; top: var(--console-phone-bar-top); right: var(--console-page-pad-right); height: var(--console-phone-bar-height); padding: 4px; … backdrop-filter: blur(20px) saturate(1.6); }
.ds-capsule[data-single='true'] { width: 48px; justify-content: center; }
.ds-titlebar { position: fixed; inset-inline: 0; top: 0; … }

/* the page column reserves the row only when one of these exists, detected with :has() */
body:has([data-slot='page-back'], [data-slot='context-back'], [data-slot='floating-actions-marker']) [data-console-main] {
  padding-top: var(--console-phone-bar-clearance);
}
```

This is why the Users list on a phone (`screenshots/console-users-phone-today.png`) shows a lone `+` bubble at the top right of an otherwise empty 108px row, and why the same design in 876 Projects (`screenshots/projects-issues-phone-ring-defect.png`) shows a usage ring floating at a hard-coded `right: calc(pad + 98px)` beside the `+` instead of inside one capsule (filed as PROJ-869).

### 4.6 Page actions on phones — `design-system/layout/floating-actions.tsx` (client)

```ts
export type DropdownAction = {
  label: string
  icon?: 'import' | 'export' | 'delete' | 'refresh'
  onClick?: () => void
  href?: string            // serializable alternative to onClick
  separator?: boolean
  destructive?: boolean
  disabled?: boolean
}
export type FloatingPrimaryAction = { label: string; icon?: React.ReactNode; href?: string; onClick?: () => void; disabled?: boolean }
export type FloatingActionsProps = { primary?: FloatingPrimaryAction; menu?: DropdownAction[]; menuLabel?: string; className?: string }
```

It renders a hidden in-flow marker from the server (so the CSS above reserves the row), then after hydration portals a `.ds-capsule md:hidden` onto `document.body` with an icon primary button and a `⋯` Base UI menu whose popup grows from the capsule's top-right corner (`origin-top-right … data-open:zoom-in-90`, 180 ms, `rounded-[22px] bg-raised/95 backdrop-blur-xl`). Five files use it.

### 4.7 Page header — `design-system/data/resource-toolbar.tsx` (client, 274 lines, 59 call sites)

```ts
type Props = (
  | { title: string; titleView?: never }
  | { title?: never; titleView: React.ReactNode }   // e.g. <ResourceViewHeading/>
) & {
  description?: string                 // sr-only
  primaryLabel?: string
  primaryIconOnly?: boolean            // presentation flag
  primaryDisabled?: boolean
  primaryVariant?: 'default' | 'outline'
  mobilePrimary?: 'button' | 'fab-owns-it'   // presentation flag
  primaryHref?: string
  onPrimaryAction?: () => void         // closure: cannot come from a server component
  dropdownActions?: DropdownAction[]
  refresh?: boolean | (() => void)
  variant?: 'page' | 'card'            // presentation flag
  search?: React.ReactNode
  desktopActions?: React.ReactNode     // presentation-named slot (e.g. ListViewSwitcher)
  filters?: React.ReactNode
}
```

On desktop it renders title, search, `desktopActions`, primary button and a `⋯` dropdown. For `variant="page"` it hides those buttons below `md` (`hidden md:flex`) and renders `<FloatingActions primary={…} menu={[Refresh, …dropdownActions]} />` instead. Both trees are in the markup; CSS picks one.

Call sites (59 files) include `users/_components/users-toolbar.tsx`, `orgs/_components/orgs-toolbar.tsx`, `apps/_components/apps-toolbar.tsx`, `sessions/page.tsx`, `requests/(list)/page.tsx`, `security/sign-ins/page.tsx`, `audit-log/loading.tsx`, `billing/operations/page.tsx`, `communications/calls-sms/page.tsx`, `widgets/_components/widgets-toolbar.tsx`, `features/page.tsx`, Settings pages, and many `apps/[slug]/*`, `orgs/[slug]/*` and `workspace/[orgSlug]/*` pages, plus `features/crm/components/*` and `features/billing/records/*`.

The Invoice app uses a different, compound toolbar from `@876/ui` (`CollectionToolbar` with `Title`, `Start`, `End`, `ToolbarPrimary`, `ToolbarOverflow`). Console does not use it.

### 4.8 Users list — the reference page

```
app/(app)/users/
  layout.tsx            server: requireSession, requireConsolePermission, loadResourceViews('console.users') → <UsersSection>
  (list)/page.tsx       returns null (list lives in the layout)
  @list/page.tsx        <Suspense fallback={<UsersListLoading/>}><UsersListData/></Suspense>
  _components/
    users-section.tsx   client: view scope + <UsersPage><UsersToolbar/>{list}</UsersPage>
    users-toolbar.tsx   client: <ResourceToolbar titleView={<ResourceViewHeading …/>} desktopActions={<ListViewSwitcher/>} primaryLabel="Add" primaryHref="/users/new"/> + <ResourceViewSubbar/>
    users-list-data.tsx client: useConsoleViewList(usersViewApi) → loading skeleton | error | <UsersList>
    users-list.tsx      client: Empty | UsersCards | UsersCondensedList | UsersTable, then DataTablePagination
    users-table.tsx, columns.tsx, users-cards.tsx, users-condensed-list.tsx, users-list-shell.tsx …
  [username]/layout.tsx server: record header, tabs, actions in Suspense islands; RecordCollectionScope
```

```tsx
// users-toolbar.tsx (complete)
export function UsersToolbar({ views }: { views: ResourceViewsBootstrap }) {
  const layout = resolveListView(useSearchParams().get('layout') ?? undefined)
  return (
    <>
      <ResourceToolbar
        titleView={<ResourceViewHeading label="Users" manageHref="/users/views" savedViewsAvailable={views.available} />}
        desktopActions={<ListViewSwitcher value={layout} paramKey="layout" />}
        primaryLabel="Add"
        primaryHref="/users/new"
      />
      <ResourceViewSubbar />
    </>
  )
}
```

```tsx
// users-list-data.tsx (abridged): the list is fetched in the browser
export function UsersListData() {
  const searchParams = useSearchParams()
  const view = useResourceViewContext()
  const layout = resolveListView(searchParams.get('layout') ?? undefined)
  const { state, retry, limit } = useConsoleViewList<UsersPageData>(usersViewApi)
  if (view.needsRepair) return <ViewNeedsRepair />
  if (state.status === 'loading') return <UsersListShell view={layout}><ViewListSkeleton … /></UsersListShell>
  if (state.status === 'error') return <ViewListError … onRetry={retry} />
  return (… <RecordCollectionScope basePath="/users" view={view.apiView} group={view.activeGroupBy}>
            <UsersList users={state.data.data} hasMore={state.data.has_more} … view={layout} limit={limit} density={view.density} />
          </RecordCollectionScope> …)
}
```

```ts
// lib/views/use-console-view-list.ts (abridged)
export type ViewListState<T> = { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; message: string }
export function useConsoleViewList<T>(api: ConsoleViewApi, options: { paged?: boolean } = {}): {
  state: ViewListState<T>; retry: () => void; q: string | undefined; limit: DataTableLimit
}
// builds params from the resource view, ?q, ?limit, ?after, ?before; effect calls api.list<T>(params);
// a `cancelled` flag ignores late answers; nothing aborts the request.
```

So on a phone the first list rows appear only after HTML → JavaScript → hydrate → fetch → render. Nine pages use `useConsoleViewList`.

### 4.9 Data table — `design-system/data/data-table.tsx` (client, 557 lines)

The table renders **both** a desktop table and phone rows and hides one with CSS:

```tsx
<div className="max-md:hidden">
  <Table className={className} density={density}> … header groups, rows, cells … </Table>
</div>
{/* Phone: no headers, one compact row per record. */}
<div data-slot="data-table-rows" className="md:hidden">
  <ul className="m-0 list-none p-0">{/* lead cell, up to two meta values, trailing status/actions */}</ul>
</div>
```

Columns choose their phone role with `meta: { mobile: 'primary' | 'meta' | 'trailing' | 'hidden' }`. Both trees mount and hydrate on every device. 21 files render `DataTable`; 34 Console files use `md:hidden`/`hidden md:`/`max-md:hidden`.

### 4.10 Screen-size detection

```ts
// packages/ui/src/hooks/use-mobile.ts (shared with Invoice)
const MOBILE_BREAKPOINT = 768
export function useIsMobile() {
  return React.useSyncExternalStore(subscribeToMobileChanges, getMobileSnapshot, getServerMobileSnapshot)
}
function getMobileSnapshot(): boolean { return window.innerWidth < MOBILE_BREAKPOINT }
function getServerMobileSnapshot(): boolean { return false }   // server always renders "not a phone"
```

Console call sites (structural switches): `design-system/data/view-heading.tsx` (view menu as phone sheet), `design-system/views/filter-panel.tsx` (filter builder as full-height `Sheet` on phones, inline panel on desktop), `design-system/data/data-table-settings.tsx`, `design-system/layout/list-detail-shell.tsx` (unmounts the toolbar when a record is open on a phone), `features/crm/components/customers-toolbar.tsx`.

### 4.11 Overlays

| Module | Built on | Notes |
| --- | --- | --- |
| `overlays/dialog.tsx` | Base UI Dialog | centred modal; 31 files |
| `overlays/alert-dialog.tsx` | Base UI AlertDialog | confirmations; 47 files |
| `overlays/sheet.tsx` → `Sheet` | Base UI Dialog | `side="right"` adapts: bottom sheet below `md`, right panel from `md`; 5 files |
| `overlays/sheet.tsx` → `BottomSheet*` | Base UI Drawer | swipe to close; More sheet, account sheet; 5 files |
| `overlays/dropdown-menu.tsx` | Base UI Menu | 27 files |
| `overlays/popover.tsx` | Base UI Popover | 11 files |
| `overlays/step-up-dialog.tsx` | Dialog | re-authentication |

```tsx
// overlays/sheet.tsx: the adaptive side is chosen by CSS classes
const sideClass: Record<SheetSide, string> = {
  right: 'inset-x-0 bottom-0 max-h-[calc(100dvh-1rem)] rounded-t-modal border-t … md:inset-x-auto md:inset-y-0 md:right-0 md:h-full md:max-w-md md:rounded-l-modal …',
  bottom: 'inset-x-0 bottom-0 max-h-[calc(100dvh-1rem)] rounded-t-modal border-t …',
  …
}
```

No overlay adds a browser history entry, so Android back leaves the page instead of closing an open sheet. No dialog handles the software keyboard beyond default browser behaviour.

### 4.12 Record pages

`users/[username]/layout.tsx` (server) composes `Page`, `DetailChromeGate`, `UserRecordHeader` (Suspense), `UserRecordNavigation` tabs, `RecordCollectionScope` (record-to-record navigation inside the active view) and `PageBack`. Organizations and app records follow similar but separate compositions. `list-detail-shell.tsx` (335 lines) provides an animated list-plus-detail split with container queries (`@container/list-detail`, `@3xl/list-detail:grid`) for sections that keep the list beside the record.

### 4.13 Root layout, viewport and PWA

```ts
// app/layout.tsx
export const viewport: Viewport = {
  width: 'device-width', initialScale: 1,
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#f2f2f2' }, { media: '(prefers-color-scheme: dark)', color: '#121213' }],
}
// metadata.appleWebApp = { capable: true, statusBarStyle: 'black-translucent', title: '876 Console' }
// <head><ThemeScript /></head>  — an inline script already runs before paint (theme), so CSP allows inline scripts on pages.
```

No `viewportFit: 'cover'` (safe-area insets are used in CSS but iOS reports 0 without it in Safari tabs) and no `interactiveWidget`. `manifest.ts` has name, `display: standalone`, three icons; no `id`, `shortcuts` or `screenshots`. `ServiceWorkerRegistration` (`packages/ui/src/components/service-worker-registration.tsx`) reloads the page on `controllerchange`, so a new deploy reloads open tabs without asking. Page CSP is `frame-ancestors 'none'`; the worker route has its own strict CSP.

### 4.14 Shared phone pieces in `@876/ui` (built for Invoice)

`packages/ui/src/phone-list/`: `PhoneRecordList`, `PhoneRecordRow`, `SwipeRow`, `PhoneRowActionSheet`, `PhoneStatus`, `usePhoneListPages`, `PhoneRowDefinition<Row>` (data-only row description: `key`, `href`, `primary`, `secondary[]`, `amount`, `meta`, `leading`, `actions`). `packages/ui/src/phone-shell/`: `PhoneTabBar`, `PhoneMoreSheet`, `PhoneSearchButton`, `PhoneCreateButton`, nav helpers. Console uses none of them yet.

```ts
// packages/ui/src/phone-list/use-phone-list-pages.ts (signature)
export function usePhoneListPages<T, Row extends { id: string }>({ load, toRow, resetKey }: {
  load: (cursor: string | undefined) => Promise<PhoneListPageResult<T>>
  toRow: (item: T) => Row
  resetKey: string
}): { rows: Row[]; pending: boolean; error: PageError | null; hasMore: boolean; loadingMore: boolean; loadMoreError: PageError | null; loadMore(): void; retry(): void }
// appends pages by last-row cursor, de-duplicates by id, resets on resetKey, one load at a time;
// no AbortSignal, no server-provided first page, no row cap.
```

## 5. Owner's draft checked against the code

| Draft claim | Finding |
| --- | --- |
| F1 duplicate Console/`@876/ui` component families | Confirmed by name (`data-table`, `data-table-pagination`, `data-table-settings`, `sidebar`). Console's copies are styled with Console tokens on purpose (`DESIGN.md`). Not merged in this plan. |
| F2 `useIsMobile` server snapshot is `false` | Confirmed (§4.10). |
| F3 primary button flash | For Console: the capsule is portalled after hydration while the desktop buttons are hidden by CSS, so there is no visible flash of the desktop button on phones, but the capsule appears one frame late (empty reserved row first). |
| F4 effect-based registration | Not used by Console. Console uses the portal plus marker approach (§4.6). |
| F5 phone list fetched in the browser | Confirmed for Console (§4.8). |
| F7 props-bag toolbar | Confirmed (§4.7). |
| F8 `desktopActions` slot | Confirmed; holds `ListViewSwitcher`. |
| F9 binary breakpoint | Confirmed: 768 only, plus container queries in `list-detail-shell`. |
| F10 dual-mounted heavy trees | Confirmed in `DataTable` (§4.9) and `ResourceToolbar` (§4.7). |
| "Console has no mobile nav; give it Home · Users · Orgs · Apps · More" | Wrong: the dock exists with Home, Users, Orgs, Requests, More (§4.4). |
| "Use vaul for sheets" | Not needed: Base UI Drawer with `snapPoints` is already in use. |
| "Storybook vs gallery" | `/design` and `/dev/*` galleries exist; extend them. |

## 6. Screenshots

See `screenshots/` beside this file:

| File | What it shows |
| --- | --- |
| `console-users-phone-today.png` | Console Users on an iPhone today: lone `+` bubble in an empty top row, large title, Filter/Display pills, rows, dock with Search |
| `claude-top-bar-status-ring.png` | Target top bar (Claude mobile app): round back, title capsule with subtitle, right capsule with a progress ring and `⋯` |
| `claude-usage-sheet-detents.png` | Target bottom sheet: grabber, round close left, centred title, grouped refresh and info capsule right, card content |
| `projects-issues-phone-ring-defect.png` | 876 Projects copy of the ring: separate bubble beside `+`, title pushed down (PROJ-869) |
| `projects-usage-sheet.png` | Projects usage sheet: close button and title on separate rows, header misaligned against the target |
| `console-user-record-phone-today.png` | Console user record today: position line "1 of 3 in Active users · Next", flag glyph before the name, meta line clipped at the left |
| `console-user-record-menu-today.png` | Console user record `⋯` menu today: Ban without an icon, Delete and Purge in a loose list, menu covering the name and position line |
| `claude-overflow-menu-grouped.png` | Target `⋯` menu (Claude mobile app): rounded panel anchored to the right capsule, an icon on every row, groups separated by dividers |
| `console-more-sheet-today.png` | Console More sheet today (D13) |
| `reference-side-drawer-navigation.png` | Side drawer navigation reference for the More alternative (D13) |
| `reference-*.png` | Owner's earlier reference renders: component levels, shell anatomy, list on desktop and phone, record detail, overlay patterns (floating navigation, contextual menu, focused dialog, bottom sheet) |

## 7. Target phone chrome (from the Claude mobile app)

```
 status bar (safe-area-inset-top)
 ┌──────┐ ┌──────────────────────────┐ ┌───────────────┐
 │  ‹   │ │ Page or record title     │ │ (52) │  ⋯   +  │   one row, 48px, 12px side gutter, 8px gaps
 └──────┘ │ subtitle (org, context)  │ └───────────────┘
          └──────────────────────────┘
   back       title capsule (appears          actions capsule: status slot (ring, count),
   (only      when the large title            divider, overflow, primary
   when       scrolls away; on records
   pushed)    it is always shown)
 ─────────────────────────────────────────────────────────
 Large title ⌄                                             starts 8px under the row
 [Filter] [Display]
 rows …
 ╭──────────────────────────────────────────────╮ ╭────╮
 │ Home   Users   Orgs   Requests   More          │ │ 🔍 │   dock, unchanged destinations
 ╰──────────────────────────────────────────────╯ ╰────╯
```
