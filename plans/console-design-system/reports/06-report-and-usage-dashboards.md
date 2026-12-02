# Report and fleet usage dashboards report

Phase 6 of `plans/console-design-system` (Issue PROJ-242, branch `feat/console-design-system`).

Status: **completed** (ready for orchestrator review, host-level typecheck, and Playwright screenshots).

## Summary / Outcome

Redesigned the report pages (`src/app/(app)/reports/*`), Fleet Machines (`src/app/(app)/fleet`), and Fleet Usage (`src/app/(app)/fleet/usage`) after reference frame `f09.png` strictly on Console tokens and `src/design-system/` modules (`Dashboard`, `DashboardTile`, `Stat`, `Trend`, `RankedList`, `DonutLegend`, `DeltaPill`, `ResourceToolbar`, `Card`, `PageBack`), using only real data already returned by the Projects API (decision D03) and zero edits to `apps/api`, `sdk`, or `src/design-system/`.

Key capabilities delivered:
1. **Title row, breadcrumb, period control, export, and removable filter chips:** Added `ReportBreadcrumb` (desktop `Reports / <Page>` trail preserving the period + phone `PageBack`), upgraded `ReportPeriodNav` into a Console raised toolbar control (`bg-raised border-line rounded-control`), upgraded `CsvExportLink` to Console outline button styling (`buttonVariants`), styled `ReportLinks` as a scrollable Console pill bar, and placed Filter + Period + Export inside each page's single `ResourceToolbar` with removable `ActiveFilterChips` underneath.
2. **KPI strip with real previous-period deltas only:** Added `DashboardKpiStrip` built on Console's `Stat` and `DeltaPill` inside a hairline-divided Console panel that scrolls horizontally on phone (`max-md:flex max-md:overflow-x-auto max-md:snap-x`) and divides into equal columns on desktop (`md:grid`). Period-scoped reports (`work`, `time`, `workload`, `budget-variance`, `delivery`, `ai-delivery`) fetch the equal-length previous period in parallel (degrading gracefully on failure) so deltas appear only where real previous-period numbers exist; snapshot views (`health`, `deployed`, `fleet`, `fleet/usage`) omit deltas per D03.
3. **Console `Trend` charts with tooltips:** Added `TabbedTrendTile` wrapping Console's `Trend` (`HatchColumns` with hover tooltip, hatched current bucket, previous-period dashed line where available, and `<SrTable>`):
   - `/reports/delivery`: Replaced the raw Recharts `<BarChart>` with Console `Trend` (`Succeeded deploys` | `Failed / regressed` series from `report.weeklySeries` + previous-period comparison line).
   - `/reports/ai-delivery`: Added independently streamed `AiDeliveryCostDashboardData` calling existing `projects.delivery.usage.summary` (`groupBy: 'day'`, current + previous period clamped within 365 days) for **Daily AI usage** (`Tokens` | `Estimated cost`).
   - `/reports/deployed`: Bucketed real deployment timestamps (`finishedAt ?? startedAt`) into daily/weekly counts via Console `Trend`.
   - `/fleet`: Aggregated real `machine.heavyStats.daily` (`waitMinutes` | `exit75Count`) across enrolled machines via Console `Trend`.
   - `/fleet/usage`: Plotted real recorded `account.history` window series (`[observedAt, usedPercent]`) via Console `Trend`.
   - Reports whose API returns period totals without time buckets (`work`, `time`, `workload`, `budget-variance`, `health`) omit a trend chart per D03 and are listed under follow-up actions.
4. **Tabbed ranked lists with inline `.ds-meter` share bars:** Added `TabbedRankedListTile` built on Console's `DashboardTile` + `RankedList` (with serializable `rowHrefs` safe across the RSC boundary):
   - `/reports`: Progress / Budget used and Open items / Overdue by project, plus By state / By type / By assignee work breakdowns.
   - `/reports/time`: Total / Billable / Non-billable ranked groups + Console `DonutLegend` billable split.
   - `/reports/workload`: Logged / Planned / Capacity hours and Utilisation / Assigned open items by member.
   - `/reports/budget-variance`: Cost by project (Actual cost / Budget, multi-currency safe) and Hours by project.
   - `/reports/delivery`: Weekly volume (Succeeded deploys / Failures) and Metric samples.
   - `/reports/deployed`: Projects / Editions / Environments breakdowns.
   - `/reports/ai-delivery`: Cost & tokens by project (from `usage.summary`), Models / Model cost / Harnesses (from `usage.summary`), Orchestrators by model & harness, and Executions / Runs / Completed ranked lists per attribution dimension.
   - `/fleet`: Workers / Memory / Disk by machine (`TabbedRankedListTile`) plus state/role filter chips above the per-machine cards.
   - `/fleet/usage`: Tightest usage (% used) / By provider (`TabbedRankedListTile`), provider filter chips, and per-account cards with `.ds-meter` inline window usage bars and reset countdowns.
