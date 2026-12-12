---
unitKey: "ui-surface:./reports/dashboards"
kind: "ui-surface"
project: "PROJ"
title: "Report and fleet usage dashboards"
sidebarLabel: "Report dashboards"
summary: "Monitor project health, work, time, workload, budgets, AI delivery, fleet machines and account quotas using Console KPI strips, trends and ranked tiles."
confidence: "observed"
sources:
  - path: "src/app/(app)/reports/page.tsx"
  - path: "src/app/(app)/reports/ai-delivery/page.tsx"
  - path: "src/app/(app)/fleet/page.tsx"
  - path: "src/app/(app)/fleet/usage/page.tsx"
  - path: "src/features/reports/dashboard-metrics.ts"
  - path: "src/features/reports/components/dashboard-kpi-strip.tsx"
  - path: "src/features/reports/components/tabbed-trend-tile.tsx"
  - path: "src/features/reports/components/tabbed-ranked-list-tile.tsx"
  - path: "src/features/reports/components/ai-delivery-cost-data.tsx"
  - path: "src/features/fleet/fleet-page.tsx"
  - path: "src/features/fleet/usage-page.tsx"
fields:
  sidebarLabel: "Report dashboards"
  purpose: "Presents delivery, work, time, workload, budget and fleet metrics on consistent Console dashboard grids with real previous-period comparisons, interactive trend charts and ranked breakdown tiles. Every chart and comparison pill reflects stored Projects or fleet records without synthetic series."
  route: "/reports, /reports/{work,time,workload,budget-variance,delivery,deployed,ai-delivery,runs}, /fleet and /fleet/usage (src/app/(app)/reports/*, src/app/(app)/fleet/*)"
  audience:
    - "Organization members with access to Projects reporting modules"
    - "Operators monitoring enrolled fleet machines and AI provider account quotas"
  regions:
    - name: "Report navigation and toolbar"
      shows: "Desktop Reports breadcrumb or phone back button, scrollable report pill links, single toolbar row carrying filters, raised period switcher and CSV export button, plus removable active filter chips."
    - name: "KPI strip"
      shows: "Hairline-divided horizontal strip of up to five key figures displaying real previous-period percentage delta pills on period-scoped reports and scrolling horizontally on phone."
    - name: "Dashboard chart and ranked tiles"
      shows: "Responsive tile grid pairing tabbed Trend column charts (hover tooltips, hatched active buckets, previous-period dashed comparison line) with tabbed RankedList share-bar tiles and proportion donuts."
    - name: "Detail tables and fleet cards"
      shows: "Underlying breakdown tables on reports and per-machine or per-account live cards with inline usage meters, sparklines, freshness badges and reset countdowns on Fleet."
  actions:
    - control: "Period navigation control"
      does: "Steps across reporting windows and automatically fetches the matching equal-length previous period for delta calculations."
      feature: "ui-surface:./reports/dashboards"
    - control: "Trend series and ranked-list header tabs"
      does: "Switches the metric series inside a chart tile or switches breakdown dimensions inside a ranked list without reloading the page."
      feature: "ui-surface:./reports/dashboards"
    - control: "Filter menu and active chips"
      does: "Scopes reports by project, unit, edition, date range or grouping, and filters Fleet Machines by state or role and Fleet Usage by provider."
      feature: "ui-surface:./reports/dashboards"
    - control: "CSV export button"
      does: "Downloads the filtered report dataset as CSV while preserving active query parameters."
      feature: "ui-surface:./reports/dashboards"
  states:
    - state: "Period-scoped reports with previous data"
      shows: "KPI strip displays green or pink delta pills computed strictly against the equal-length previous period; if the previous-period request fails, figures stay visible without deltas."
    - state: "Snapshot reports and fleet live views"
      shows: "Omits previous-period delta pills where no historical comparison window exists, and polls live snapshots on Fleet Machines and Fleet Usage."
    - state: "Reports without time-series buckets"
      shows: "Omits trend tiles on health, work, time, workload and budget-variance reports rather than synthesizing daily buckets from period totals."
    - state: "Phone viewport"
      shows: "KPI strips scroll horizontally with snap points while dashboard tiles and fleet machine or account cards stack into a single auto-height column."
---

## What it is for

The Reports section and the Fleet Machines and Fleet Usage dashboards organize analytical metrics onto one visual grammar: a single control toolbar at the top, a dense hairline-divided KPI strip, full-width or two-column Console chart and ranked-list tiles, and detailed records underneath.

Every percentage delta, trend column and ranked bar reads directly from existing Projects report, usage or fleet endpoints. Where an endpoint returns snapshot totals rather than time-bucketed history, the dashboard omits the trend chart instead of inventing synthetic buckets.

## Layout

### Header, navigation and filters

- **Report routes**: display a desktop `Reports / <Page>` breadcrumb (preserving the active period) that switches to a phone back button below `48rem`, a horizontally scrollable report pill bar, and one toolbar holding filters, the raised period navigation control and the CSV export link, with removable active filter chips directly below.
- **Fleet routes**: share a clean page header and section tabs (`Machines`, `Queue`, `Usage`) above live-polled KPI strips, filter menus and dashboard grids.

### KPI strip with real period deltas

A bordered panel holds up to five tabular KPIs divided by vertical hairlines on desktop and scrolling horizontally with snap points on phone. Period-scoped reports (`work`, `time`, `workload`, `budget-variance`, `delivery`, `ai-delivery`) load the equal-length prior window in parallel so each metric shows a real upward or downward delta pill. Snapshot views (`health`, `deployed`, `fleet`, `fleet/usage`) omit delta pills.

