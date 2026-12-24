# Recently completed card documentation

Plan: Recently completed card that leads with the work, Phase 4. Depends on Phases 1 to 3 being merged.

## Objective

The 876 Projects docs explain what the Home Recently completed card shows, how rows are grouped, what each tab means, who sees what, and how to pin tabs.

## Scope

Read the merged code first: `src/features/home/recently-completed-card.tsx`, `recently-completed-row.tsx`, `apps/api/src/modules/home-dashboard/home-dashboard.closed-feed*.ts`, `sdk/src/home-dashboard.ts`, and this plan's Decisions. Write pages only; no code changes. Publish with the `docs.write` workflow to project PROJ. No docs files in the repository.

## Requirements

1. One page, "Recently completed on Home": what counts as completed; row types (issue, rollup, goal, release) with one example each; grouping by goal, then project; what the faces, team name and model mean, and that the harness is not shown; the 24-hour and seven-day windows; the count line.
2. A section on tabs: For you, Mine, team tabs, Everyone and My projects; who gets which; pinning and the default tab; that team tabs appear only when teams exist.
3. A short section on visibility: rows and counts follow read access; hiding Everyone is not a permission.
4. Stripe-style: short sentences, task-first headings, tables for the tab rules. No model or harness names as examples beyond one neutral sample.

## Verification

Run the `docs.check` workflow for the changed paths and fix any gaps it reports.

## Deliverables

The published page and `plans/recently-completed-refinement/reports/04-recently-completed-card-documentation.md` naming the page and its slug.
