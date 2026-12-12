---
unitKey: "module:./design-system/phone-patterns"
kind: "module"
project: "PROJ"
title: "Phone navigation and responsive patterns"
sidebarLabel: "Phone patterns"
summary: "Responsive rules below 48rem covering the floating dock, top action capsule, collapsing title bar, inset lists and phone table rows."
confidence: "observed"
sources:
  - path: "src/design-system/theme/phone.css"
  - path: "src/design-system/theme/tokens.css"
  - path: "src/design-system/layout/page.tsx"
  - path: "src/design-system/layout/phone-title-bar.tsx"
  - path: "src/design-system/layout/floating-actions.tsx"
  - path: "src/design-system/navigation/grouped-list.tsx"
  - path: "src/design-system/data/data-table.tsx"
  - path: "src/components/shell/mobile-dock.tsx"
  - path: "src/components/shell/global-add.tsx"
  - path: "src/app/globals.css"
fields:
  sidebarLabel: "Phone patterns"
  purpose: "Defines the phone navigation chrome, top-bar mechanics, inset grouped lists, automatic table-to-row collapsing and screen-specific responsive fallbacks rendered below 48rem in 876 Projects."
  entryPoints:
    - "src/components/shell/mobile-dock.tsx"
    - "src/components/shell/global-add.tsx"
    - "src/design-system/layout/page.tsx"
    - "src/design-system/layout/phone-title-bar.tsx"
    - "src/design-system/layout/floating-actions.tsx"
    - "src/design-system/navigation/grouped-list.tsx"
    - "src/design-system/data/data-table.tsx"
    - "src/design-system/theme/phone.css"
  dependencies:
    - "src/design-system/theme/tokens.css (--console-phone-*, --console-dock-*, --console-safe-bottom)"
    - "src/design-system/theme/phone.css (.ds-dock*, .ds-back, .ds-titlebar, .ds-capsule*, .ds-chip-row, .ds-grouped, .ds-mrow, plain Table collapse)"
    - "src/app/globals.css (--projects-mobile-fab-* clearance and mobile settings index rule)"
    - "@base-ui/react Drawer / DropdownMenu via src/design-system/overlays/{sheet,dropdown-menu}.tsx"
  exports:
    - "MobileDock, splitDockEntries, dockLabel, phoneBackTarget (src/components/shell/mobile-dock.tsx)"
    - "FloatingGlobalAdd (src/components/shell/global-add.tsx)"
    - "PageBack (src/design-system/layout/page.tsx)"
    - "PhoneTitleBar (src/design-system/layout/phone-title-bar.tsx)"
    - "FloatingActions (src/design-system/layout/floating-actions.tsx)"
    - "GroupedList, GroupedListSection, GroupedListRow (src/design-system/navigation/grouped-list.tsx)"
    - "DataTable phone row renderer (.ds-mrow) and DataTableMobileRole (src/design-system/data/data-table.tsx)"
  invariants:
    - "Phone and desktop switch cleanly at 48rem (Tailwind md: breakpoint) across CSS tokens, shell chrome, tables, grids, timelines, dashboards and calendar views"
    - "Only one primary creation affordance appears on a phone screen: when FloatingGlobalAdd owns creation on a route, ResourceToolbar sets mobilePrimary=\"fab-owns-it\" so FloatingActions omits the duplicate plus button"
    - "Only page-level ResourceToolbar (variant=\"page\") mounts FloatingActions; card-level toolbars keep inline buttons so two floating capsules never stack"
    - "Main page content clears the fixed bottom dock (--console-dock-clearance) and optional floating add button (--projects-mobile-content-bottom-clearance), and reserves top-row clearance (--console-phone-bar-clearance) whenever a back button or floating capsule marker is present"
---

## Responsibility

Below `48rem` (`md` in Tailwind), 876 Projects switches from the desktop sidebar and wide data grids to Console's native-style phone patterns defined in `src/design-system/theme/phone.css`, `src/design-system/layout/` and `src/components/shell/mobile-dock.tsx`.

Use these patterns so every screen works comfortably at 375px with zero horizontal page overflow, predictable thumb reach and native-like top and bottom chrome.

### Responsive breakpoint (`48rem` / `md`)

- `src/design-system/theme/tokens.css` defines phone values in `:root` (system sans font, `30px` bold `text-title`, `40px` controls, `16px` page gutters, `52px` list rows) and switches to desktop values inside `@media (min-width: 48rem)`.
- `src/design-system/theme/phone.css` scopes phone shell clearance, search input fill and table collapse to `@media (max-width: 47.99rem)`.
- Feature components align their phone/desktop split to `md:hidden` and `hidden md:block` (or `max-md:*`).

## Public surface

### Floating bottom dock (`MobileDock`)

`src/components/shell/mobile-dock.tsx` renders one fixed translucent bottom bar (`.ds-dock-bar`, `md:hidden`) across every screen:

- **Primary tabs (`.ds-dock`)**: `splitDockEntries()` selects up to four permission-filtered destinations in priority order (`Home`, `My Work`, `Projects`, `Issues`) with short labels (`dockLabel()`, max 9 characters so labels never clip at 375px), plus a fifth `More` tab showing combined notification and triage waiting badges (`.ds-dock-badge`).
- **Round Search button (`.ds-dock-search`)**: sits beside the dock pill and opens `PhoneSearch` (`src/components/shell/phone-search.tsx`) covering destinations, reachable settings entries, triage shortcuts and quick create actions.
- **More bottom sheet (`BottomSheet`)**: swipeable drawer (`.ds-bottom-sheet`) listing remaining navigation groups with plain `48px` `.ds-nav-item` rows, Activity links (`Triage`, `Notifications`) and an Account row opening the full-height `AccountSheet` (`.ds-account-header` accent fade, theme/org/app switchers).
- **Floating global add (`FloatingGlobalAdd`)**: when `uiFeatures.globalAdd` is enabled, `src/components/shell/shell.tsx` marks `data-has-fab="true"` so `src/app/globals.css` adds `--projects-mobile-content-bottom-clearance` above the dock.

