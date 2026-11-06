Read /root/parity-brief.md first and follow it. If the disk fills (ENOSPC), commit what you have and report it rather than deleting anything.

Slice: P4 Project execution tabs and views (Issue PROJ-118). Worktree: /root/wt-p3, branch wk/p4. Run `pnpm generate` first. Avoid migrations unless essential; prefix 20261031200000. Your 876 session: agex_ad.

## First, clean the integration branch (one commit each, then continue)
1. `pnpm exec tsc --noEmit` reports errors from slices combining: fixtures in `external-tracking-panel.test.tsx` and `github-configuration.test.tsx` lack the new GitHub config fields, and an automation rule action type `no-action`/`assign-github-actor` does not fit a type in the app. Fix them all properly, including the app's rule action types, so app tsc is clean.
2. `src/app/(app)/projects/[projectId]/gantt/page.test.tsx` and `time/page.test.tsx` expect tabs now inside the "More" disclosure: update them to the new behaviour.
3. Add `plan` as an internal target for `ResourcePin` in the SDK, server validation and pin form: the plan calls for pinning Plans and it was missed.
4. Add blocked Issue counts to the Project overview payload in bounded queries, shown under Needs attention.

## Then build P4
Read the plan's P4 section in docs/projects/work-graph-parity/plan.md, and sections 1, 2, 6. Tabs are added in `buildProjectTabs` in `project-tabs.tsx`; the `overflow` flag marks More items. Reuse existing surfaces rather than a second implementation of anything. Merged: `savedViews`, progress drilldown, `src/server/modules/software`, `plans`, `delivery` (Runs), `docs`, `development-links`, `code`, `ActivityEvent`, `/projects/[projectId]/issues|plans|docs|activity|gantt`.

1. Work tab at the existing issues route: `SavedView` tabs with `subjectType: issue`, `scopeType: project`; create, rename, reorder, share, delete; Team filter chips for participating Teams; default system views My work, Blocked, Agent active, Needs verification, implemented as filters and not as stored rows.
2. Context tab: Project-scoped Software entities with relations, sources, current docs, linked Issues, Plans and Runs; primary pinned entities; add or remove entity; show whether a link is inferred or confirmed.
3. Plan tab: primary Project Plan identified from `PlanAssociation`, supporting Plans, Issue Plans, lineage history, supersede through the existing flow; Plan text is not copied. Friendly states Draft, Current, Superseded, Archived mapped from existing fields.
4. Runs tab: Project Run roll-up, grouped Active, Needs attention, Completed, using Run, Execution, development links, `CodePullRequest`; filter by Team, Issue, agent; links to the session and to the PR. Starting a Run stays on the Issue or Plan, never on the Project.
5. Verification tab: Verified, Pending, Failed, Waived or not applicable, each row tracing criterion → Issue → Run → check or report, with GitHub evidence labelled as such. Counts must match `progress.drilldown`, and a test asserts it.
6. Docs tab already exists as a route: add readiness Current, Needs update, Missing, Under review from `ReconciliationObligation` and doc unit status. Provenance shows Plan, Issue, Run and report where known. Never regenerate docs from here.
7. Activity: union of canonical events through a bounded cursor query over `ActivityEvent` for the Project and its Issues, Plans, Runs, with typed rendering and distinct human, agent and system actors. No copied rows. Add the index if a query plan shows it is needed and justify it.
8. Trace links: a compact "Traces to" section on Plan, Issue, Run, Verification and Doc views using existing relationships. No new graph table.
9. Workspace `/projects`: filters for status, health, lead, Team, member, target date, overdue, latest update age, customer, blocked, active Run, failed Run, verification pending, docs pending. Configurable display columns, group by status, health, lead, Team, target date, layouts list, board and timeline (reuse Gantt primitives if they fit; otherwise leave timeline out and say so), `SavedView` with `subjectType: project`. Column values in one bulk query with `getProjectProgressMany`: no N+1 per row. Filters run on the server and are validated.

Tests for each server query (tenant isolation, bounded queries), counts matching drilldowns, and each tab's empty, loaded and error states. UI: status never by colour alone, 44px targets, no hover-only actions, usable at 390px with the existing mobile section switcher. Use BFF patterns from slice P3's routes. Do not add Project-specific copies of Issues, Plans, Runs or Docs.

Finish the whole slice in focused commits. Verify with full server tsc, app tsc, SDK and MCP typecheck, tests by path. Say plainly if nothing was checked in a browser. Your final message is your report, under 25 lines.
