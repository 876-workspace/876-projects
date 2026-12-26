# Live view data format

Project: PROJ
Issue: PROJ-1376
Goal: One data format for the live view

## Summary

The live view, the command line and agents read running work in one JSON format. It has three records: an orchestrator, an agent and a todo. Each request returns one level, so an answer stays small whatever the number of agents. Related records are ids, and a caller asks for the whole record with `expand[]`. A caller that keeps watching gets only what changed.

This plan changes data, not looks. The owner designs the new live view on top of it.

## What exists today

Checked on 2026-12-25 on `feature/low-friction-agent-launches` at `06f710837`.

| Part | Today | Problem |
| --- | --- | --- |
| `GET /delivery/agent-sessions` | Full session trees, 4,850 characters for each session | 165 KB for 1 orchestrator with 33 agents, 26 of them ended |
| Its `limit` | Counts orchestrators | Limits 5 and 50 give the same answer |
| `GET /delivery/agent-sessions/live` | A small nested tree of running agents (`agent-session.live.ts`) | Builds the full trees and then drops the fields. No queued or finished agents, no counts, no todos, no pages |
| `eight76 live`, `session.live` | The same tree as text | Always every agent |
| Queued launches | Only in the queue of the Fleet page | The live view cannot say "10 queued" |
| Todos | Claude workers send them once | The first todo stays current for hours |
| Home | Calls `router.refresh()` after each refresh of its agent card | All of Home loads again, including a read of 4 seconds |

The measurements are in `research/02-what-home-and-the-live-view-load.md`, the cause of the stuck todos in `research/01-why-todos-stay-on-the-first-item.md`.

## The format

Level 1, `GET /v1/organizations/:org/delivery/live/orchestrators`:

```json
{
  "object": "list",
  "url": "/v1/organizations/org_1/delivery/live/orchestrators",
  "has_more": false,
  "cursor": "lc_MTc5ODE5ODI2MA",
  "data": [
    {
      "object": "live.orchestrator",
      "id": "agex_01",
      "title": "Merge the finished My Work and command line work",
      "state": "running",
      "health": "active",
      "outcome": null,
      "stage": "reviewing",
      "project": "prj_1",
      "goal": "ms_1",
      "issues": ["iss_1"],
      "issue_keys": ["PROJ-1356"],
      "run": "imprun_1",
      "user": "user_1",
      "harness": "claude-code",
      "model": "claude-opus-5-6",
      "effort": "low",
      "machine": "mach_1",
      "account": "claude3",
      "agent_counts": { "queued": 10, "running": 5, "finished": 20, "failed": 0, "total": 35 },
      "todo_counts": { "done": 3, "total": 7 },
      "current_todo": { "id": "task_4", "title": "Review the short reads" },
      "activity": { "text": "Running tests", "kind": "running", "at": 1798198250 },
      "started_at": 1798188200,
      "last_active_at": 1798198255,
      "ended_at": null
    }
  ]
}
```

Level 2, `GET .../live/orchestrators/:id/agents`, has the same fields in a `live.agent`, with these differences: `parent`, `orchestrator`, `issue`, `issue_key`, `brief`, `role`, `queue` and `report` instead of `goal`, `issues` and `issue_keys`. The order is running, queued, failed, finished, and the newest first within each, so the finished agents are the ones left to later pages.

Level 3 is one agent with its report and activity, `GET .../live/agents/:id?expand[]=report`, and its todos, `GET .../live/agents/:id/todos`:

```json
{
  "object": "live.todo",
  "id": "task_4",
  "agent": "agex_01",
  "title": "Review the short reads",
  "status": "in_progress",
  "done": false,
  "position": 3,
  "started_at": 1798197000,
  "completed_at": null,
  "updated_at": 1798197000
}
```

Every answer of the API stays inside the envelope `{ "data": ..., "error": null }` that all routes use. The SDK removes it.

## Requests

All paths start with `/v1/organizations/:org/delivery/live`.

| Path | Level | Returns | Parameters |
| --- | --- | --- | --- |
| `/orchestrators` | 1 | List of `live.orchestrator` | `scope`, `project`, `machine`, `harness`, `limit`, `starting_after`, `expand[]` |
| `/orchestrators/:id` | 1 | One `live.orchestrator` | `expand[]` |
| `/orchestrators/:id/agents` | 2 | List of `live.agent` | `state[]`, `parent`, `limit`, `starting_after`, `expand[]` |
| `/agents/:id` | 3 | One `live.agent` | `expand[]` |
| `/agents/:id/todos` | 3 | List of `live.todo`; `:id` may also be an orchestrator | `limit`, `starting_after` |
| `/changes` | 1 or 2 | List of changed records and deleted ids | `since`, `orchestrator`, `scope`, `project`, `machine`, `harness`, `limit` |

## Size limits

Characters of JSON data, without the envelope and without `expand[]`.