### Trend charts and ranked-list tiles

| Screen | Trend chart series | Tabbed ranked lists and charts |
| --- | --- | --- |
| `/reports` (Health) | Omitted (snapshot totals only) | `Progress` / `Budget used`, `Open items` / `Overdue` by project, plus work breakdowns by state, type and assignee |
| `/reports/time` | Omitted (period totals only) | `Total` / `Billable` / `Non-billable` ranked groups plus a billable-split proportion donut |
| `/reports/workload` | Omitted (period totals only) | `Logged` / `Planned` / `Capacity` hours and `Utilisation` / `Assigned open items` by member |
| `/reports/budget-variance` | Omitted (period totals only) | `Actual cost` / `Budget` by project (multi-currency safe) and hours by project |
| `/reports/delivery` | `Succeeded deploys` / `Failed / regressed` weekly series with previous-period line | Weekly volume (`Succeeded deploys` / `Failures`) and metric samples |
| `/reports/deployed` | Real deployment timestamps bucketed by day or week | Breakdowns by `Projects`, `Editions` and `Environments` |
| `/reports/ai-delivery` | Independently streamed **Daily AI usage** (`Tokens` / `Estimated cost`) | Cost and tokens by project, `Models` / `Model cost` / `Harnesses`, orchestrators and `Executions` / `Runs` / `Completed` lists |
| `/fleet` (Machines) | Aggregated daily heavy-work waits (`waitMinutes` / `exit75Count`) | `Workers` / `Memory` / `Disk` by machine plus filterable per-machine cards |
| `/fleet/usage` | Recorded account window usage history | `Tightest usage (% used)` / `By provider` plus filterable per-account quota cards with inline meters, sparklines and reset countdowns |

## Actions

- **Change reporting period**: step backward or forward with the period control; links across breadcrumbs and report pills preserve the active period.
- **Switch chart or list tabs**: toggle series inside a Trend tile (such as `Tokens` vs `Estimated cost`) or switch ranked breakdown tabs inline inside a tile header.
- **Filter datasets**: open the single `Filter` menu to narrow reports by project, unit, edition, date range or grouping, or filter Fleet Machines by state and role and Fleet Usage by provider. Remove active filters from the chip strip below the toolbar.
- **Export**: select `Export` on report routes to download a CSV matching the active filters and period.

## States

- **Graceful prior-period fallback**: if a previous-period comparison fetch fails, the primary KPI figures and breakdown tables continue to render with deltas omitted.
- **Streaming cost analytics**: AI delivery cost and token dashboards stream inside an independent Suspense boundary so core delivery attribution renders immediately while usage aggregation loads.
- **Freshness and threshold tones on Fleet Usage**: inline quota meters shift tone at high utilization (blue below 75%, amber from 75%, pink from 90%), and account freshness badges distinguish `fresh`, `aging`, `stale` and `none` readings.
- **Accessibility**: every Console `Trend`, `RankedList` and `DonutLegend` renders an accompanying visually hidden table for screen readers.

## How it's built

### Shared dashboard building blocks

| File | Responsibility |
| --- | --- |
| `src/features/reports/dashboard-metrics.ts` | Pure mappers turning report and fleet contracts into Console `MetricResultOk` objects (`buildCountRankedMetric`, `buildDurationRankedMetric`, `buildPercentRankedMetric`, `buildMoneyRankedMetric`, `buildTrendMetric`), plus `previousPeriodOf`, `computeDelta`, `toUsageSummaryRange` (clamped to 365 days) and `bucketTimestampsByPeriod` |
| `src/features/reports/components/dashboard-kpi-strip.tsx` | `DashboardKpiStrip`: hairline-divided Console `Stat` and `DeltaPill` panel with phone scroll-snap (`max-md:overflow-x-auto`) |
| `src/features/reports/components/tabbed-trend-tile.tsx` | `TabbedTrendTile`: `DashboardTile` + Console `Trend` (`HatchColumns` + hover tooltip + `<SrTable>`) with `.ds-segmented` inline series switcher and `pt-8` tooltip headroom |
| `src/features/reports/components/tabbed-ranked-list-tile.tsx` | `TabbedRankedListTile`: inline header tabs + Console `RankedList` (`.ds-meter` share bars, default `limit={5}`, serializable `rowHrefs` safe across the RSC boundary) |
| `src/features/reports/components/report-breadcrumb.tsx`, `report-period-nav.tsx`, `csv-export-link.tsx`, `report-links.tsx` | Desktop breadcrumb / phone `PageBack`, raised period control, Console outline export link and scrollable pill bar |
| `src/features/reports/components/ai-delivery-cost-data.tsx` | Independently streamed `AiDeliveryCostDashboardData` calling `projects.delivery.usage.summary` (`groupBy: 'day'`, current and previous periods) |

### Design-system and Fleet integration

- Report and Fleet grids compose `Dashboard` (`src/design-system/data/dashboard.tsx`), `DashboardTile` (`src/design-system/data/dashboard-tile.tsx`), `defineTile` / `resolveDashboard` (`src/lib/dashboards/layout.ts`), `Trend`, `RankedList` and `DonutLegend` (`src/design-system/data/dashboard-charts/`).
- `src/features/fleet/fleet-page.tsx` and `src/features/fleet/usage-page.tsx` keep live polling via `useLiveSnapshot` on `fetchFleet` and `fetchBoard`, pairing `Dashboard` tiles with `MachineCard`, `AccountsStrip` and per-account cards styled with `.ds-meter` and `divide-divider`.
- `src/app/(app)/reports/*` preserves every `requireAppAccess` permission guard and independent `<Suspense>` boundary.
