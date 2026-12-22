# Progress API for cloud agents

Issue: PROJ-1182 · Report: `plans/cloud-agent-handoffs/reports/02-progress-api-for-cloud-agents.md`

## Objective

A cloud agent with only `curl` and its key can read its Briefs and report on them, and its sessions stay open while it is quiet. Follow D03, D04, D05 and D06.

## Scope

- `apps/api/src/modules/work-handoffs/`: agent routes, key check, service
- `apps/api/src/application.ts`, `apps/api/src/http/routes.ts`, `apps/api/src/http/errors.ts`, `apps/api/src/worker.ts`
- `apps/api/src/modules/delivery/delivery.execution-sweep.ts`
- `apps/api/src/modules/agent-sessions/agent-session.repository.ts`
- `apps/api/src/modules/issue-claims/issue-claim.service.ts`

## Requirements

### 1. Key check

Mount a router at `/handoff` in `buildRoutes`. It has no organization in its path. Its first middleware:

1. Reads `Authorization: Bearer pjho_…`.
2. Finds the handoff by the hash of the key.
3. Refuses a missing, unknown, revoked or expired key and a closed handoff, all with the same `401 projects/handoff-key-invalid`: "This key does not work. Ask for a new prompt." A caller cannot tell which it was.
4. Checks that the tenant is enabled and has the `delivery` module, using what `requireModules` uses, with the organization taken from the handoff.
5. Counts the request with one atomic update of `rateWindowAt` and `rateCount`; over 60 in a minute returns the existing `429 projects/rate-limited` with `Retry-After`.
6. Sets `lastContactAt`.

Confirm that `clientCompatibility` lets through a request with no client headers, as `curl` sends. If it would refuse one when `PROJECTS_MIN_CLIENT_REVISION` is set, exempt `/handoff`.

Confirm with tests that a `pjho_` key is refused by an ordinary organization route, and a `pjdt_` token by `/handoff`.

Never log the `Authorization` header or a message body. Check the request logger and Sentry scrubbing.

### 2. Routes

`:item` is the position number. A position outside the handoff returns 404.

| Request | Body | Does |
| --- | --- | --- |
| `GET /handoff` | | the handoff, each item's state, and the next item to start |
| `GET /handoff/items/:item/brief` | | the Brief as `text/markdown` |
| `GET /handoff/decisions` | | the plan's Decisions as `text/markdown`; empty text without a plan |
| `POST /handoff/items/:item/start` | none | start |
| `POST /handoff/items/:item/update` | `{ "message": "…" }` | progress; also clears blocked |
| `POST /handoff/items/:item/blocked` | `{ "message": "…" }` | blocked, with the reason |
| `POST /handoff/items/:item/finish?result=&pullRequest=` | Markdown report | finish |

- `message`: 1 to 500 characters after trimming. Collapse line breaks.
- `finish` takes `Content-Type: text/markdown`, so an agent can send a file with `curl --data-binary @report.md`. Add `express.text` for that path in `application.ts`, limit 256 KB, beside the other special cases. Refuse an empty report.
- `result`: `completed`, `partial` or `failed`; default `completed`.
- `pullRequest`: optional, checked with `canonicalExternalPullRequest`.
- Success returns `{ data: { item, next }, error: null }`. `next` is the next waiting item or `null`. Errors say in one sentence what to do.

### 3. What each request changes

| State now | `start` | `update` | `blocked` | `finish` |
| --- | --- | --- | --- | --- |
| `waiting` | `working` | starts it, then updates | starts it, then `blocked` | starts it, then `finished` |
| `working` | no change | message | `blocked` | `finished` |
| `blocked` | `working` | `working`, message | message | `finished` |
| `finished` | 409 | 409 | 409 | same report: no change; different report: replaces it |
| `released` | 409 | 409 | 409 | 409 |

Starting an item implicitly means that a forgotten `start` never loses a report. Items may be started in any order, and more than one can be open.

**Start**, in one transaction with the item row locked:

