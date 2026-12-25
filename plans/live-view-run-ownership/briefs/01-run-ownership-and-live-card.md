# Run ownership and the live card

Issue: PROJ-1385 · Report: `plans/live-view-run-ownership/reports/01-run-ownership-and-live-card.md`

## Objective

An orchestrator that starts on an Issue owns its Run and workers, and the live view shows that Run once.

## Current code

- `apps/api/src/modules/agent-sessions/agent-session.service.ts`, `start`: with `existingByRef`, a session that names other work is moved with `resolveRootRun`, `moveSessionTasks` and `moveInProcessSubagents`. Other top-level sessions on that Run are not looked at.
- `apps/api/src/modules/delivery/delivery.repository.ts`, `updateExecutionIfStatus`: the takeover of earlier top-level sessions, with its 90-second activity check, its `Taken over by Execution …` reason, `expirePendingAccessRequests` and the `execution.interrupted` event.
- `src/features/agents/agents-page.tsx`: `eligibleRoots` becomes one `AgentSessionRow` each, through `groupSessionsByUser` or `groupSessionsByMachine`.
- `src/features/agents/presence/adapter.ts`: `toPresenceCard` and `workflowShape`. `live-scope-card.tsx` takes the first execution without a parent as the lead. `agent-row.tsx` already marks a nested orchestrator.
- `src/features/home/home-dashboard.tsx` and `src/features/home/live-agents.tsx`: Home's own list of live sessions.

## Requirements: ownership

When a session with the role `orchestrator` and no parent starts on, or moves to, an Issue's Run, look at every other open top-level session of that Run that belongs to the same user:

| Earlier session | Result |
| --- | --- |
| No activity of its own for 90 seconds | It ends as taken over, with the reason and event the existing rule uses. Its open workers move under the new session |
| Active within 90 seconds | It stays open and keeps its workers |
| Belongs to another user | Not touched |
| On another Run | Not touched |

- [ ] A process heartbeat is not activity. Use the field that records the session's own turns or calls, and name it in the report. If only heartbeats can be told apart by a wrong field today, say what you found.
- [ ] The Run stays open, and no worker is stopped, interrupted or loses its Brief, claim or report link.
- [ ] No process is signalled. Ending the record must not reach the daemon's cancel path, which stops a person's terminal.
- [ ] Reuse the existing takeover code: move it to one function that both paths call. Everything happens in the transaction that moves the session, under the Run lock the existing rule takes.
- [ ] The answer to `start` says how many sessions were taken over and how many workers moved, in its existing notices field.
- [ ] A session that starts again on its own Run changes nothing else.

## Requirements: live card

- [ ] Top-level sessions with the same `runId` make one card for each person, on the live view and on Home. Without a `runId` a session has its own card.
- [ ] The lead is the live orchestrator with the newest activity of its own. The other sessions are rows on the card, marked as orchestrators, with their workers under them. Each row still opens its session.
- [ ] Group before grouping by machine: the card sits under its lead's machine, and names no machine wrongly for the other rows.
- [ ] The "running" and "stalled" counts still count sessions, not cards.
- [ ] `workflowShape` must not call the card a chain only because an orchestrator on it has workers.
- [ ] One helper beside `isLiveSession` does the grouping, and both pages use it. No new colours, spacing or components.

## Tests

See each fail first.

- API: a row of the ownership table each, a worker that keeps its Brief and claim, and a second start by the same session. Use the existing mocks, and an integration case if the neighbouring tests have one.
- Web: three sessions on one Run make one card with the right lead; two Runs make two cards; two people on one Run make two; an idle lead with an active second session swaps the lead; all workers are listed once. The cases in `independent-orchestrators.test.tsx` use one Run for unrelated launches: give them different Runs, and keep what they check.

## Constraints

- Follow `AGENTS.md`. Change nothing else. Another worker is changing when Runs close by themselves (`plans/runs-left-open`): don't change that.
- Port 5432 on this machine is a live database. Never connect to it. A throwaway PostgreSQL runs on 127.0.0.1:55438 for the integration suites.
- Don't call `eight76 cancel` or `projects_session` on any session but your own.
- Don't commit, push, switch branches or start other agents.

## Verification

- The test files you changed and those beside them, run in parallel where they don't depend on each other
- Type checks of `apps/api` (`NODE_OPTIONS=--max-old-space-size=8192`), the web app and `sdk`
- ESLint on the changed files

## Deliverables

The uncommitted change and the report: cause, fix, changed files, and a row per check with the result you saw.