5. **Phone responsiveness:** `DashboardKpiStrip` scrolls horizontally with snap points below `md`; Console's `Dashboard` and the Fleet machine/account grids collapse to single-column stacked cards on phone.

## Work performed & how it works now

### Shared dashboard building blocks (`src/features/reports/`)
- `src/features/reports/dashboard-metrics.ts`: Pure helpers translating existing Projects report and fleet contracts into Console `MetricResultOk` payloads (`buildCountRankedMetric`, `buildDurationRankedMetric`, `buildPercentRankedMetric`, `buildMoneyRankedMetric`, `buildTrendMetric`), real previous-period range & delta calculation (`previousPeriodOf`, `computeDelta`), 365-day usage summary clamping (`toUsageSummaryRange`), and timestamp bucketing (`bucketTimestampsByPeriod`).
- `src/features/reports/components/dashboard-kpi-strip.tsx`: Console `Stat` + `DeltaPill` KPI strip with horizontal phone scroll (`max-md:overflow-x-auto`) and desktop hairline grid.
- `src/features/reports/components/tabbed-ranked-list-tile.tsx`: Client tile combining `f09.png`-style inline header tabs with Console's `RankedList` (`limit` defaulting to 5 so rows never clip inside 2-row `DashboardTile`s).
- `src/features/reports/components/tabbed-trend-tile.tsx`: Client tile wrapping Console's `DashboardTile` + `Trend` with `pt-8` tooltip headroom and optional inline series tabs.
- `src/features/reports/components/report-breadcrumb.tsx`: Desktop `Reports / <Page>` breadcrumb (preserving period) + phone `PageBack`.
- Upgraded `csv-export-link.tsx`, `report-period-nav.tsx`, and `report-links.tsx` onto Console tokens and button/control recipes while preserving all anchor/link contracts.

### Report routes & data loaders (`src/app/(app)/reports/*`, `src/features/reports/components/*`)
- Updated `reports/page.tsx`, `reports/work/page.tsx`, `reports/time/page.tsx`, `reports/workload/page.tsx`, `reports/budget-variance/page.tsx`, `reports/delivery/page.tsx`, `reports/deployed/page.tsx`, `reports/ai-delivery/page.tsx`, and `reports/runs/page.tsx` to place breadcrumb, filters, `ReportPeriodNav`, and `CsvExportLink` in the title row while preserving all `requireAppAccess` module/permission guards and independent `<Suspense>` boundaries.
- Upgraded `health-report-data.tsx`, `work-report-data.tsx`, `work-report-panel.tsx`, `time-report-data.tsx`, `workload-data.tsx`, `budget-variance-data.tsx`, `delivery-report-data.tsx`, `delivery-report-view.tsx`, `deployed-report-view.tsx`, `ai-delivery-filters.tsx`, and `ai-delivery-data.tsx` (also restoring `role="heading" aria-level={2}` on `Section` `CardTitle`s).
- Added `ai-delivery-cost-data.tsx` to stream daily token/cost trends and project/model/harness cost & token ranked lists from the existing `projects.delivery.usage.summary` endpoint.

### Fleet Machines & Usage (`src/app/(app)/fleet/*`, `src/features/fleet/*`)
- Kept existing server loaders (`fleet/page.tsx`, `fleet/usage/page.tsx`) and live polling (`useLiveSnapshot` on `fetchFleet` / `fetchBoard`).
- Simplified `fleet/layout.tsx` to Console `Page` + `PageHeader` (`PageTitle`) + `FleetTabs` without explanatory prose under the heading.
- Upgraded `fleet-page.tsx` (Machines) with KPI strip, `Daily heavy-work waits` `Trend`, `Workers / Memory / Disk` `RankedList`, state/role `ListFilterMenu` + `ActiveFilterChips`, and polished `MachineCard` / `AccountsStrip` onto Console `.ds-meter` and `divide-divider` tokens.
- Upgraded `usage-page.tsx` (Fleet Usage) with KPI strip, `Usage change history` `Trend`, `Tightest usage / By provider` `RankedList`, provider `ListFilterMenu` + `ActiveFilterChips`, and per-account cards with `.ds-meter` inline usage bars, sparklines, remaining percent, freshness, collector, and reset countdowns.

## Changed files

