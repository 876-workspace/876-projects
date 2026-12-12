---
unitKey: "module:./design-system/catalog"
kind: "module"
project: "PROJ"
title: "Design system catalog and Console sync"
sidebarLabel: "Catalog and sync"
summary: "Complete directory of Projects design-system components by folder, Projects pattern helpers, and how changes sync from Console."
confidence: "observed"
sources:
  - path: "src/design-system/theme/tokens.css"
  - path: "src/design-system/primitives/button.tsx"
  - path: "src/design-system/primitives/badge.tsx"
  - path: "src/design-system/forms/input.tsx"
  - path: "src/design-system/overlays/dialog.tsx"
  - path: "src/design-system/data/data-table.tsx"
  - path: "src/design-system/data/resource-toolbar.tsx"
  - path: "src/design-system/data/dashboard.tsx"
  - path: "src/design-system/layout/app-shell.tsx"
  - path: "src/design-system/navigation/destinations.ts"
  - path: "src/components/patterns/list-filter-menu.tsx"
  - path: "src/components/shell/shell.tsx"
  - path: "src/components/shell/sidebar.tsx"
fields:
  sidebarLabel: "Catalog and sync"
  purpose: "Catalogs every design-system component folder in src/design-system/, Projects-specific patterns in src/components/patterns/ and shell composition in src/components/shell/, and defines how upstream Console design-system updates are copied into Projects without drift."
  entryPoints:
    - "src/design-system/theme/tokens.css"
    - "src/design-system/primitives/button.tsx"
    - "src/design-system/forms/input.tsx"
    - "src/design-system/overlays/dialog.tsx"
    - "src/design-system/data/data-table.tsx"
    - "src/design-system/data/resource-toolbar.tsx"
    - "src/design-system/data/dashboard.tsx"
    - "src/design-system/layout/app-shell.tsx"
    - "src/design-system/navigation/destinations.ts"
    - "src/components/patterns/list-filter-menu.tsx"
    - "src/components/shell/shell.tsx"
  dependencies:
    - "@/lib/utils (replaces @876/core/utils)"
    - "@/components/ui/icons (replaces @876/ui/icons)"
    - "@/components/ui/components/theme (replaces @876/ui/theme)"
    - "@/components/ui/dashboard/{spans,charts/model,charts/sr-table} and @/lib/{dashboards/layout,metrics/result,metrics/definition,personalization/views,personalization/react,reports/periods,data-protection/copy,client/view-preferences}"
    - "@base-ui/react, @tanstack/react-table, class-variance-authority, cmdk, sonner"
  exports:
    - "theme/: tokens.css, tokens.json, theme.css, bridge.css, components.css, phone.css, sidebar.css"
    - "primitives/: avatar, badge, button, customer-avatar, delta-pill, filter-chip, icon-tile, org-avatar, separator, tone"
    - "forms/: checkbox, form-row, inline-search-input, input, label, native-select, radio-group, select, switch, textarea"
    - "overlays/: alert-dialog, command, dialog, dropdown-menu, popover, sheet, sonner, tooltip"
    - "data/: accordion, callout, card, dashboard, dashboard-tile, dashboard-charts/*, data-table*, detail-card, empty, fact-row, hatch-bar, insight-card, list-detail-section, list-pane, list-row, list-view-switcher, masked-value, resource-toolbar, route-tabs, segmented-control, skeleton, stat, table, table-density, use-view-preference, view-heading"
    - "layout/: app-error, app-shell, floating-actions, list-detail-shell, page, phone-title-bar, segment-error, sidebar-cookie"
    - "navigation/: destination-icon, destinations, grouped-list"
  invariants:
    - "Console (apps/console/src/design-system/ and apps/console/DESIGN.md) is the upstream source of truth; Projects keeps a file-for-file copy in src/design-system/ with identical folder names, file names and exports"
    - "Zero projects-* wrapper files or compatibility layers exist under src/design-system/; domain-specific helpers live in src/components/patterns/ or src/features/ without a projects- prefix"
    - "Link-styled actions render Next.js Link with buttonVariants(...) rather than wrapping a Link inside Base UI Button so anchor semantics stay role=\"link\""
    - "Two Console modules (primitives/data-level-badge.tsx and overlays/step-up-dialog.tsx) remain excluded because Projects does not ship @876/data-protection step-up policy flows"
---

## Responsibility