### Top bar: back button, collapsing title and action capsule

| Pattern | Component & class | Behaviour |
| --- | --- | --- |
| Round back button | `PageBack` (`src/design-system/layout/page.tsx`) or `MobileDock` context back (`.ds-back`) | Translucent 44px circle fixed top-left on pushed screens (`phoneBackTarget()` resolves `/settings`, detail records and nested routes). When a page renders `PageBack` (`data-slot="page-back"`), CSS automatically hides `MobileDock`'s `data-slot="context-back"`. |
| Collapsing title bar | `PhoneTitleBar` (`src/design-system/layout/phone-title-bar.tsx`, `.ds-titlebar`) | Watches the first visible `<h1>` inside `[data-console-main]` via `IntersectionObserver` and `MutationObserver`. Once the large title scrolls past the top bar, a centred `17px` translucent title bar fades in. Add `data-phone-collapse="off"` on an `<h1>` (such as Home) to keep it disabled. |
| Top-right action capsule | `FloatingActions` (`src/design-system/layout/floating-actions.tsx`, `.ds-capsule`) | Portals a translucent pill (`primary` icon + `...` `DropdownMenu`, or a single 48px circle when only one is supplied) onto `document.body` after hydration. An in-flow hidden `data-slot="floating-actions-marker"` reserves `--console-phone-bar-clearance` from the first server paint. |

### Inset grouped lists (`GroupedList`)

`src/design-system/navigation/grouped-list.tsx` renders rounded card groups (`.ds-grouped`) with `52px` touch rows on phone (`--console-list-row`), inset hairlines that start past leading `DestinationIcon` tiles (`data-has-icon`), trailing values or switches, drill-in chevrons and centred destructive rows. Used by Settings navigation (`src/app/(app)/settings/`) and the phone Account sheet.

### Tables and grids on phone

- **`DataTable` (`src/design-system/data/data-table.tsx`)**: below `md`, both `variant="default"` and `variant="grid"` render `.ds-mrow` compact rows (lead title stretching a full-row tap target via `::after`, up to two muted `·`-separated meta values, trailing status/actions where status pills pass taps through to the row, and a trailing chevron for navigable rows). Assign column roles via `meta: { mobile: 'primary' | 'meta' | 'trailing' | 'hidden' }`; without `meta`, the first column is `primary`, `status`/`actions` are `trailing`, `select` is `hidden` and remaining columns feed `meta`. Inline group headers and `phoneFooterMetrics` render above and below the phone list.
- **Plain `Table` (`src/design-system/data/table.tsx` & `phone.css`)**: below `48rem`, `thead` hides, the first `<td>` becomes the `15px` block title and subsequent non-empty cells flow inline separated by `·`. Opt out only when a matrix must stay tabular by setting `data-phone="table"`.

### Horizontal chips, KPI strips and workspace fallbacks

- **Filter chip strips (`.ds-chip-row`)**: bleed to viewport edges (`margin-inline: calc(var(--console-page-pad-left) * -1)`) and scroll horizontally with hidden scrollbars.
- **Report and fleet KPI strips (`DashboardKpiStrip`)**: scroll horizontally with CSS scroll-snap (`max-md:flex max-md:snap-x max-md:overflow-x-auto`) while Console's `Dashboard` grid stacks tiles into a single auto-height column (`max-md:row-span-1`).
- **Agent timeline (`AgentTimeline`) and Fleet queue rota (`QueueRotaTimeline`)**: collapse horizontal desktop tracks into vertical per-lane/per-machine stacked lists below `md`.
- **Calendar (`CalendarTimeGrid`)**: Week and Month views switch below `md` to `PhoneDayCalendar` with a compact day-selector strip and a 1-column hourly Day grid.

## Dependencies

- `src/design-system/theme/phone.css` relies on `[data-console-main]` rendered by `AppShellMain` (`src/design-system/layout/app-shell.tsx`) and `data-slot="page-back"`, `data-slot="context-back"` and `data-slot="floating-actions-marker"` attributes for CSS `:has()` top-bar clearance.
- `FloatingActions` uses `createPortal(..., document.body)` so container queries (`@container`) and transforms on parent wrappers never break `position: fixed` placement.
- `src/app/globals.css` coordinates `--projects-mobile-fab-*` clearance above `--console-dock-bottom` + `--console-dock-height` and hides the desktop settings sibling column when `SettingsNav` renders its phone index (`data-settings-view="index"`).

## Invariants

- No screen relies on horizontal page scroll on phone (`[data-console-main]` enforces `overflow-x: hidden` below `48rem`); wide strips (`.ds-chip-row`, `DashboardKpiStrip`) scroll inside their own overflow container.
- `ResourceToolbar` renders `FloatingActions` only when `variant="page"`, and omits the capsule primary button when `mobilePrimary="fab-owns-it"` so the floating global add button and top-right capsule never duplicate the same action.
- Tap highlight flashes are disabled on `[data-console-ds]` elements (`-webkit-tap-highlight-color: transparent`) and motion respects `@media (prefers-reduced-motion: reduce)`.
