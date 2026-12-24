# Recently completed refinement runbook

Branch `feature/recently-completed-refinement` in `876-projects`, worktree `/root/wt/recently-completed-refinement`. Issue PROJ-1218, Goal "Recently completed card that leads with the work". The orchestrator reviews every diff in full, runs the phase's tests, takes screenshots and commits. Workers edit and report only. No deploy.

## Status

| Phase | Worker | Status | Commit |
| --- | --- | --- | --- |
| 1 Work-first rows grouped by goal or project (PROJ-1219) | Claude Sonnet high, claude3 | Done | 3d07b70bd |
| 2 Completed work tabs for each viewer (PROJ-1220) | Claude Sonnet high, claude2, branch `feature/recently-completed-tabs`, parallel with Phase 1 | Done; merged with Phase 2a test fix | 5afdaf719, 0070c4b83 |
| 3 Goal and release rows and the quiet-day window (PROJ-1221) | Claude Sonnet high, claude3; polish 3a on claude3 | Done | 7b2ecc287, 7b557a788 |
| 4 Recently completed card documentation (PROJ-1222) | Claude Sonnet high, claude2 (owner: Sonnet accounts only) | Done; draft page `feature:home/recently-completed` | 27162798c |

Owner, 2026-12-24: main Claude and Codex are out; Phases 1 and 2 run in parallel on claude3 and claude2 (Sonnet high). Phase 2 is merged onto Phase 1 by the orchestrator. Visual work never goes to Codex cloud.

## Steps per phase

1. `eight76 fleet board` and `eight76 fleet status`; `fleet-reap`.
2. `eight76 delegate --brief <id>` in the worktree.
3. Watch the worker until it exits.
4. Review the full diff; run the Brief's tests; screenshots at 390 px and desktop, light and dark.
5. Commit, push, update this table and the report, re-import the plan.

## Follow-up Issues to file

| Issue title | Done when |
| --- | --- |
| Recently completed settings in the preference catalogue | Period, types, row count and model display resolve per user with organization defaults |
| My preferences page | A person can find and change personal settings in one place |
| Organization defaults and locks for Home | An admin can recommend or lock the tabs and defaults |
| Project, initiative and cycle completions on Recently completed | Each has a reliable completion time, permissions and a row |
| Completed activity page | The footer link shows every type with date and scope filters |
| Completion feed on team, project and goal pages | Each page passes its own scope to one component |
| GitHub releases recorded in Projects | A GitHub release appears in Projects without manual entry |
| Followed projects and goals in For you | Following something adds its completions to For you |
| New since last visit marker on Recently completed | New rows are marked across devices |
| Completed work digest | A person can opt in to a daily or weekly summary |
| Reactions on completed work | A teammate can acknowledge a row |
| Run creator recorded on every Run | Every Run started by a person records `createdByUserId` |

## Screenshots after the merge

2026-12-24, fixture page at 390 px and 1280 px, light and dark. Desktop is clean. At 390 px the model name truncated when faces were present and overlapping avatars clipped initials; both fixes are requirement 0 of Phase 3.

After Phase 3 (390 px and desktop, light and dark): model name and avatar initials fixed. Phase 3a: release rows use the tag icon from release pages; the count line keeps each number with its word.

Phase 4 review found a goal could vanish when its row missed the five places; Phase 3b fixed it on claude3 (committed after review). D04 now says admins see the teams they belong to.
