# Route skeletons and navigation feedback in Projects

Issue: PROJ-1194 · Report: `plans/instant-app-loading/reports/04-navigation-feedback-in-projects.md`

## Objective

Every tap answers at once: the chosen item becomes active, and if the page is not ready its skeleton appears. Follow D04 and D05.

## Scope

Repository `876-workspace/876-projects`.

- `src/lib/navigation/` (new): store, commit watcher, route list
- `src/components/shell/route-skeletons/` (new)
- `src/components/shell/navigation-region.tsx` (new), `shell.tsx`, `sidebar.tsx`, `phone-shell.tsx`, `nav-active.ts`
- `src/components/ui/components/nav-progress.tsx`
- `src/instrumentation-client.ts`
- `loading.tsx` files under `src/app/(app)`
- Access checks at the top of the main section pages
- `scripts/check-route-skeletons.mjs` (new) and its test

## Check first

- `src/instrumentation-client.ts` exports `onRouterTransitionStart` as Sentry's function.
- `find "src/app/(app)" -name loading.tsx` found two files: triage and project software.
- `PROJECTS_NAVIGATION` in `sdk/src/product/navigation.ts` is still the list of main destinations.

- `src/design-system/adaptive/pwa/use-connection-recovery.ts` and `connection-recovery-page.tsx` were added on 2026-12-24 (pull request 582). They reload a page whose connection dropped.

## Requirements

### 1. Navigation store

`src/lib/navigation/navigation-store.ts`, with no React in it:

```ts
export type NavigationState =
  | { status: 'idle' }
  | { status: 'pending'; id: number; href: string; pathname: string; startedAt: number; skeletonDue: boolean }

export function navigationStarted(url: string, type: 'push' | 'replace' | 'traverse'): void
export function navigationArrived(pathname: string, search: string): void
export function navigationAbandoned(): void
export function subscribeToNavigation(listener: () => void): () => void
export function readNavigation(): NavigationState
export const SKELETON_DELAY_MS = 80
export const NAVIGATION_TIMEOUT_MS = 20_000
```

| Event | Result |
| --- | --- |
| Start, same path and search, or only the hash differs | stays idle |
| Start, only the search differs | pending, `skeletonDue` never becomes true |
| Start, another tab of the same record (same record base in the route list) | pending, `skeletonDue` never becomes true |
| Start, another path | pending; `skeletonDue` becomes true after 80 ms |
| A second start while pending | replaces the first, with a new id and new timers |
| Any new location is shown | idle, even if it is not the one asked for, because of redirects |
| 20 s pass, or the page goes into the back-forward cache | idle; the old content shows again |

`url` can be relative: resolve it against `location.href`. Another origin is ignored.

React reads it with `useSyncExternalStore`. This matters: `Link` calls the start hook inside `startTransition`, where a `useState` update would wait for the navigation it is meant to announce.

`src/instrumentation-client.ts`:

```ts
export function onRouterTransitionStart(url: string, type: 'push' | 'replace' | 'traverse') {
  navigationStarted(url, type)
  Sentry.captureRouterTransitionStart(url, type)
}
```

`NavigationArrival` is a client component that calls `navigationArrived` when `usePathname()` or `useSearchParams()` changes. Give it its own `Suspense` with no fallback.

### 2. Active item

`useNavigationTarget()` returns the pending path, or the current one. The sidebar, the phone dock and the phone top bar's title use it for the active item. Everything else keeps using `usePathname()`. The pending item also gets `aria-busy`; `aria-current` moves only when the page arrives.

### 3. Route list and skeletons

```ts
export type RouteSkeleton = {
  id: string
  /** Matches a path, most specific first. */
  pattern: string            // '/issues', '/issues/[issueRef]'
  title: string | null       // shown in the skeleton heading; null for records
  /** Path of the record this route belongs to, for tab changes. */
  recordBase?: string        // '/issues/[issueRef]'
  Skeleton: ComponentType
}
export function matchRouteSkeleton(pathname: string): RouteSkeleton | null
```

Cover every entry of `PROJECTS_NAVIGATION`, and:

| Shape | Routes |
| --- | --- |
| Home | `/` (existing `HomeSkeleton`) |
| List | issues, projects, goals, cycles, initiatives, runs, agents, labels, docs, inbox, notifications, my work, review, time, activity, reports, dashboards |
| Record | issue, project, goal, cycle, initiative, run, execution, plan |
| Board or calendar | board, calendar, gantt |
| Form | every `new` and `edit` route, one shared skeleton |
| Settings | `/settings` and below |