`src/design-system/` is Projects' full copy of Console's design system. Every screen in Projects imports directly from `src/design-system/` without `projects-*` compatibility wrappers.

Use this catalog to find the right building block before writing custom UI:

- **`src/design-system/`**: reusable theme tokens, primitives, forms, overlays, data displays, charts, layout shells and navigation lists mirrored from Console.
- **`src/components/patterns/`**: Projects-specific cross-feature helpers that have no Console counterpart (filter menus, density controls, detail heroes, section stacks, entity chips, work-item rows and the `Cmd+K` command registry), named without a `projects-` prefix.
- **`src/components/shell/`**: Projects' workspace chrome (`Shell`, `Sidebar`, `MobileDock`, `AccountSheet`, `PhoneSearch`, `FloatingGlobalAdd`) composed on top of Console's `AppShell`, `sidebar-cookie` and `navigation/destinations`.

### Upstream ownership and sync model

Console (`876` monorepo, `apps/console/src/design-system/` and `apps/console/DESIGN.md`, baseline commit `51596fa5e`) is the canonical source of truth. Because Projects lives in a standalone repository and cannot import monorepo source directly, Projects owns a file-for-file copy under `src/design-system/` with matching folder paths, file names and exported symbols. Keeping paths and exports identical makes diffing and syncing upstream Console changes mechanical until a shared package replaces the copy.

## Public surface

### `src/design-system/theme/`

| File | Exports / role |
| --- | --- |
| `tokens.css` | Runtime `--console-*` CSS variables for light, desktop (`48rem`) and `.dark` |
| `tokens.json` | Machine-readable token catalog verified against `tokens.css` and rendered on `/design` |
| `theme.css` | Tailwind v4 `@theme inline` utility bindings |
| `bridge.css` | Maps shared `--background` / `--876-*` variables and non-`[data-console-ds]` slots onto `--console-*` |
| `components.css` | `.ds-*` recipes for tones, `.ds-hatch`, `.ds-meter`, `.ds-insight`, `.ds-nav-item`, `.ds-table`, `.ds-card`, `.ds-status`, `.ds-segmented` |
| `phone.css` | Phone dock, round back button, collapsing title bar, action capsule, chip row, grouped list dividers and `.ds-mrow` / `Table` collapse rules |
| `sidebar.css` | Desktop (`48rem`) sidebar row width, padding, 16px icons and active shadow calibration |

### `src/design-system/primitives/`

| File | Key exports | When to use |
| --- | --- | --- |
| `avatar.tsx` | `Avatar`, `AvatarImage`, `AvatarFallback`, `AvatarGroup`, `AvatarGroupCount`, `AvatarBadge` | User avatars and overlapping attendee stacks |
| `badge.tsx` | `Badge`, `badgeVariants`, `BadgeLook` | Status pills (`variant="pill"`), dense dots (`dot`), outlined pills (`outline`) and link badges (`link`) |
| `button.tsx` | `Button`, `buttonVariants` | Charcoal primary (`default`), `secondary`, `outline`, `ghost`, `destructive`, `link`; use `buttonVariants` on Next.js `Link` for links |
| `customer-avatar.tsx` | `CustomerAvatar` | Deterministic toned initials avatar for people/customers |
| `delta-pill.tsx` | `DeltaPill` | Up/down change pill for real previous-period KPI comparisons |
| `filter-chip.tsx` | `FilterChip` | Interactive `<button>` filter pill |
| `icon-tile.tsx` | `IconTile`, `iconTileVariants` | Toned soft or solid square icon container |
| `org-avatar.tsx` | `OrgAvatar` | Toned organization avatar tile |
| `separator.tsx` | `Separator` | Horizontal or vertical hairline divider |
| `tone.ts` | `TONES`, `TONE_ALIASES`, `CHART_TONES`, `resolveTone`, `chartTone` | Tone constants and categorical chart tone indexing |

### `src/design-system/forms/`

