# Build the Console phone shell with one top bar and page scroll

Phase 4 · Issue CON-151 · Plan `plans/adaptive-console/plan.md` · Decisions D07, D08, D09, D10, D13 · Builds on Phase 3 (stacked branch). Read `plans/adaptive-console/research/phone-top-bar-survey.md` (CON-158) before starting.

## Objective

Make the phone look like a real app at the top as well as the bottom. One `PhoneTopBar` owns the top row, laid out like the Claude mobile app (`reference/screenshots/claude-top-bar-status-ring.png`): round back button, a title capsule (title over a small subtitle), and one actions capsule holding an optional status slot, the `⋯` menu and the primary action. Pages choose a named configuration from the survey; they never position chrome. Phones scroll the document so the browser's address bar can collapse. The dock and More are rebuilt on the same tokens; More gets drawer-style content and both presentations are built for the owner to choose (D13). On desktop a `DockHost` owns the right-hand region. Fix the spacing and alignment defects visible in `reference/screenshots/console-users-phone-today.png` and `console-user-record-phone-today.png`.

## How to work

- Branch `feat/adaptive-console-4-phone-shell` from `feat/adaptive-console-3-actions` (the previous phase's branch; phases are stacked). PR into `feat/adaptive-console-3-actions`, title `feat(console): phone top bar, dock and page scroll`.
- pnpm only, conventional commits, delete what you replace. Do the whole phase yourself; do not delegate.
- Read first: D07, D08, D13, inventory §4.2–§4.5 and §7, the survey, the Phase 2 overlay header anatomy, the Phase 3 phone actions registry.

## Current code

| File | Today |
| --- | --- |
| `design-system/layout/app-shell.tsx` | `AppShell` `h-svh overflow-hidden`; `AppShellMain` is the scroller (`overflow-y-auto`, `data-console-main`) |
| `components/shell/shell.tsx` | server shell; renders `{mobileNav}` inside `<main>` before the page |
| `components/shell/server-mobile-nav.tsx` | loads navigation and the open requests count; renders `MobileDock` with `badges={{ requests: openRequests }}` |
| `components/shell/mobile-dock.tsx` | dock, More sheet (now `Overlay` after Phase 2), section chip row, `.ds-back` link, `PhoneTitleBar` |
| `design-system/layout/phone-title-bar.tsx` | observes the first visible `<h1>` with `root: [data-console-main]`; shows `.ds-titlebar` |
| `design-system/layout/page.tsx` | `PageBack` (`data-slot="page-back"`) used by record and form pages |
| `design-system/theme/phone.css` | `.ds-dock-bar`, `.ds-dock`, `.ds-dock-tab`, `.ds-dock-search`, `.ds-back`, `.ds-titlebar`, `.ds-capsule*`, page padding rules with `body:has(...)`; `phone-screens.css:117` has another `[data-console-main]` rule |
| `design-system/theme/tokens.css` | `--console-phone-bar-*`, `--console-dock-*`, `--console-page-pad-*` (inventory §4.5) |
| Phase 3 | `PhoneActionsRegistry` and the interim `PhoneActionsCapsule` |
| `features/widgets/components/widget-bar.tsx` | desktop right rail passed as `widgetRail` |

## Target

### Files

```
design-system/adaptive/shell/
  top-bar-config.ts       TopBarConfig type + TOP_BAR_CONFIGS from the survey
  phone-top-bar.tsx       'use client'; PhoneTopBar (reads route config, back target, title, registry)
  page-chrome.tsx         <PageChrome config title subtitle back status /> — the one way a page declares its top bar
  phone-dock.tsx          dock tabs + search button (moved from mobile-dock.tsx, same behaviour)
  more-navigation.tsx     More content (drawer-style order) + presentation switch (sheet | drawer) for the gallery
  dock-host.tsx           desktop right region
  use-collapsed-title.ts  large-title observer against the viewport
design-system/theme/adaptive.css   .ds-topbar*, .ds-dock*, .ds-more* recipes (tokens only)
app/dev/adaptive/_sections/shell-section.tsx
tests/ui/console/adaptive/shell.spec.ts
```

Delete after migration: `design-system/layout/phone-title-bar.tsx`, the `.ds-back`, `.ds-titlebar`, `.ds-capsule*` recipes, the interim `PhoneActionsCapsule`, and the `body:has(...)` padding rules. `FloatingActions` stays only for un-migrated `ResourceToolbar` pages, but it must render through the registry so there is exactly one capsule on screen (make `FloatingActions` publish to the registry instead of portalling its own capsule).

### Top bar layout

```
 ┌─ safe-area-inset-top ─────────────────────────────────────────────┐
 │ [‹]  [   Title                    ]  [ ◔ 52 │  ⋯   + ]            │  height --console-topbar-h (48)
 │      [   subtitle                 ]                                │
 └────────────────────────────────────────────────────────────────────┘
   gutter --console-topbar-gutter (16) · gap --console-topbar-gap (8) · buttons --console-topbar-button (40) in 44 hit areas
```

- One fixed element: `position: fixed; inset-inline: 0; top: 0; padding-top: env(safe-area-inset-top)`; CSS grid `grid-template-columns: auto 1fr auto`. The title capsule takes the middle column and truncates; when there is no back button the first column collapses and the title capsule starts at the gutter.
- Back: 44px round capsule, chevron. Title capsule: `min-width: 0`, title 15px semibold, subtitle 12px muted, both truncate; centred text. Actions capsule: `status` slot (renders only when given), a 1px divider, `⋯` (overflow menu, `Overlay intent="menu"` anchored to the capsule, grows from its top-right corner), primary icon button. A capsule with one button is a 44px circle.
- Surfaces use effect tokens: translucent with blur in `data-perf="full"`, opaque `raised` in lite (D10).
- Visibility of the title capsule follows the configuration: `after-scroll` (appears when the large title scrolls under the bar, fade and 4px rise over `--console-motion-normal`) or `always`.
- The bar reserves space only when it shows something before scroll: the page column gets `padding-top: calc(env(safe-area-inset-top) + var(--console-topbar-h) + var(--console-topbar-title-gap))` when the configuration has back, actions or an always-visible title; otherwise `calc(env(safe-area-inset-top) + var(--console-topbar-title-gap))`. Set this from the configuration as a `data-topbar` attribute on `<main>` (server-rendered), not with `:has()`.

### Configurations

`TOP_BAR_CONFIGS` follows the survey (`research/phone-top-bar-survey.md` §2), which classified all 271 Console routes into seven configurations:

```ts
export type TopBarConfig = {
  back: 'none' | 'parent'                  // parent: PageChrome back prop, else the route's parent from the resolver
  title: 'after-scroll' | 'off' | 'none'
  actions: boolean                         // reads the Phase 3 registry
  status: boolean                          // shows the status slot when the page provides one
  largeTitle: boolean
}
export const TOP_BAR_CONFIGS = {
  'root-list':   { back: 'none',   title: 'after-scroll', actions: true,  status: true,  largeTitle: true  },  // 8: /users, /orgs, /requests, /apps, /sessions …
  'root-page':   { back: 'none',   title: 'after-scroll', actions: false, status: true,  largeTitle: true  },  // 7: /, /statistics, /security (Home: title 'off')
  'pushed-list': { back: 'parent', title: 'after-scroll', actions: true,  status: true,  largeTitle: true  },  // 58: /billing/operations, /widgets, /settings/users, workspace lists
  'pushed-page': { back: 'parent', title: 'after-scroll', actions: false, status: false, largeTitle: true  },  // 38: /settings, /billing, /storage
  record:        { back: 'parent', title: 'after-scroll', actions: true,  status: false, largeTitle: false },  // 122: the hero is the title (Phase 6); the capsule shows the name once the hero scrolls away
  form:          { back: 'parent', title: 'after-scroll', actions: false, status: false, largeTitle: true  },  // 32: Save and Cancel stay in the form
  none:          { back: 'none',   title: 'none',         actions: false, status: false, largeTitle: false },  // 6: redirects
} as const satisfies Record<string, TopBarConfig>
```

A page declares its configuration once with `<PageChrome config="record" title={name} subtitle={org} back={{ href, label }} />` (server-compatible; it writes to the chrome context). Routes that declare nothing get a default from `resolveTopBar(pathname)` (`adaptive/shell/resolve-top-bar.ts`, pure, table-tested with one case per survey row group).

### One back, always to the parent

The survey found 85 routes with no back, 13 with only a text link, and screens with two fixed backs stacked on each other. The new rule replaces `phoneBackTarget()`'s context logic:

- Every configuration except `root-*` and `none` shows exactly one back button. Its target is the declared `back` or the resolver's parent: the nearest ancestor route that renders UI (record tab → record, record → its list, app section → the app (fixes survey item 12), `/widgets` and `/storage` → `/services` (item 1), `/billing/operations` → `/billing` (item 2), `/requests/teams` and siblings → `/requests` (items 4, 26), `/users/[username]/addresses/[id]/edit` → the address list (item 6), request edit → the request (item 7)).
- Only `PhoneTopBar` draws a back button on compact. Nested layouts (org sub-pages, detail cards, plan pricing forms: items 8, 9, 11) declare their back through `PageChrome`; the innermost declaration wins. `PageBack` renders nothing on compact (desktop keeps its own rendering until Phases 7–8 replace it). A Playwright check asserts at most one `[data-slot=topbar-back]` on every fixture page.
- Likewise only one actions capsule: the innermost `PageHeader`'s actions win, and an outer record header's actions move into its own menu only when no inner page declares actions (survey items 9, 17, 18).
- Text breadcrumbs and arrow links used as back (items 5, 20) are hidden on compact once their page declares `PageChrome`; Phases 7–8 remove them.

Apply the configuration to the shell routes only in this phase (Users, Organizations, Applications and the gallery); other pages get the resolver default, which already gives them one correct back.

### Status slot

`PageChrome status` takes a small node. Provide `StatusRing` (`adaptive/shell/status-ring.tsx`): 28px SVG ring with a number in the middle, `value` 0–100, tone from `tone.ts`, `aria-label`. First uses: none required on Console pages in this phase (the survey lists candidates); show it in the gallery and wire one real candidate only if the survey names one with data already loaded on the page (for example open requests on the Requests list). 876 Projects' usage ring (PROJ-869) is the external user of this slot.

### Document scroll on compact (D07)

- On `compact`, `AppShell`, `AppShellContent`, `AppShellBody` drop `h-svh`/`overflow-hidden`, and `AppShellMain` drops `overflow-y-auto`, using `compact:` variants and the server hint so the first HTML is right. `medium` and `expanded` keep today's frame.
- `body` gets `min-height: 100dvh`. Dock, top bar and FAB are `position: fixed`; the page reserves space with tokens (`--console-dock-clearance` at the bottom).
- Change every place that depends on `[data-console-main]` scrolling: `phone-title-bar.tsx` (replaced by `use-collapsed-title.ts` with `root: null`), `phone.css:387–410`, `phone-screens.css:117`, and any `scrollTo`/`scrollTop` on `main` (search `rg -n "data-console-main|console-page-content|scrollTop|scrollTo\(" apps/console/src`). Scroll restoration on back must work with document scroll (Next handles window scroll).
- Inner scroll stays only inside sheets, docked panels and desktop split panes, with `overscroll-behavior: contain`.

### Dock

Move the dock into `phone-dock.tsx` unchanged in behaviour (tabs from `ROOT_DOCK_ORDER`, `dockLabel`, badges, search button), restyled only through tokens so it lines up with the top bar: same gutter as the top bar, `--console-dock-h` 60, tab radius, active tab as a filled capsule with icon and label (already close). Hide the dock while the software keyboard is open (`--console-keyboard-inset > 0` from Phase 2) and while a modal overlay is open.

### More (D13)

`more-navigation.tsx` renders the content in the reference drawer's order (`reference/screenshots/reference-side-drawer-navigation.png`):

1. Account header: avatar 56px, name, email, and a round `⋯` button that opens the account sheet (today's `AccountSheet` content: profile, appearance, notifications, sessions, sign out).
2. Primary destinations as large rows (icon 24, label 17px semibold, 52px rows): the platform entries not in the dock, in the order of `remaining` groups, group labels kept small.
3. A divider, then secondary rows (Settings, Help) at body size.

Presentation: `Overlay intent="inspector" id="shell.more" detents={[1]}` (bottom sheet, default). Also build `presentation="drawer"` (left side panel, 85% width, max 360px, scrim, swipe left to close) used only in the gallery `shell` section so the owner can compare on a phone. Do not ship the drawer in the live dock until D13 is decided.

### Section chip row

Keep `sectionRowEntries()` and the chip row, placed under the large title (not above it), with the same gutter tokens.

### DockHost (desktop)

`DockHost` renders the right-hand column on `expanded`: today's `widgetRail` and, when open, docked `inspector` overlays (Phase 2's `docked` presentation registers here instead of rendering in place). One panel visible at a time; the newest wins; each panel declares `width: 'sm' | 'md' | 'lg'` from tokens. On compact it renders nothing.

### Gallery section `shell`

Fixture pages for each configuration (root list, pushed list, record with status ring, form, settings), with long titles to test truncation, both More presentations, light and dark, `data-perf` full and lite toggles.

### Playwright `shell.spec.ts`

- Server HTML for the gallery's root fixture on the phone projects contains the top bar markup with the right configuration (no client-only chrome).
- Back, title capsule and actions capsule tops are equal within 1px; gutters equal left and right (bounding boxes).
- The large title's top is `topbar bottom + title gap` (±1px) when the bar reserves space, and `safe-area + title gap` when it does not.
- Scrolling the page scrolls `document.scrollingElement` (not `main`) on phone projects.
- Title capsule appears after the large title passes under the bar.
- Only one actions capsule exists on a page that still uses `ResourceToolbar` (gallery fixture).
- Screenshots of every configuration on `console-phone-ios`, light and dark.
- Every gallery section this phase adds passes `checkAdaptivePage` (Phase 1 helper: axe, no overflow, light and dark) and `expectReducedMotionRespected`; update only the visual baselines this phase is meant to move and list them in the report.

## Constraints

- Desktop (`medium`, `expanded`) must look the same as before except the DockHost-owned right column (pixel diff on the gallery's desktop fixture).
- No arbitrary pixel values in `adaptive/**`; new tokens in `tokens.css` and `tokens.json` under `layout: phone top bar`, `layout: phone dock`, `effects`.
- No colour or typeface changes (D09); this phase fixes structure, spacing and alignment only.

## Out of scope

Lists (Phase 5), record hero (Phase 6), migrating the remaining pages to `PageChrome` (Phases 7–8; until then they use the resolver default).

## Verification

| Check | Command |
| --- | --- |
| Unit tests | `pnpm --filter @876/console-app exec vitest run src/design-system/adaptive src/components/shell src/design-system/layout src/design-system/theme --maxWorkers=1` |
| Type check | `cd apps/console && node --max-old-space-size=3800 ../../node_modules/typescript/bin/tsc --noEmit` |
| Lint | changed files |
| Playwright | `pnpm exec playwright test tests/ui/console/adaptive --project=console-phone-android --project=console-phone-ios --project=console-chromium --project=console-webkit --trace off` |
| No stale scroller code | `rg -n "data-console-main\]|querySelector<HTMLElement>\('\[data-console-main" apps/console/src` shows only the attribute in `app-shell.tsx` |

## Deliverables

PR into `feat/adaptive-console`; `plans/adaptive-console/reports/04-phone-shell.md` with gallery screenshots of every configuration and both More presentations at 390×844, and a short list of real routes whose resolver default looked wrong.

**D13:** build both More presentations in the gallery and ship the default (bottom sheet with drawer-style content). The owner chooses at the final review.
