# Record pages on the current interface branch

Issue: PROJ-865 · Report: `plans/console-interface-standard/reports/11b-record-pages-merge.md`

## Objective

Phase 11 works together with the phases merged after it began: the timeline (12), Home and project tiles (15), the settings lists (10) and the list repairs (06b).

## Current state

The worktree is in the middle of `git merge origin/feature/console-interface-standard`. `HEAD` is Phase 11. Thirteen files conflict; `git diff --name-only --diff-filter=U` lists them. The report of Phase 11 is `reports/11-record-pages.md`, and those of the others are beside it.

## Requirements

- [ ] Keep the behaviour of both sides. `HEAD` decides the record layout: header and tabs in `layout.tsx`, one cached read for each record (`src/lib/records/loaders`), the stepper for neighbours, identity marks. The other side decides what a page shows: `ActivityHistory` and `RecentActivity` with `ActivityParams`, the project tiles in `LayoutGrid` with "Customize", `IssueSheetRoot`, and time tracking on an issue.
- [ ] The old "Previous issue" and "Next issue" links of `CollectionLinks`, and the props that only they use, are gone: the stepper replaces them. An issue opened from a list still steps through that list.
- [ ] The header actions of a project (`projectRecordActions` and "Customize") appear once, in the layout's header. `?customize=1` still opens editing.
- [ ] `member-roster.tsx` was deleted by Phase 10. Delete it, and give its replacement the identity mark that Phase 11 added.
- [ ] No file keeps an import, prop or export that nothing uses because of the merge. No conflict marker is left.
- [ ] Each record page reads each record once. Say in the report how you checked the issue and project pages.

## Constraints

- Follow `AGENTS.md`. Change nothing the merge does not need. `.next/types` can be stale: delete it before the type check.
- Don't commit, push, switch branches or start other agents. Leave the merge uncommitted, with every file staged.
- Port 5432 on this machine is a live database. Never connect to it.

## Verification

Run these at the same time where they don't depend on each other:

- Type checks of `sdk`, `apps/api` (`NODE_OPTIONS=--max-old-space-size=12288`) and the web app
- Web tests of `src/app/(app)/issues`, `src/app/(app)/projects`, `src/app/(app)/goals`, `src/features/{records,activity,lists,home,layouts,projects,delivery,customers}` and `src/design-system/adaptive`
- API tests of `src/modules/{list-views,issues,projects}`

## Deliverables

The staged merge and the report: how each conflict was settled, and a row per check with the result you saw.