1. Find the Run: the Brief's own, else an open Run for the Issue. Reuse `openOrFindRunForIssue` and the placement used in `delivery.managed-delegation-service.ts:360-520`; do not copy it. Extract a shared function if needed. If that Run is closed, use the Issue's open Run.
2. Create the Execution through the existing repository function: role from `roleForBriefKind`, the handoff's harness and model, `status: 'running'`, `startedAt` now, no parent, `sourceRef` `work-handoff:<itemId>`.
3. Create its runtime binding: provider `handoff`, authority `external`, `runtimeStatus` `connected`, no pid, machine or heartbeat.
4. Claim the Issue with `claimIssue`, which moves it to In progress. Pass `join: true`, so an orchestrator's own claim does not block the agent.
5. Run `cascadeBriefExecutionBoundSafely`, as `createExecution` does.

An open Decision that blocks the Brief returns the existing `projects/brief-blocked-by-decision` and leaves the item `waiting`.

**Update** and **blocked** set `message` and `messageAt` on the item, `lastServerActivityAt` on the Execution, and the same activity fields that `projects_session update` writes for a note.

**Finish** calls `createExecutionReport` with status `final`, kind from the Brief, and `sourceRef` `work-handoff:<itemId>:<sha256 of the report>`, so a repeat is recognised. A changed report uses `supersedesReportId`. Then run what a local worker's final report runs, including `advanceIssuesForFinalReport`, end the Execution with the matching outcome, and release its claim. Store the pull request on the item and link it to the Issue with the existing development link function.

When every item is `finished`, close the handoff with reason `finished`. Its key keeps working for 24 hours for `GET` and for replacing a report, so allow a closed handoff in the key check for that case only.

There is no route that sets an Issue to Done, changes a Brief or creates a record elsewhere.

### 4. Cleanup jobs

Add one exported condition for provider `handoff` and use it in all of these, so their sessions are skipped:

- `endOrphanExecutions` in `delivery.execution-sweep.ts`
- `stale`, `staleChild`, `lostBinding` and `terminalBinding` in `reconcile` (`agent-session.repository.ts:500`)
- the release of lapsed claims that uses `silentSession` in `issue-claim.service.ts`

Search for other code that ends or releases by silence or heartbeat (`heartbeatAt`, `lastServerActivityAt`, `ORPHAN_SILENCE_SECONDS`), and handle or explain each one in the report.

`endRunExecutions` and `endClosedRunExecutions` still end these sessions, because the Run itself closed. When that happens, set the item to `released` if it was not finished.

`touch` sets a heartbeat on any binding that `projects` does not own. Make sure that nothing on these routes calls it.

### 5. Expiry

In the hourly `scheduled` handler in `worker.ts`, close open handoffs whose key expired more than 24 hours ago with reason `expired`, using the close function from phase 1. A handoff created without a key never expires. Process at most 100 per run, and do not let a failure stop the catalog sync.

## Constraints

- Reuse the report, claim and cascade functions. No second copy of a status rule.
- Every write is safe to repeat.
- Answers never include ids or names from outside the handoff.

## Out of scope

Commands, prompt text and screens.

## Verification

- Every route: no key, wrong, revoked, expired, closed handoff, another handoff's key. All 401, with identical bodies.
- Every cell of the table in step 3.
- `finish` twice with the same report makes one report. A second, different one supersedes it.
- `finish` with `completed`: Brief completed, Issue In review, claim released, session ended. With `failed`: Issue not moved to In review.
- An Issue already Done is never moved back.
- Cleanup: a session quiet for 3 days survives each job; an ordinary one still ends. One test per job.
- Closing the Run ends the session and releases the item.
- Expiry: closed after the grace day; one without a key untouched.
- Rate limit: request 61 returns 429, and the next minute works.
- The log output of a request contains neither the key nor the message.

```bash
pnpm --filter @876/projects-api exec vitest run src/modules/work-handoffs src/modules/agent-sessions src/modules/issue-claims src/modules/delivery
pnpm --filter @876/projects-api typecheck
```

## Deliverables

- The routes, cleanup changes and tests
- The report, with every place found in step 4 and a real `curl` transcript against a local server if one can run