47 uncommitted files in `/root/wt/projects-design-system` (37 modified, 10 untracked including this report; zero commits, pushes, stashes, or branch switches; zero edits to `apps/api`, `sdk`, or `src/design-system/`):

- Modified (37):
  - `src/app/(app)/fleet/layout.tsx`
  - `src/app/(app)/reports/ai-delivery/page.test.tsx`
  - `src/app/(app)/reports/ai-delivery/page.tsx`
  - `src/app/(app)/reports/budget-variance/page.tsx`
  - `src/app/(app)/reports/delivery/page.tsx`
  - `src/app/(app)/reports/deployed/page.tsx`
  - `src/app/(app)/reports/page.tsx`
  - `src/app/(app)/reports/runs/page.test.tsx`
  - `src/app/(app)/reports/runs/page.tsx`
  - `src/app/(app)/reports/time/page.tsx`
  - `src/app/(app)/reports/work/page.tsx`
  - `src/app/(app)/reports/workload/page.tsx`
  - `src/features/fleet/accounts-strip.tsx`
  - `src/features/fleet/fleet-board-pages.test.tsx`
  - `src/features/fleet/fleet-page.tsx`
  - `src/features/fleet/machine-card.tsx`
  - `src/features/fleet/usage-page.tsx`
  - `src/features/reports/components/ai-delivery-data.tsx`
  - `src/features/reports/components/ai-delivery-filters.tsx`
  - `src/features/reports/components/budget-variance-data.test.tsx`
  - `src/features/reports/components/budget-variance-data.tsx`
  - `src/features/reports/components/csv-export-link.tsx`
  - `src/features/reports/components/delivery-report-data.tsx`
  - `src/features/reports/components/delivery-report-view.test.tsx`
  - `src/features/reports/components/delivery-report-view.tsx`
  - `src/features/reports/components/deployed-report-view.test.tsx`
  - `src/features/reports/components/deployed-report-view.tsx`
  - `src/features/reports/components/health-report-data.tsx`
  - `src/features/reports/components/report-links.tsx`
  - `src/features/reports/components/report-period-nav.tsx`
  - `src/features/reports/components/time-report-data.test.tsx`
  - `src/features/reports/components/time-report-data.tsx`
  - `src/features/reports/components/work-report-data.tsx`
  - `src/features/reports/components/work-report-panel.test.tsx`
  - `src/features/reports/components/work-report-panel.tsx`
  - `src/features/reports/components/workload-data.test.tsx`
  - `src/features/reports/components/workload-data.tsx`
- Added (10):
  - `plans/console-design-system/reports/06-report-and-usage-dashboards.md`
  - `src/features/reports/dashboard-metrics.ts`
  - `src/features/reports/dashboard-metrics.test.ts`
  - `src/features/reports/components/dashboard-kpi-strip.tsx`
  - `src/features/reports/components/tabbed-ranked-list-tile.tsx`
  - `src/features/reports/components/tabbed-trend-tile.tsx`
  - `src/features/reports/components/report-breadcrumb.tsx`
  - `src/features/reports/components/dashboard-components.test.tsx`
  - `src/features/reports/components/ai-delivery-cost-data.tsx`
  - `src/features/reports/components/ai-delivery-cost-data.test.tsx`

No Console modules needed to be copied from `/root/projects/876/apps/console/`; every needed Console module (`Dashboard`, `DashboardTile`, `Stat`, `Trend`, `RankedList`, `DonutLegend`, `DeltaPill`, `ResourceToolbar`, `Card`, `PageBack`) already existed in `src/design-system/`.