Reuse what exists: `IssueDetailSkeleton`, `ProjectDetailSkeleton`, `DataTableSkeleton`, `DataListSkeleton`, `DataCardsSkeleton`, and the column lists now inside the pages. Move each page's column list to a shared file so the page's own fallback, `loading.tsx` and the route list use one definition. On phones a list skeleton uses the row shape the list uses.

Load no icons library or data code from these files. Limit: 15 KB compressed for the whole list. If it is larger, load the less used shapes when the app is idle.

A path with no match shows the progress bar only.

### 4. Navigation region

`NavigationRegion` wraps `{children}` in `Shell`:

- When `skeletonDue`, render the skeleton and hide the current content with `hidden` and `inert`. Keep it mounted, because an abandoned move must bring it back with its form values.
- Remember the scroll position of the page's scrolling element before hiding, and restore it if the move is abandoned. On arrival, leave scrolling to Next.js.
- Focus stays where it is. Announce "Loading <title>" once, politely.
- Respect reduced motion.

`NavProgress` takes its start and end from the store. Delete its own click and `popstate` listeners. It keeps its 120 ms delay, and now also ends when only the search changes.

Report `navigation-feedback` two frames after the start, `navigation-skeleton` when one shows, and `navigation-ready` when the page has arrived and no `[data-loading]` or `[role=status][aria-label^=Loading]` element remains in the region, up to 20 s.

### 5. Server fallback

Add a `loading.tsx` to each main section and record that renders the same skeleton by id:

```tsx
import { RouteSkeletonFor } from '@/components/shell/route-skeletons'
export default function Loading() { return <RouteSkeletonFor id="issues" /> }
```

Follow the rule on stacking in `.agents/rules/navigation-performance.md`: a `loading.tsx` must not sit above a route group that has its own. A `loading.tsx` does not cover the layout beside it, so check `fleet/layout.tsx`, `settings/layout.tsx` and the users layouts: they await access checks. Give each a boundary above, or stream the part that waits.

### 6. Pages that wait before showing their frame

For the main sections, move reads below the page frame. The access check stays first. For `issues/(list)/page.tsx`: after `requireAppAccess`, return the page with its heading, and put the six reads and the table in Suspense boundaries. The filter bar gets one boundary and the table another. Do the same for projects, goals, cycles, initiatives, my work, runs, agents, docs, inbox and calendar where they await more than access and parameters.

Do not change what is read, filtered or permitted.

### 7. Loading ahead

`MainNavigationLink` wraps `Link` for the sidebar, dock and More: `prefetch={false}` until `pointerenter`, `pointerdown` or `focus`, then `prefetch={null}`. Set `prefetch={false}` on record links in tables and lists. Check in the production build that a touch does start the request.

### 8. Dropped connections

- `ReconnectingPage` shows the route skeleton for the current path instead of its generic bars, so a dropped page looks like a loading one.
- A move that fails because the connection dropped stays pending while the recovery retries, and shows one skeleton, not two in turn.
- While offline, a tap keeps the current page and shows the offline banner. It must not open the browser's own offline page.

### 9. Check

`scripts/check-route-skeletons.mjs` fails when an entry in `PROJECTS_NAVIGATION` has no route skeleton, or a listed section has no `loading.tsx`. Add it beside the other `check:` scripts and to whatever runs them in CI.

## Constraints

- No change to the look of a loaded page.
- No skeleton when the page is ready within 80 ms.
- No new state library.

## Tests

- Store: every row of the event table, with fake timers, including three starts in a row and an arrival for a replaced start.
- Store updates render at once when the start is called inside `startTransition` around a pending navigation. This is the most important test in the phase.
- Region: content stays mounted and its input value survives an abandoned move; scroll is restored; no skeleton on a search-only change.
- Active item moves before arrival; `aria-current` does not.
- Route list: every main destination matches; the most specific pattern wins; an unknown path gives null.
- Each changed page: the heading renders while its reads are pending; a refused person is redirected before anything renders.
- Browser spec `tests/ui/projects/navigation-feedback.spec.ts`: delay the next page by 3 s, tap Issues, expect the active item and skeleton within 200 ms.

## Verification

- `pnpm exec vitest run --config vitest.config.ts src/lib/navigation src/components/shell src/components/ui/components/nav-progress "src/app/(app)"`
- `node scripts/check-route-skeletons.mjs`
- `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p tsconfig.json`
- Size of the route list bundle, measured with esbuild and gzip, in the report.

## Acceptance criteria

- [ ] The chosen item is active at once, from links, the command menu, shortcuts, Back and Forward.
- [ ] A matching skeleton shows after 80 ms when the page is not ready, and never when it is.
- [ ] An abandoned or replaced move leaves no skeleton.
- [ ] Every main destination has a skeleton and a `loading.tsx`, enforced by a check.
