# Home recently completed feed of closed issues across the organization

Project: PROJ
Issue: none yet. Create one before `eight76 plans import`.
Goal: Workflow automation in Projects

Owner, 2026-12-12: the Recently completed card on Home is an at-a-glance, organization-wide view of what just happened. Agents now close many issues quickly, so a list of the last five agent runs covers only minutes and misses issues people close by hand. No deploy; this merges in its own pull request.

## Summary

Today the card lists the newest five agent executions whose outcome is `completed`, across the whole organization, from `listRecentFinishedWork` (plan `home-recently-completed`, owner decision 2026-12-06). Issues closed by people never appear.

The card becomes a feed of closed issues:

1. A count line: issues closed in the last 24 hours, split into people and agents.
2. Up to five rows, newest first. Closes by the same actor in the same project close together in time roll up into one row, for example "Claude Sonnet 5.5 closed 12 issues in Invoicing", which expands to the issues.
3. Each row shows who closed it: the person's avatar and name, or the agent's model and harness marks.
4. Scope chips: Everyone (default), My projects, Mine.
5. See all opens the Issues list filtered to done and sorted by close time.

Only issues the viewer can read are shown or counted. Agent runs stay on the live Agents card and the run reports page (`/reports/runs`).

## Decisions

| Decision | Summary |
| --- | --- |
| [D01](decisions/D01-feed-built-from-closed-issues.md) | The card is built from closed issues, not agent executions |
| [D02](decisions/D02-only-issues-the-viewer-can-read.md) | Only issues the viewer can read are shown or counted |
| [D03](decisions/D03-what-counts-as-closed.md) | Closed means a completed-category state with `completedAt` set |
| [D04](decisions/D04-rolling-24-hour-count.md) | The count covers a rolling 24 hours |
| [D05](decisions/D05-rollup-rule.md) | Same actor, same project, gaps of 60 minutes or less roll up |
| [D06](decisions/D06-who-closed-it.md) | Who closed it comes from the issue's `closed` event |
| [D07](decisions/D07-scope-chips.md) | Everyone, My projects and Mine scopes, Everyone by default |
| [D08](decisions/D08-home-contract-replaces-recent-work.md) | `recentlyCompleted` replaces `recentWork` in the Home contract |
| [D09](decisions/D09-index-on-completed-at.md) | A new `(tenantId, completedAt)` index on Issue |

## Phases

| Phase | Brief |
| --- | --- |
| 1 Closed issues feed data for Home | [01](briefs/01-closed-issues-feed-data-for-home.md) |
| 2 Recently completed card with count, rollups and scope chips | [02](briefs/02-recently-completed-card-with-count-rollups-and-scope-chips.md) |
| 3 Issues list sorted by close time | [03](briefs/03-issues-list-sorted-by-close-time.md) |

Phase 2 depends on Phase 1. Phase 3 is independent and can run beside Phase 1; Phase 2 links to the view Phase 3 adds.

## Risks

- Who closed an issue for agent work depends on how the delivery lifecycle writes the `closed` event. If it writes it as `system` with no execution id, agent closes count as people until Phase 1 resolves the execution another way (see D06).
- The migration must not add `pnpm check:database` violations. That check already fails on `main` with 11 existing violations unrelated to this work, so compare against `main`, not against a clean run.
- The SDK `@876/projects` contract loses `recentWork`. Any reader outside this repository breaks; a search found readers only in `src/features/home` and the SDK tests.

## Verification

Scoped tests for the home-dashboard and issues API modules, the SDK home-dashboard schema and resource, and `src/features/home`. `pnpm check:database` compared with `main`. A 390 px screenshot of the card. No deploy.

## Out of scope

A daily or weekly digest of completed work (a later plan), changes to the Agents card or the run reports pages, notifications.