| File | Key exports | When to use |
| --- | --- | --- |
| `checkbox.tsx` | `Checkbox` | Multi-select checkboxes on grids, tables and forms |
| `form-row.tsx` | `FormRow`, `FormRowGroup` | Labelled field layout and grouped form rows |
| `inline-search-input.tsx` | `InlineSearchInput`, `InlineSearchInputPlaceholder` | Search input sized for `ResourceToolbar` |
| `input.tsx` | `Input` | Raised (`bg-raised`) single-line text field |
| `label.tsx` | `Label` | Form field label |
| `native-select.tsx` | `NativeSelect`, `NativeSelectOption`, `NativeSelectOptGroup` | Native `<select>` styled to Console control geometry |
| `radio-group.tsx` | `RadioGroup`, `RadioGroupItem` | Mutually exclusive choice list |
| `select.tsx` | `Select`, `SelectTrigger`, `SelectValue`, `SelectContent`, `SelectItem`, `SelectGroup`, `SelectLabel` | Custom popover select menu |
| `switch.tsx` | `Switch` | Accent-coloured binary toggle |
| `textarea.tsx` | `Textarea` | Raised multi-line text input |

### `src/design-system/overlays/`

| File | Key exports | When to use |
| --- | --- | --- |
| `alert-dialog.tsx` | `AlertDialog`, `AlertDialogContent`, `AlertDialogHeader`, `AlertDialogFooter`, `AlertDialogAction`, `AlertDialogCancel` | Destructive or irreversible confirmation modals |
| `command.tsx` | `Command`, `CommandDialog`, `CommandInput`, `CommandList`, `CommandGroup`, `CommandItem`, `CommandEmpty` | `cmdk`-backed searchable command lists |
| `dialog.tsx` | `Dialog`, `DialogTrigger`, `DialogContent`, `DialogHeader`, `DialogTitle`, `DialogDescription`, `DialogFooter` | Standard modal dialogs |
| `dropdown-menu.tsx` | `DropdownMenu`, `DropdownMenuTrigger`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuCheckboxItem`, `DropdownMenuRadioGroup`, `DropdownMenuSub` | Context menus, `ViewHeading` menus and toolbar action menus |
| `popover.tsx` | `Popover`, `PopoverTrigger`, `PopoverContent`, `PopoverHeader`, `PopoverTitle`, `PopoverDescription` | Filter menus, calendar event cards and queue block inspectors |
| `sheet.tsx` | `Sheet*`, `BottomSheet*` | Desktop slide-over drawers and swipeable phone bottom sheets |
| `sonner.tsx` | `Toaster`, `toast` | Root toast notifications mounted in `src/app/layout.tsx` |
| `tooltip.tsx` | `Tooltip`, `TooltipProvider`, `TooltipTrigger`, `TooltipContent` | Brief supplemental text on desktop icon buttons |

### `src/design-system/data/`

| File | Key exports | When to use |
| --- | --- | --- |
| `accordion.tsx` | `Accordion`, `AccordionItem`, `AccordionTrigger`, `AccordionContent` | Collapsible detail disclosures |
| `callout.tsx` | `Callout` | Toned notice banner (`info`, `warning`, `negative`, `positive`, `neutral`) |
| `card.tsx` | `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardAction`, `CardContent`, `CardFooter` | Standard `bg-panel` container with `rounded-card` and hairline border |
| `dashboard.tsx` | `Dashboard`, `DashboardGrid`, `DashboardGridItem` | Responsive notice, action and 160px-row tile grid |
| `dashboard-tile.tsx` | `DashboardTile`, `DashboardTileEmpty`, `DashboardTileSkeleton`, `DashboardTileUnavailable` | Tile chrome with title, period, header action and footer |
| `dashboard-charts/donut-legend.tsx` | `DonutLegend` | Proportion ring chart with aligned legend and `<SrTable>` |
| `dashboard-charts/grouped-bars.tsx` | `GroupedBars` | Multi-series vertical bar comparison |
| `dashboard-charts/hatch-columns.tsx` | `HatchColumns` | Column bars with hatched current/estimated bucket and hover tooltip |
| `dashboard-charts/headline.tsx` | `Headline` | Single-figure KPI tile body |
| `dashboard-charts/ranked-list.tsx` | `RankedList` | Ranked rows with `.ds-meter` share bars and optional row links |
| `dashboard-charts/segmented-bar.tsx` | `SegmentedBar` | Stacked horizontal proportional bar |
| `dashboard-charts/trend.tsx` | `Trend` | Time-series column chart on `HatchColumns` with previous-period dashed line |
| `data-table.tsx` | `DataTable`, `DataTableGroup`, `DataTableColumnMeta` | TanStack table with `variant="default"` (hairline lifted rows) or `variant="grid"` (dense spreadsheet), plus phone `.ds-mrow` fallback |
| `data-table-column-header.tsx` | `DataTableColumnHeader` | Sortable column header with optional icon and alignment |
| `data-table-pagination.tsx` | `DataTablePagination`, `DataTableLimit` | Cursor/page navigation and page-size selector |
| `data-table-skeleton.tsx` | `DataTableSkeleton` | Typed column skeleton matching desktop table and phone rows |
| `data-cards-skeleton.tsx`, `data-list-skeleton.tsx`, `skeleton.tsx` | `DataCardsSkeleton`, `DataListSkeleton`, `Skeleton` | Card, list and inline loading placeholders |
| `detail-card.tsx` | `DetailCard`, `DetailCardHeader`, `DetailCardTabs`, `DetailCardRouteTabs`, `DetailCardFacts`, `DetailCardBody`, `DetailCardFooter`, `DetailCardIdBar` | Record detail surface for standalone pages and split panes |
| `empty.tsx` | `Empty`, `EmptyHeader`, `EmptyMedia`, `EmptyTitle`, `EmptyDescription`, `EmptyContent` | Standard zero-result and empty-state block |
| `fact-row.tsx` | `FactList`, `FactRow` | Key-value metadata rows separated by hairlines |
| `hatch-bar.tsx` | `HatchBar` | Accessible `role="meter"` bar with `.ds-hatch` fill and optional target tick |
| `insight-card.tsx` | `InsightCard` | Gradient `.ds-insight` callout (at most one per page) |
| `list-detail-section.tsx` | `ListDetailSection` | Paired list and record-detail container |
| `list-pane.tsx` | `ListPane`, `ListPaneHeader`, `ListPaneBody`, `ListPaneEmpty`, `ListPaneItem` | Narrow selectable record list beside a detail pane |
| `list-row.tsx` | `ListRow`, `ListRowGroup` | Bordered hairline list rows |
| `list-view-switcher.tsx` | `ListViewSwitcher`, `useStoredListView`, `ListViewPreferenceProvider`, `useListViewPreferenceContext` | List/grid view switcher backed by URL params or stored view preferences |
| `masked-value.tsx` | `MaskedValue`, `REVEAL_VISIBLE_MS` | Temporarily revealable sensitive display string |
| `resource-toolbar.tsx` | `ResourceToolbar` | Single-row list/page header with `ViewHeading`, search, controls, primary button, `...` menu, phone `FloatingActions` and active filter row |
| `route-tabs.tsx` | `RouteTabs`, `isRouteTabActive` | Route-linked horizontal tab strip |
| `segmented-control.tsx` | `SegmentedControl` | Raised-segment `.ds-segmented` control |
| `stat.tsx` | `Stat` | Label, tabular stat value, optional `DeltaPill` and hint |
| `table.tsx` | `Table*` | Plain semantic `.ds-table` primitives with phone row collapse |
| `table-density.ts`, `use-view-preference.ts` | `densityFromPreference`, `densityResource`, `useViewPreference` | Comfortable/compact row density and user view-preference storage |
| `view-heading.tsx` | `ViewHeading`, `viewLabel` | Interactive page-title dropdown for default and saved views |

### `src/design-system/layout/` and `src/design-system/navigation/`

| File | Key exports | When to use |
| --- | --- | --- |
| `layout/app-shell.tsx` | `AppShell`, `AppShellSidebarArea`, `AppShellContent`, `AppShellBody`, `AppShellMain` | Full-viewport `bg-frame` shell and sidebar cookie state |
| `layout/page.tsx` | `Page`, `PageHeader`, `PageTitle`, `PageDescription`, `PageBack` | Routed page vertical stack, header row, `<h1>` title and phone back button |
| `layout/floating-actions.tsx` | `FloatingActions`, `ACTION_ICONS` | Phone top-right translucent primary + `...` capsule portaled to `document.body` |
| `layout/list-detail-shell.tsx` | `ListDetailShell`, `useDetailSegments`, `usePathDetailSegments`, `useListDetailRoute` | Master-detail split route layout |
| `layout/phone-title-bar.tsx` | `PhoneTitleBar` | Scroll-collapsing phone header watching the first visible `<h1>` |
| `layout/app-error.tsx`, `layout/segment-error.tsx` | `AppError`, `SegmentError` | Root and route-segment error boundaries |
| `layout/sidebar-cookie.ts` | `CONSOLE_SIDEBAR_COOKIE`, `CONSOLE_SIDEBAR_COOKIE_MAX_AGE` | Shared cookie constants for desktop sidebar collapse state |
| `navigation/destinations.ts` | `DESTINATIONS`, `destinationFor`, `hasDestination` | Icon and tone registry for every Projects navigation, settings and account destination |
| `navigation/destination-icon.tsx` | `DestinationIcon` | Solid toned icon tile for settings and account lists |
| `navigation/grouped-list.tsx` | `GroupedList`, `GroupedListSection`, `GroupedListRow` | iOS-style inset grouped navigation and settings lists |

### Projects patterns and shell helpers

Projects-only UI helpers live outside `src/design-system/`:

- **`src/components/patterns/`**: `list-filter-menu.tsx` (`ListFilterMenu`, `UrlFilterMenu`, `UrlSearchControl`, `ListMenuButton`, `FilterField`, `ActiveFilterChips`), `filter-chips.ts`, `filter-href.ts`, `density-control.tsx`, `record-table-row.tsx`, `detail/detail-hero.tsx`, `rail-section.tsx`, `section.tsx`, `entity-chip.tsx`, `command-menu.tsx`, `work-item-icon.tsx`, `work-item-row.tsx`.
- **`src/components/shell/`**: `shell.tsx`, `sidebar.tsx`, `mobile-dock.tsx`, `account-sheet.tsx`, `bottom-sheet.tsx`, `global-add.tsx`, `phone-search.tsx`, `nav-active.ts`, `nav-icons.tsx`, `shell-chrome.tsx`, `theme-toggle.tsx`, `hosted-navigation.ts`, `primary-action.ts`.

## Dependencies

### Import mapping from Console to Projects

When copying files from `apps/console/src/design-system/` in the `876` monorepo into `src/design-system/`, rewrite monorepo package specifiers to Projects' local equivalents:

| Console monorepo import | Projects local import |
| --- | --- |
| `@876/core/utils` | `@/lib/utils` |
| `@876/ui/icons` | `@/components/ui/icons` |
| `@876/ui/theme` | `@/components/ui/components/theme` |
| `@876/ui/dashboard/charts/model` | `@/components/ui/dashboard/charts/model` |
| `@876/ui/dashboard/charts/sr-table` | `@/components/ui/dashboard/charts/sr-table` |
| `@876/ui/dashboard/spans` | `@/components/ui/dashboard/spans` |
| `@876/core/dashboards/layout` | `@/lib/dashboards/layout` |
| `@876/core/metrics/definition` | `@/lib/metrics/definition` |
| `@876/core/metrics/result` | `@/lib/metrics/result` |
| `@876/personalization/views` | `@/lib/personalization/views` |
| `@876/personalization/react` | `@/lib/personalization/react` |
| `@876/core/reports/periods` | `@/lib/reports/periods` |

### Omitted Console modules

Two Console files are intentionally omitted because Projects does not implement `@876/data-protection` step-up authentication flows:

- `primitives/data-level-badge.tsx`
- `overlays/step-up-dialog.tsx`

## Invariants

### How to copy a later change from Console

Follow these steps whenever `apps/console/src/design-system/` changes upstream:

1. Diff the changed files in `apps/console/src/design-system/` against the baseline commit (`51596fa5e` or the last synced Console commit).
2. Copy the updated files into the exact same relative paths under `src/design-system/`. Keep module names, props and exports identical.
3. Apply the monorepo-to-Projects import mapping table above; never add a `projects-*` wrapper or re-export shim.
4. If Console updates `tokens.css`, copy the matching `tokens.json`, `theme.css` and `components.css` updates together, and update `src/app/(app)/design/page.tsx` specimens if components or variants changed.
5. Run verification checks before opening a pull request:

```bash
pnpm test:web src/design-system
grep -rE "design-system/[a-z]+/projects-" src
pnpm typecheck
pnpm lint
```

### Guardrails

- Zero files matching `src/design-system/*/projects-*` exist; domain wrappers live in `src/components/patterns/` or `src/features/`.
- Navigation links styled as buttons use `<Link href={...} className={buttonVariants(...)}>` instead of `<Button render={<Link ... />} nativeButton={false}>` so assistive technology preserves `role="link"`.
- `src/design-system/navigation/destinations.test.ts` verifies every navigation entry has an explicit icon and tone in `DESTINATIONS`.
