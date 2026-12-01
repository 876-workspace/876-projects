# Agent timeline on Run and Execution detail

Phase 4 of plans/console-design-system (PROJ-242). Depends on Phase 3.

## Objective

Redesign Run detail (`src/app/(app)/runs/[runId]`) and Execution detail (`runs/executions/[executionId]`) after frame `f01.png`: an agent timeline across the top, the step list below left, and summary cards below right.

Read `plans/console-design-system/research/video-layouts.md` and look at the frame named in the objective (in `research/frames/`) before designing. The video gives structure only; colour, type and charts follow Console DESIGN.md (decision D03).

## Scope

`src/features/delivery/` components used by these two routes, the two route folders, and new components under `src/features/delivery/components/timeline/`.

## Requirements

1. Title row: breadcrumb (Runs), title, status pill, and right-aligned actions that already exist for the record. Below it a meta line: run or execution id, trigger or Brief, start time, agent count, tokens and cost where the API returns them.
2. Agent timeline: one lane per Execution in the Run (orchestrator first, then children by start), showing harness and model under the name. Bars per Step or RunTask span from start to end, coloured by kind with Console tones; hatch only for waiting or estimated time. Include a legend, a time axis, a "now" marker on live runs and a hover or focus card with name, result, duration, tokens and cost. The timeline must be keyboard reachable and have a screen-reader table equivalent, as Console charts do.
3. Step list for the selected lane: status icon, title, duration and detail, expandable output, and the existing approve or decide actions where Projects has them.
4. Right column: a usage card (model, tokens in and out, cost, a segmented bar) and any other facts the record has. Leave out the context-window card unless the API returns context usage.
5. Phone: timeline becomes a vertical list of lanes; cards stack.
6. First list the fields each part needs and where the API provides them. Any missing field is a follow-up action in the report; don't add API fields in this phase.
7. Screenshots (light, dark, desktop, phone) of a completed and a live run into `reports/04-screenshots/`.

## Out of scope

API or database changes.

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

The changed files and report `plans/console-design-system/reports/04-agent-timeline.md` with the field mapping table.
