# Grid view for Runs and Issues

Phase 5 of plans/console-design-system (PROJ-242). Depends on Phase 3.

## Objective

Add a dense grid view to the Runs list (`src/app/(app)/runs`) and the Issues lists (`issues/(list)`, `projects/[projectId]/issues`) after frame `f05.png`.

Read `plans/console-design-system/research/video-layouts.md` and look at the frame named in the objective (in `research/frames/`) before designing. The video gives structure only; colour, type and charts follow Console DESIGN.md (decision D03).

## Scope

Those routes, their feature components in `src/features/delivery/` and `src/features/projects/`, and a reusable grid built on Console's `DataTable` in `src/design-system/data/` only if `DataTable` can't be configured to do it.

## Requirements

1. A grid view beside the existing list views, switched with Console's `ListViewSwitcher` and saved with the existing view preference.
2. Numbered rows, sticky header, column icons, status pills, chips for agent or assignee, dates, durations, and cost and token columns where present.
3. Toolbar, in the single toolbar row Phase 3 built (no filters elsewhere on the page): hide fields, filter, group and sort, reusing Projects' existing filter and saved-view logic. No new query parameters unless the list already supports the option.
4. Footer: record count, and average or sum for numeric columns from the loaded page, labelled as such.
5. Saved views in the left list or sidebar where Projects already has saved views.
6. Phone: falls back to Console's phone list.
7. Screenshots into `reports/05-screenshots/`.

## Out of scope

Inline cell editing and the field-config popover with AI instructions shown in the video.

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

The changed files and report `plans/console-design-system/reports/05-grid-view.md`.
