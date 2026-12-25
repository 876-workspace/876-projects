# Runs that close with their Issues

Issue: PROJ-1353 · Report: `plans/runs-left-open/reports/01-runs-that-close-with-their-issues.md`

## Objective

A finished Run closes by itself, a person's orchestrator can close one whose sessions are gone, and one command clears the Runs already left open. Follow D01.

## Current code

- `apps/api/src/modules/delivery/delivery.finalization-service.ts`, `completeRun(organizationId, runId, body, humanUserId, systemInterruption, transaction, systemActor)`. `systemActor` completes a Run on the server's behalf. Run finalize uses it.
- `apps/api/src/modules/issues/issues.service.ts`, about line 2640: after a status change it calls `cascadeGoalsSafely`, then `runningSessionsSafely` for a closed Issue. Bulk status changes do the same at about line 2915.
- `mcp/src/handlers.ts`, about line 3093, refuses `run.complete` when the finalizing root is not the caller.
- `delivery.execution-sweep.ts` holds the periodic sweeps.

## Requirements

- [ ] Write one function that decides whether a Run may close by itself, by D01, and closes it through `completeRun` with `systemActor`. Move an `implementing` Run through the states `completeRun` needs. Never write the status directly.
- [ ] Call it after an Issue is closed, for the Runs of that Issue and the Runs whose steps or Briefs name it. A failure is logged and never fails the Issue change. Call it when the last session of a Run ends too.
- [ ] The Issue answer already names running sessions. Add the Runs it closed, as `closedRuns` with id and result, in the API, SDK type and MCP text.
- [ ] `run.complete` also accepts a caller that is an orchestrator session of the same person, or an organization admin, when every session of the Run has ended. The API makes this check, not only MCP. A worker, or another member's session, is still refused. The stored record names who closed it.
- [ ] `eight76 runs close-finished [--dry-run] [--limit <n>]` applies the function to every open Run of the organization, page by page, and prints each Run with its Issue and what happened or why it stays open. Only an organization admin or a service credential may run it.
- [ ] Reopening an Issue does not reopen a Run.

| Case to test | Result |
| --- | --- |
| Own Issue done, sessions ended, no open Brief | Completed |
| Another Issue named by a step is open | Stays open |
| A session is running | Stays open, and the answer names it |
| A Brief is ready | Stays open |
| Issue canceled | Canceled |
| Issue done, nothing ever ran | Canceled |
| `run.complete` by another member's session | Refused |

## Constraints

- Follow `AGENTS.md`: no compatibility aliases, no version fields, only tests that catch a realistic mistake.
- Keep every query inside the tenant.
- Claude Duet may change the same delivery files in Phases 6 to 12 of `plans/low-friction-agent-launches`. Keep the edits to existing functions small.
- Port 5432 on this machine is the live database. Never connect to it. For database tests start a private Postgres 18 on another port and remove it afterwards.
- Don't commit, push or start other agents.

## Verification

- The API tests of `delivery`, `issues` and `agent-sessions`, and the database tests that cover the new queries.
- The CLI test of the new command and the MCP tests of Runs and Issues.
- Type checks of the API (8 GB), SDK, CLI and MCP.

Run independent checks at the same time. Report each result as seen.

## Deliverables

The uncommitted change and the report.
