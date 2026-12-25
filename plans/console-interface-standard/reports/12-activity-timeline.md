# Report: One activity timeline for Projects records

Phase 12. Brief: `briefs/12-activity-timeline.md`.

## Summary

Issues, projects, goals, plans, runs and the workspace Activity page show history in the timeline Invoice and Console use. Filters and paging run in the API. Customer pages do not: Projects records no events for customers, and recording new events is out of scope.

## Event kinds the old designs drew

| Design                  | Kinds                                                                                                                                                                                                                   |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Issue activity          | Created, status, closed, reopened, priority, assigned, unassigned, project, team, goal, task list, cycle, label added and removed, properties, duplicate evidence, relations, dependencies. Any other type as its words |
| Workspace activity feed | Post, reply, issue event, goal event, timesheet event, automation run                                                                                                                                                   |
| Project activity        | Any event on a project, issue, plan or run, as its words                                                                                                                                                                |
| Run activity            | Delivery events on runs, steps, tasks, briefs, agent sessions, reports, decisions, checks, development links, delegation tokens and handoffs                                                                            |

All of them, and the initiative and release event types, are in `@876/projects/activity-kinds`. Each has a sentence, and the mapper test fails when one does not.

## Changes

- `components/ui/activity/` is copied from Shared UI. `SOURCE.md` lists the differences.
- `features/activity/to-activity-entry.ts` turns an event from any source into an entry. An unknown kind reads "Activity recorded" with the actor and time. IDs and structured values are never shown.
- The history reads for issues, goals, runs and projects take `kind` (all, comments, changes, agents) and `actor`. Filtered reads are newest first and name the records a change points at, only where the reader may open them.
- The workspace page reads a new route, `GET /projects/activity`, across the projects the reader may open.
- Project history and the project feed now leave out issues of Teams the reader cannot read. Before, they did not apply Team access.
- The activity feed breaks ties between events of the same second in the same order as its cursor.
- Project and issue overviews show the compact card. Initiatives show the compact form of their newest 25 events.
- On the issue overview, comments have their own section and are no longer mixed with events. In the activity tab a comment is an entry that links to it.
- A plan's page now has its history.
- Eleven replaced files are deleted. The run execution timeline is unchanged.

## Changed files

| Area   | Files                                                                                                                                                                      |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API    | `platform/activity-filter.ts`, `platform/activity-names.ts`, and the collaboration, delivery, initiatives, issues, projects, releases, software and work-structure modules |
| SDK    | `activity-kinds.ts`, the history queries and response fields, `package.json`, `public-exports.json`, a changeset                                                           |
| Web    | `components/ui/activity/`, `features/activity/`, the issue, goal, plan, project activity, run and Activity pages, `components/ui/icons.ts`, agent loading                  |
| Guides | `design-system/adaptive/SOURCE.md`                                                                                                                                         |

## Verification

| Check                                                                            | Result                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mapper test (`vitest run src/features/activity`)                                 | 167 passed                                                                                                                                                                                                |
| History access and paging on PostgreSQL (`activity-history.integration.test.ts`) | 6 passed                                                                                                                                                                                                  |
| `vitest.projects-db.config.ts`                                                   | 109 passed, 1 failed. The failure is in the seed of `project-foundations.integration.test.ts` (an issue created without its tenant), a file this phase does not change. Not run on the integration branch |
| Web suite (`pnpm test`)                                                          | 4937 passed, 3 timed out at 5 s with load near 30 to 58. Their two files rerun alone with 30 s: 19 passed                                                                                                 |
| API suite                                                                        | 6867 passed, 1 failed on a route test that expected the old arguments. Fixed; that file rerun: 30 passed                                                                                                  |
| SDK suite                                                                        | 2038 passed                                                                                                                                                                                               |
| `tsc --noEmit`: SDK, web, API, MCP, CLI                                          | Pass. The API needs an 8 GB heap                                                                                                                                                                          |
| `pnpm check:architecture`                                                        | Pass                                                                                                                                                                                                      |
| ESLint on changed files                                                          | No new errors. `issue-detail.tsx` has two restricted-import errors and one unused name that were there before                                                                                             |
| Prettier on changed files                                                        | Pass, except files already unformatted at the base, which keep their layout                                                                                                                               |
| Screenshots in `12-screens/`                                                     | Issue, project, run and Activity, light and dark, desktop and phone                                                                                                                                       |
| `next build`, MCP and CLI tests                                                  | Not run                                                                                                                                                                                                   |
| Signed-in pages                                                                  | Not opened                                                                                                                                                                                                |

The screenshots come from a temporary preview page with made-up events, which is not in the branch. They show the timeline and filters, not the real routes around them.

## Deviations

- Customer pages have no timeline. There is nothing recorded to show.
- The workspace page needed one new route. The old page merged ten events from each of up to 20 projects and could not filter or page.
- Initiatives moved to the shared timeline too, although the Brief does not list them.
- The branch is 26 commits behind `feature/console-interface-standard` and is not merged, so the checks ran without those commits. `issues.controller.ts` and `issues.service.ts` changed on both sides and merge without conflicts in a dry run.

## Known limitations

- Run history says who launched an agent only when another agent did. A session does not record the person.
- Goal events record no agent, so the Agents filter is empty on a goal. A run has no comments, so its Comments filter is empty.
- The actor filter lists people. Filtering by a person also returns issue events their agents made for them.
- Histories show no counts.

## Follow-up actions

- Merge the integration branch and rerun the checks before the pull request.
- Open an issue, a goal, a plan, a run and the Activity page signed in, and follow an "Open comment" link.
- `docs.check` asks for overview pages for the SDK and API and feature pages for this capability. None were written; Phase 17 is the guides phase.
- Decide whether customers should record history. It needs its own issue.