## Verification

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| Dashboard metrics unit tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/reports/dashboard-metrics.test.ts` | 1 file passed, 7/7 tests passed | observed |
| Shared dashboard component tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/reports/components/dashboard-components.test.tsx` | 1 file passed, 4/4 tests passed | observed |
| AI cost/token dashboard tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/reports/components/ai-delivery-cost-data.test.tsx` | 1 file passed, 2/2 tests passed | observed |
| CSV export link tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/reports/components/csv-export-link.test.tsx` | 1 file passed, 3/3 tests passed | observed |
| Report period nav tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/reports/components/report-period-nav.test.tsx` | 1 file passed, 5/5 tests passed | observed |
| Report links tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/reports/components/report-links.test.tsx` | 1 file passed, 4/4 tests passed | observed |
| Health report data tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/reports/components/health-report-data.test.tsx` | 1 file passed, 3/3 tests passed | observed |
| Project health table tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/reports/components/project-health-table.test.tsx` | 1 file passed, 10/10 tests passed | observed |
| Work report data tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/reports/components/work-report-data.test.tsx` | 1 file passed, 3/3 tests passed | observed |
| Work report panel tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/reports/components/work-report-panel.test.tsx` | 1 file passed, 8/8 tests passed | observed |
| Time report data tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/reports/components/time-report-data.test.tsx` | 1 file passed, 3/3 tests passed | observed |
| Time report table tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/reports/components/time-report-table.test.tsx` | 1 file passed, 6/6 tests passed | observed |
| Workload data tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/reports/components/workload-data.test.tsx` | 1 file passed, 3/3 tests passed | observed |
| Workload table tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/reports/components/workload-table.test.tsx` | 1 file passed, 7/7 tests passed | observed |
| Budget variance data tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/reports/components/budget-variance-data.test.tsx` | 1 file passed, 3/3 tests passed | observed |
| Budget variance table tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/reports/components/budget-variance-table.test.tsx` | 1 file passed, 8/8 tests passed | observed |
| Delivery report view tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/reports/components/delivery-report-view.test.tsx` | 1 file passed, 2/2 tests passed | observed |
| Deployed report view tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/reports/components/deployed-report-view.test.tsx` | 1 file passed, 1/1 test passed | observed |
| AI delivery data tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/reports/components/ai-delivery-data.test.tsx` | 1 file passed, 7/7 tests passed | observed |
| AI delivery filters tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/reports/components/ai-delivery-filters.test.tsx` | 1 file passed, 2/2 tests passed | observed |
| AI delivery route tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 "src/app/(app)/reports/ai-delivery/page.test.tsx"` | 1 file passed, 4/4 tests passed | observed |
| Run reports route tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 "src/app/(app)/reports/runs/page.test.tsx"` | 1 file passed, 2/2 tests passed | observed |
| Composed report guards | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 "src/app/(app)/reports/composed-guards.test.ts"` | 1 file passed, 2/2 tests passed | observed |
| Fleet Machines tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/fleet/fleet-page.test.tsx` | 1 file passed, 11/11 tests passed | observed |
| Fleet board & Usage tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/fleet/fleet-board-pages.test.tsx` | 1 file passed, 6/6 tests passed | observed |
| Fleet model tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/fleet/fleet-model.test.ts` | 1 file passed, 13/13 tests passed | observed |
| Fleet view-model tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/fleet/fleet-view-model.test.ts` | 1 file passed, 9/9 tests passed | observed |
| No raw colours guard | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/design-system/theme/no-raw-colours.test.ts` | 1 file passed, 20/20 tests passed (0 violations in `src/`) | observed |
| No legacy wrapper imports | `grep -rE "design-system/[a-z]+/projects-" src` | 0 matches | observed |
| Scoped ESLint (all 46 changed TS/TSX files) | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/eslint <46 changed files>` (3 batches: 12 + 15 + 19) | Exit 0 (0 errors, 0 warnings) | observed |
| Typecheck (`pnpm typecheck` / full `tsc`) | `pnpm typecheck` | Forbidden on this 3.7 GB RAM host per Brief constraint | not run |
| Full lint / full test suite | `pnpm lint`, `pnpm test` | Scoped ESLint and single-file Vitest run per Brief memory constraint | not run |
| Screenshots (`plans/console-design-system/reports/06-screenshots/`) | Playwright screenshots (light/dark, desktop/phone) | Requires `next dev` / `next build`, which are forbidden on this 3.7 GB RAM host | not run |
| Docs check | `projects_workflow` `docs.check` | Refused by 876 Projects MCP (`Supply project or set PROJECTS_PROJECT_ID`; with `project: "PROJ"`, `project is outside the authorized scope`). Phase 8 covers documentation | not run (876 MCP refusal) |

## Not done & follow-up actions

- **Host-level verification before commit:** Run `pnpm typecheck` and capture light/dark desktop and phone Playwright screenshots into `plans/console-design-system/reports/06-screenshots/` on a host with sufficient RAM.
- **API data gaps for trend charts (D03):** `GET /reports/work`, `GET /reports/time`, `GET /reports/workload`, `GET /reports/budget-variance`, and `GET /reports/health` currently return period totals/snapshots without time-series buckets. Per D03, no synthetic series were invented; add optional daily/weekly series arrays to those report endpoints if trend charts are wanted on those pages.
- **Fleet Usage API fields (parallel branch):** Per the Brief note, `planLabel` and reading age per account are being added on another branch and `apps/api` / `sdk` were not modified here. Once merged, `AccountCard` in `src/features/fleet/usage-page.tsx` can display `account.planLabel` in the card header alongside freshness/age.
- **Documentation:** Phase 8 (`08-documentation.md`) owns publishing 876 Projects documentation for the design system and redesigned report/fleet dashboard layouts.