| Answer | Default and highest `limit` | Limit in characters |
| --- | --- | --- |
| One `live.orchestrator` | | 1,000 usual, 1,600 longest |
| One `live.agent` | | 1,200 usual, 1,600 longest |
| One `live.todo` | | 300 usual, 600 longest |
| Level 1 | 10, 50 | 6,000 for the 6 of the example |
| Level 2 | 20, 100 | 24,000 for 20 usual records |
| Level 3, todos | 50, 50 | 30,000 for 50 of the longest |
| Changes | 50, 100 | 24,000 for 20 usual records |

"Usual" is a record with ids of their real length, one Issue and a title of 50 characters. Counted that way on 2026-12-25, an orchestrator is 949 characters, an agent 1,076 without a report and a todo 265. "Longest" is a record with every text at its limit: 120 characters for a title or an activity, 300 for the title of a todo, and 5 Issues for an orchestrator. A longer title is cut and ends in "…".

The example of 6 orchestrators with 35 agents each: about 1,050,000 characters today (calculated), at most 6,000 at level 1.

## Decisions

- [Level of each request](decisions/D01-level-of-each-request.md)
- [Names of the records and their fields](decisions/D02-names-of-the-records-and-their-fields.md)
- [States and counts](decisions/D03-states-and-counts.md)
- [Ids of queued agents](decisions/D04-ids-of-queued-agents.md)
- [Changes come from stored times](decisions/D05-changes-come-from-stored-times.md)
- [Fields a person may not see](decisions/D06-fields-a-person-may-not-see.md)
- [Todos of Claude workers](decisions/D07-todos-of-claude-workers.md)

## Phases

| Phase | Name | Issues | Brief | Size | Needs |
| --- | --- | --- | --- | --- | --- |
| 1 | Todo progress of workers | PROJ-1377 | briefs/01-todo-progress-of-workers.md | Small | |
| 2 | Live record contract | PROJ-1378 | briefs/02-live-record-contract.md | Medium | |
| 3 | Live record requests | PROJ-1378 | briefs/03-live-record-requests.md | Large | 2 |
| 4 | Changes since a cursor | PROJ-1379 | briefs/04-changes-since-a-cursor.md | Medium | 3 |
| 5 | Command line and MCP | PROJ-1380 | briefs/05-command-line-and-mcp.md | Medium | 3, 4 |
| 6 | Browser data | PROJ-1414 | briefs/06-browser-data-and-home-refresh.md | Medium | 4, 5 |
| 8 | Home refresh | PROJ-1381 | briefs/08-home-refresh.md | Medium | None |
| 10 | Removal of the old live view | PROJ-1380 | briefs/10-old-live-view-removal.md | Small | 3 to 6 |
| 9 | Read time of the Home snapshot | PROJ-1383 | briefs/09-home-snapshot-read-time.md | Large | None |
| 11 | Sessions of sub-agents on a shared connection | PROJ-158 | briefs/11-sub-agent-sessions.md | Small | None |
| 7 | Live records guide | PROJ-1382 | briefs/07-live-records-guide.md | Small | All, released |

Fleet workers write Phases 1 to 6, 8, 9 and 10. Phase 7 needs the release and access to 876 Projects, so the orchestrator writes it. `runbook.md` has the branches and the release steps.

## Out of scope

- The look of the Agents page and of the card on Home. They keep reading full sessions until the owner's redesign, because the card shows attempts, milestones and stages that the live records leave out on purpose.
- The slow Home snapshot, PROJ-1383. It needs the production database.
- Sections of Home that load on their own, PROJ-1196, in the plan "Instant app loading".
- Tokens and cost. The plan "AI usage and cost accounting" (PROJ-1309) can add an expandable `usage` to both records.
- Cloud agents. They stay handoffs, as in the live view today.

## Risks

- **Counts could reveal hidden work.** Every count and every expanded record passes the same Project check as the list. Phase 3 tests it at the API.
- **Two plans change the same MCP files.** "Leaner agent calls" edits `mcp/src/operations/catalog.ts` and `mcp/src/gateway/`. The orchestrator merges the base branches into `feature/live-view-data`, and each phase merges that branch before its pull request.
- **The plan starts from an unreleased branch.** `feature/low-friction-agent-launches` is not on main. This plan is released with it or after it, never before it.
- **Old tools call the removed route.** Between the API release and the rebuild of the tools, `eight76 live` fails with "not found". Nothing else uses that route.
- **Counts read an orchestrator's whole history.** One that ran for days can have hundreds of agents. Phase 3 counts in the database for level 1, and tests that the number of statements does not grow with the history.

## Verification

- Each phase runs the test files its Brief names and the typecheck of the packages it touches.
- A size test builds the example of 6 orchestrators with 35 agents and checks the limits above.
- After the release, `research/measure-reads.mjs` runs again with the new requests, and both tables go into a report.
