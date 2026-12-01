# Console data, layout and navigation modules

Phase 3 of plans/console-design-system (PROJ-242). Depends on Phase 2.

## Objective

Copy Console's `data/`, `layout/` and `navigation/` modules into Projects, move the app shell, lists, tables, toolbars and detail pages onto them, and delete the Projects-only versions (decision D01).

## Scope

- `src/design-system/data/`, `src/design-system/layout/`, `src/design-system/navigation/`, `src/components/shell/`, `src/components/patterns/`, and every importer in `src/`, `packages/` and `apps/`.

## Requirements

1. Copy every Console module in `data/` (including `dashboard-charts/`), `layout/` and `navigation/` with its test.
2. Replace these Projects modules and delete them: `data/issues-table`, `projects-board`, `projects-pagination`, `projects-table`, `projects-table-card`, `projects-table-row`, `stat-block`, `status-dot`, `status-tones`, `table-density-toggle`; `layout/detail-fact-rail`, `projects-frame`, `projects-page-header`, `projects-rail`, `projects-sidebar`, `projects-tab-strip`, `nav-path`. Use Console's `DataTable`, `ResourceToolbar`, `ViewHeading`, `ListPane`, `ListRow`, `DetailCard`, `FactRow`, `Stat`, `RouteTabs`, `AppShell`, `Page`, `ListDetailShell`, `PhoneTitleBar`, `FloatingActions` and `navigation/destinations`.
3. Rebuild the Projects sidebar on Console's `AppShell` and `navigation/destinations` pattern, with Projects' existing destinations, counts and saved views. Keep the sidebar cookie behaviour.
4. Move `src/components/patterns/detail/detail-hero` and other pattern components onto Console's layout modules, or delete them where a Console module covers them.
5. Copy the 876 modules Console's `Dashboard` needs (`@876/ui/dashboard/spans`, `charts/sr-table`, `@876/core/dashboards/layout`, `@876/core/metrics/result`) into Projects only as far as the copied modules need them, under `src/components/ui/dashboard/` and `src/lib/`. List them in the report.
6. Keep domain components such as `work-item-icon` and `work-item-row`, moved into `src/features/` or `src/components/patterns/` without the `projects-` prefix.
7. Phone layouts follow Console's README (headerless phone lists, floating actions, phone title bar).
8. Take light and dark, desktop and phone screenshots of Home, Issues, a Project, Runs, a Run, Settings and Fleet into `plans/console-design-system/reports/03-screenshots/`.

## Out of scope

The video layouts (Phases 4 to 7). Keep current page content; change only the components it is built from.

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
| No wrappers left | `grep -rE "design-system/[a-z]+/projects-" src packages apps` returns nothing |

## Deliverables

- The changed files.
- Report `plans/console-design-system/reports/03-data-layout-and-navigation.md`, with a table of replaced modules and any Projects module kept and why.
