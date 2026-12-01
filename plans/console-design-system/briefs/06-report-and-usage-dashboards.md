# Report and fleet usage dashboards

Phase 6 of plans/console-design-system (PROJ-242). Depends on Phase 3.

## Objective

Redesign the report pages (`src/app/(app)/reports/*`), fleet Usage (`fleet/usage`) and the fleet Machines page (`fleet`) after frame `f09.png`, using Console's `Dashboard`, `Stat` and `dashboard-charts`.

Read `plans/console-design-system/research/video-layouts.md` and look at the frame named in the objective (in `research/frames/`) before designing. The video gives structure only; colour, type and charts follow Console DESIGN.md (decision D03).

## Scope

Those routes and `src/features/reports/` and `src/features/fleet/`.

## Requirements

1. Title row with breadcrumb, period control (reuse `ReportPeriodNav`) and Export (reuse `CsvExportLink`). Active filters shown as removable chips under it.
2. A KPI strip of the page's key figures, with deltas only where a previous period is available.
3. One trend chart per page with a tooltip, using Console's `trend` chart.
4. Ranked lists with inline bars and tabs (for example Runs by agent and model, cost by project, workers by machine), using Console's `ranked-list`.
5. Fleet Usage: one card per account with its usage and reset time; Machines: KPI strip plus a card per machine. Keep the existing data loaders.
6. Phone: KPI strip scrolls horizontally; cards stack.
7. Screenshots into `reports/06-screenshots/`.

## Out of scope

New report types or API endpoints.

## Constraints

- Work only in `/root/wt/projects-design-system` (branch `feat/console-design-system`). Do not commit, push or open a pull request; the orchestrator commits after review.
- Source of truth: `/root/projects/876/apps/console/src/design-system/` and `/root/projects/876/apps/console/DESIGN.md`. Read DESIGN.md and `src/design-system/README.md` there before starting. Do not edit the 876 repository.
- Read the Projects rules for the paths you change first: `.agents/rules/frontend/index.md` and the rows it points to.
- Keep Console file paths, module names and exports (decision D02). Map 876 package imports to Projects equivalents: `@876/core/utils` to `@/lib/utils`, `@876/ui/*` to `@/components/ui/*`. Copy a small missing module in only when Projects has no equivalent, and list it in the report.
- Pre-launch rules: no compatibility re-exports, aliases or adapters. Delete what you replace.
- Components read tokens only: no raw Tailwind palette colours, no hex, no `dark:` colour overrides.
- Use pnpm only. Run typecheck and tests through the repository scripts (they go through `scripts/heavy.mjs`). Run tests scoped to the folders you changed, not the whole suite.
- Use only data the Projects API already returns. Never invent a metric or placeholder value (decision D03).
- If you run out of quota or time, stop cleanly and write an interrupted report listing done and remaining folders.

## Verification

Report each check with its real result, or as not run with the reason:

| Check | Command |
| --- | --- |
| Typecheck | `pnpm typecheck` |
| Lint | `pnpm lint` |
| Scoped web tests | `pnpm test:web <changed folders>` |

## Deliverables

The changed files and report `plans/console-design-system/reports/06-report-and-usage-dashboards.md`.
