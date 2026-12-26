# Where the Home snapshot spends its time

Measured on 2026-12-26 on powerhouse, on the code of `feature/live-view-data-09-home-snapshot` before and after the repair.

## Question

Why did `homeDashboard.retrieve` take about 4 seconds and `myWork.retrieve` about 2.3 seconds in production?

## Findings

**Too many statements, and long chains of them. No single statement was slow.**

- One Home snapshot sent 1,070 to 1,223 statements. About 1,000 of them built the two Issue lists: each of 200 Issues was completed with its own reads of workflow state, work item type, Goal and custom fields, to show nine fields.
- For a signed-in person, Team rules were read one Team after another, three statements each, in the access check and again for the lists and the feed tabs. This made the longest chains: more than 100 steps.
- My Work sent 50 to 126 statements. Its sections read ids and then rows, the live sessions were one transaction of about 7 steps, and the events and reminders asked Work for one rule after another.

The guess of about 14 steps was close for a service credential and far too low for a person.

| Old code, one request       | Statements | Calls | Steps in a row |
| --------------------------- | ---------- | ----- | -------------- |
| Home, service credential    | 1,070      | 10    | 20             |
| Home, member                | 1,204      | 10    | 108            |
| My Work, service credential | 50         | 19    | 30             |
| My Work, member             | 119        | 16    | 93             |

The production Worker holds only a few connections at once, so 1,000 statements also queue behind each other. With a limit of 6 and 100 ms for each statement or call, the old Home took 6 to 30 seconds locally and the new one under 0.9 seconds. Cloudflare documents six connections waiting for response headers ([limits](https://developers.cloudflare.com/workers/platform/limits)); how it counts database sockets was not measured, so this is the pessimistic case.

## Method

- Scratch PostgreSQL 18 on `127.0.0.1:55439`. Port 5432 was not touched.
- Generated data: 30 Projects, 3,000 Issues, 400 closed in a week, 20 Goals, 10 people, 10 Teams, Runs, Executions, dependencies, events and reminders.
- Real HTTP requests through the API. Identity, entitlements and Work were fakes that record each call. The local Work tables were not counted as statements.
- Each statement and call waited 400 ms before it ran, so its start time gives its step. "Steps" is the longest chain.
- Plain service credential: what the production measurement used. Member: `x-actor-membership-id`, restricted by private Projects and Teams.

## Old code, in order

Reads on one row of a table run together; a later step waits for an earlier one.

### Home, service credential

| Step    | Times | Read                                                                                                     |
| ------- | ----- | -------------------------------------------------------------------------------------------------------- |
| 1       | 1     | Entitlements (call)                                                                                      |
| 2       | 1     | Tenant                                                                                                   |
| 3       | 1     | Module rows                                                                                              |
| 4       | 1     | Workflow states                                                                                          |
| 5       | 3     | Closed Issues, completed Goals, releases                                                                 |
| 5 to 16 | 12    | Issue lists                                                                                              |
| 5 to 6  | 2     | Project member counts                                                                                    |
| 6       | 9     | One person each (calls)                                                                                  |
| 6       | 5     | Issue links, Projects, model catalog                                                                     |
| 7 to 12 | 14    | Issue counts, comments, labels, relations, dependencies, Project custom fields                           |
| 4 to 20 | 1,230 | For each listed Issue: workflow state, work item type, Goal, custom field values, fields and their types |

### Home, member

| Step       | Times       | Read                                                                           |
| ---------- | ----------- | ------------------------------------------------------------------------------ |
| 1          | 1           | Tenant                                                                         |
| 2          | 1           | Organization people (call)                                                     |
| 3 to 104   | 135         | Projects, roster, Project Teams, then each Team, membership and source in turn |
| 36         | 1           | Entitlements (call)                                                            |
| 37         | 1           | Module rows                                                                    |
| 38 to 88   | about 1,240 | Workflow states, Issue lists and the per-Issue reads                           |
| 105        | 3           | Closed Issues, completed Goals, releases                                       |
| 106        | 9           | One person each (calls), model catalog                                         |
| 107 to 108 | 3           | Model families, Project custom fields                                          |

### My Work, service credential

| Step     | Times | Read                                                                                     |
| -------- | ----- | ---------------------------------------------------------------------------------------- |
| 1 to 3   | 3     | Entitlements (call), tenant, module rows                                                 |
| 4        | 1     | Time zone preference                                                                     |
| 5 to 16  | 34    | Workflow states, Teams, section ids, section rows, Project keys, Runs, Decisions, events |
| 7 to 13  | 14    | Live sessions, one transaction                                                           |
| 17       | 2     | Goals                                                                                    |
| 18       | 1     | Event links                                                                              |
| 19 to 20 | 6     | Events of one Project each (calls)                                                       |
| 21 to 27 | 6     | One recurrence rule each (calls, one after another)                                      |
| 28       | 2     | Reminders, read twice (calls)                                                            |
| 29 to 30 | 4     | One reminder rule each (calls)                                                           |

### My Work, member

The same as above, behind 70 steps of Team reads (steps 5 to 73), for 93 steps.

## New code, in order

### Home

| Step | Service credential                                                                                   | Member                                                                 |
| ---- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 1    | Entitlements (call), tenant                                                                          | Entitlements (call), tenant                                            |
| 2    | Module rows                                                                                          | Organization people (call), module rows                                |
| 3    | Issue lists with blockers and Project rows (one statement), closed Issues, completed Goals, releases | Teams, own memberships, their sources, Projects, roster, Project Teams |
| 4    | One person each (calls), model names                                                                 | The four reads of step 3 on the left                                   |
| 5    |                                                                                                      | One person each (calls), model names                                   |

### My Work

| Step | Service credential                                                                                     | Member                                               |
| ---- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| 1    | Entitlements (call), tenant, time zone                                                                 | Entitlements (call), tenant, time zone               |
| 2    | Module rows, event links                                                                               | Organization people (call), module rows, event links |
| 3    | Every Issue section (one statement), Goals (two), reminders (call), events of up to 5 Projects (calls) | Team and access reads                                |
| 4    | Events of a sixth Project (call)                                                                       | Sections, Goals, reminders, events                   |

A person with a session token also waits for the token check and the session access call before step 1. The hosted provider keeps both, and the organization people, for 60 seconds.

## Plans

`EXPLAIN (ANALYZE, BUFFERS)` ran on every distinct statement of the new code. Only the closed Issues statement took more than 20 ms: 28 to 38 ms for 400 closes in a week. Its time is the three lookups for each close, each by an index, plus one scan of a few hundred Executions. No plan shows a missing index, so there is no migration. The Home lists statement took at most 6 ms and the My Work sections at most 9 ms.

The old code had no statement of its own over 20 ms; the feed statements are the same ones.

## Uncertain

- Production was not traced. The time of one step there is not known; the earlier plan measured 0.28 s from the web app to the API, not from the API to its database.
- How much Work data production has is not known. Each 5 Projects with events, and each recurring event, adds one step.
- The closed Issues statement now always reads a week. It grows with the closes of a week.
