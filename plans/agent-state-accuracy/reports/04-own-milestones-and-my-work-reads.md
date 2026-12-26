---
title: Own milestones and shorter My Work reads
---

## Summary

A worker now shows only its own milestones. My Work makes fewer Work calls for reminders: 12 calls before and 6 after in the test scenario. Requirement 5 (read only the days shown) is **not** done, and the 0.5 second target is **not** verified.

## Cause

Milestones:

- `agent-session.service.ts:860` gave every session `milestones.get(session.runId)`.
- `delivery.run-evidence.ts:78-114` loaded only the first of each milestone kind per Run, so a worker's own report or link never reached the service. A change to the service alone could not have fixed it.

My Work:

- `calendar.service.ts:1034` fetched an event with its own call for each reminder that counts from an event.
- `calendar.service.ts:1116` read the repeat rule of every repeating reminder, including ones that start after the last day shown.
- The Brief's note on events is out of date: the code already read a rule only for a repeating event that concerns the person. Event calls are unchanged.

## Changes

- `deriveRunMilestones` also keys entries by Execution ID. The root reads the Run's key and any other session reads its own. "First of each kind" applies to each key.
- `listRunEvidence` also loads, in the same statement, the first of each kind for each shown Execution.
- The report evidence in `delivery.milestone-repository.ts` now selects `executionId`.
- My Work takes a reminder's event from the project's event list, which it shares within the request. An event the list lacks is still fetched by itself.
- My Work reads no rule for a reminder that counts from after the end of tomorrow.
- Added a changeset for `@876/projects-api`.

## Work calls

Test scenario with a fake client: twenty events (five shown, three repeating), four reminders on events, one due repeating reminder and two repeating reminders next month.

| Call                  | Before | After |
| --------------------- | ------ | ----- |
| Event lists           | 1      | 1     |
| Single event reads    | 4      | 0     |
| Event repeat rules    | 3      | 3     |
| Reminder lists        | 1      | 1     |
| Reminder repeat rules | 3      | 1     |
| Total                 | 12     | 6     |

The content assertions (event order, due reminders and their times) passed on the old code and pass on the new.

Calls still grow with the number of **shown repeating** events and reminders, one rule each, and with the number of projects, one list each in groups of five.

## Requirement 5 and what Work would need

The vendored client's event list has `from` and `to`, but I did not use them. The Work service (read in `/root/projects/876`, commit `1b92c5a435`, `events.repository.ts`) filters on an event's own start and does not expand repeats. `from` would drop repeating and ongoing events that started earlier. `to` would drop events from Upcoming, which has no end date. Either breaks requirement 7.

Work would need:

1. A date filter that matches events overlapping the window, including repeating series with an occurrence in it.
2. The repeat rule on each event and reminder in a list.
3. One event list for several records.

## Decisions I made

- "Root" means a session with no parent in the tree. A session with no recorded parent that the tree places under the root counts as a worker.
- Plan-posted shows only on the root, since a task is not one of a worker's sources.
- A failed rule read for a reminder that cannot be shown no longer fails the reminder section.
- A reminder on an event in a project the person cannot read now lists that project's events on the server. Before, it fetched the one event. The answer is the same.
- The reminder path can start event lists alongside the event path, so more than five lists can be in flight during My Work.

## Outside the Scope

- `delivery/delivery.run-evidence.ts`: needed for requirement 1.
- Tests: `agent-session.service.test.ts` (one test asserted the old shared milestones) and `delivery.milestones.test.ts`.
- The calendar test app now applies the request memo, as the real app does.

## Checks

| Check                                                                                        | Result                                                                                                                        |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `vitest run` on the calendar, milestone and session service test files                       | Passed: 258 tests. The milestone file needed a longer hook timeout under load                                                 |
| Agent session integration tests (4 files) on scratch database `ial04_reads_test`, port 55439 | Passed: 42 tests. The first run of the tree file failed 2 and found a real bug, now fixed                                     |
| `pnpm --filter @876/projects-api typecheck`                                                  | Passed                                                                                                                        |
| `prettier --write` and `eslint` on changed source files                                      | 0 errors, 11 warnings on unused names                                                                                         |
| `eight76 check --changed`                                                                    | Did **not** finish: stopped at the 10 minute background limit during typecheck. Its tests: 5355 passed, 2 failed, 785 skipped |

The 2 failures were 5 second timeouts in `development-links.github.test.ts`. That file passed 6 of 6 with `--testTimeout=120000`. Load average was 30 to 37 on 16 cores.

The worker rules say not to run `eight76 check --changed`, but the launch prompt asked for it, so I ran it once.

To run the integration tests I regenerated the worktree's Prisma client, which was older than the schema, and used a temporary Vitest config. I removed the config and dropped the database.

## Not run

- Timing on live data. The orchestrator measures it after the release.
- The full integration suites outside agent sessions, and any build.

## Known limitations

- 0.5 seconds may not be reached. The saving depends on how many reminders count from events or repeat later. Event lists and event rules cost the same as before.

## 876

`projects_context` timed out twice at the start and then reported 876 unavailable, so I worked from the committed Brief. It answered later in the session.
