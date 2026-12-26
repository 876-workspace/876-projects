# Read time of the Home snapshot repaired

## Summary

Home and My Work now read in a few steps instead of 20 to 108. All 63 compared requests answered byte for byte as before. The 500 ms target is not measured: it depends on what one step costs in production. At 0.28 s for a step, four steps would still take about 1.1 s. Nothing is committed.

## Changes

- The two Issue lists of Home, their blockers and the Project rows are one statement with only the shown columns. The per-Issue reads are gone.
- Every Issue section of My Work is one statement, live sessions included.
- All Team rules are read in three statements beside the access reads, for these two routes only.
- The closed feed reads the week once and cuts the day from it, so a quiet day adds no step.
- Entitlements, tenant, module rows, time zone and event links start together.
- Work is asked for a recurrence rule only when the event or reminder names one, rules are read together, and reminders are read once instead of twice.
- The identity service has no read by a list of ids. One call for each person starts in the last step, and a name and picture are kept for 5 minutes in the shared cache.
- No migration. No plan showed a missing index.
- Changeset: `.changeset/home-snapshot-read-time.md`, patch for `@876/projects-api`.

## Statements and steps

Scratch database with 30 Projects, 3,000 Issues, 400 closed in a week, 20 Goals and 10 people. The traces are in `research/03-where-the-home-snapshot-spends-its-time.md`.

| Request          | Statements  | Steps    | Local ms  | 6 connections, 100 ms each |
| ---------------- | ----------- | -------- | --------- | -------------------------- |
| Home, service    | 1,070 to 7  | 20 to 4  | 645 to 74 | 19.4 s to 0.70 s           |
| Home, member     | 1,204 to 13 | 108 to 5 | 675 to 58 | 28.2 s to 0.71 s           |
| My Work, service | 50 to 7     | 30 to 4  | 120 to 47 | 3.3 s to 0.59 s            |
| My Work, member  | 119 to 13   | 93 to 4  | 181 to 51 | 9.7 s to 0.56 s            |

Local ms is the median of 5 requests after warm-up. Calls to other services were fakes.

Where the limit of 4 for Home and 3 for My Work is passed:

- A member waits one step for the organization people from the identity service. The hosted provider keeps that answer for 60 s; with it, Home takes 4 and My Work 3.
- Work has no events read for many Projects. Projects are still asked 5 at a time, so each further 5 Projects with events adds a step. The data had 6, which is the fourth step of My Work for a service.
- A recurring event that concerns the person adds one step for its rule.
- A session token adds the token check and the session access call first. Both are kept for 60 s.

## Access

| Read                                          | Before                                          | After                                                                                       |
| --------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Home open counts, my Issues                   | `buildWhereClause`: readable Projects and Teams | The closed feed's `visibility` SQL: the same rule                                           |
| Home blocked mark                             | `summarizeLinks` on the shown Issues            | `blockedIssueIdsSql`, marked only on shown Issues. A hidden blocker still blocks, as before |
| Home Projects                                 | Hidden Projects left out, member filter         | The same ids from the scope of the access check, same filter                                |
| Home closed Issues, Goals, releases           | Project and Team visibility in SQL              | Unchanged                                                                                   |
| Home Team tabs and private Teams              | One read for each Team                          | `loadTeamAccess`: the same functions over one read                                          |
| My Work Issue sections, Runs, completed today | `readableIssueClauses`                          | `readableBy` in SQL: the same clauses                                                       |
| My Work agent work                            | Live sessions of my Runs, then readable Issues  | The same, in one statement                                                                  |
| My Work Goals                                 | Readable Projects                               | Unchanged                                                                                   |
| My Work events                                | Links of hidden Projects never asked of Work    | Unchanged; links are read before the filter, not sent                                       |
| My Work reminders                             | The person's own                                | Unchanged                                                                                   |
| Time zone preference                          | Read after the caller check                     | Starts before it; unused when the caller is refused                                         |
| Access check of both routes                   | One Team after another                          | The same function, fed by the batched Team read                                             |

## Changed files

- `modules/home-dashboard`: service, controller, routes, closed feed, tests; new `lists.repository`, `request-reads`, `home-and-my-work-reads.integration.test`
- `modules/calendar` (My Work): service, controller, routes, repository, tests; new `my-work.repository`
- `modules/teams`: `loadTeamAccess`, which replaces `listMyWorkTeamScope`
- `modules/issues`: new `issue-blocked-query`
- `modules/ai-catalog`: `listModelNames`
- `modules/software/project-access.ts`: outside the Scope, see Deviations
- `http/__tests__`: two test mocks

## Verification

| Check                                                                                               | Result                                                                                                             |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Old and new code on the same generated data, frozen clock, 63 requests                              | All status codes and bodies identical. Observed                                                                    |
| `PROJECTS_HOME_FEED_DB_URL=… vitest run` on the new database test and the closed feed database test | 17 passed                                                                                                          |
| `vitest run --config vitest.knowledge-db.config.ts …/project-access-matrix`                         | 5 passed, 2 failed: the two older failures. The hidden-Project surface test, which covers both routes, passed      |
| `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit` in `apps/api`                             | No errors                                                                                                          |
| ESLint and Prettier on the changed files                                                            | No errors. One older warning, `eventRow` in `calendar.test.ts`                                                     |
| `eight76 check --changed`                                                                           | Exit 1. Its type-check ran out of memory at the default heap                                                       |
| `NODE_OPTIONS=--max-old-space-size=8192 eight76 check --changed`                                    | Exit 1. Type-check passed. 5,503 tests passed, 4 failed, all in `development-links.github.test.ts`                 |
| That file on an untouched copy of `HEAD` and on this change, twice each, load average 22 to 28      | The same 4 fail on both: the first passes the 5 s limit and the rest follow. With `--testTimeout=60000` all 6 pass |
| `vitest run` on `teams`, `software`, `home-dashboard`, `calendar` and `http`, after the last edit   | 475 passed, 39 skipped                                                                                             |

The comparison harness was temporary and is removed with the old code.

## Deviations

- `software/project-access.ts` is not in the Scope. Its access check read Projects, then roster, then one Team after another, so no change beside it could meet the step limit. The Team read is behind `loadTeams`, which only these two routes set.
- My Work no longer calls `listActiveAgentSessions`, a transaction of about 7 steps in a module that must not be touched. It reads candidates itself and applies `sessionPresence` and `isActiveAgentSession`. Which Executions count as sessions is now written twice; the database test compares the two.
- The blocked rule is now also written as SQL, beside the existing one. The database test compares it with `summarizeLinks` for every rule.
- If the Issue read of My Work fails, all its Issue sections show the error. Before, one could fail alone.
- The database test that fixes the number of statements runs only when `PROJECTS_HOME_FEED_DB_URL` is set, like the closed feed test.

## Known limitations

- Production is not traced or measured.
- The closed Issues statement now always reads a week: 28 to 38 ms locally for 400 closes.
- A changed name or picture may take 5 minutes to show on Home.

## Follow-up actions

- The orchestrator: measure both reads after the release with `research/measure-reads.mjs`. If they are over 500 ms, trace one request to learn the cost of a step.
- 876 Projects timed out at the start: `projects_context` twice after 12 s, then unavailable. The Brief was read from `briefs/09-home-snapshot-read-time.md`. At the end it refused the delegation credential and the server disconnected, so no execution report was filed and the session was not ended.
