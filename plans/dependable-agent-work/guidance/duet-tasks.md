# Tasks for Claude Duet

One chat starts these as separate tasks, four at a time: 1, 4, 2 and 6 first. Each has its own branch, made from the newest `feature/dependable-agent-work`, and its own pull request into it. The orchestrator may add rows; read the list again whenever a task ends.

| Phase | Work | Start | Branch | Brief |
| --- | --- | --- | --- | --- |
| 1 | Rights over sessions and machine commands | Now | `feature/dependable-agent-work-01-session-rights` | `01-rights-over-sessions-and-machine-commands.md` |
| 2 | True record of an ended session | Now | `feature/dependable-agent-work-02-session-ends` | `02-true-record-of-an-ended-session.md` |
| 3 | True answers about sessions and plans | When a place is free | `feature/dependable-agent-work-03-true-answers` | `03-true-answers-about-sessions-and-plans.md` |
| 4 | Launch rules that hold | Now | `feature/dependable-agent-work-04-launch-rules` | `04-launch-rules-that-hold.md` |
| 5 | Access and time limits of workers | When a place is free | `feature/dependable-agent-work-05-worker-limits` | `05-access-and-time-limits-of-workers.md` |
| 6 | Reports and secrets of workers | Now | `feature/dependable-agent-work-06-reports-and-secrets` | `06-reports-and-secrets-of-workers.md` |
| 7 | Safe setup and working checks | When a place is free | `feature/dependable-agent-work-07-setup-and-checks` | `07-safe-setup-and-working-checks.md` |
| 8 | Tool answers and repository checks | When a place is free | `feature/dependable-agent-work-08-answers-and-checks` | `08-tool-answers-and-repository-checks.md` |
| 9 | True states in the live view | When a place is free | `feature/dependable-agent-work-09-live-view` | `09-true-states-in-the-live-view.md` |

Each time one is marked ready, start the next of 5, 7, 3, 8, 9. The credit is $75 for each 24 hours, so a finished phase is worth more than two half-finished ones.

## What several tasks touch

- `agent-session.service.ts`: Phase 2 changes the end of a session, Phase 3 only `retrieve`. Phase 1 stays in the routes, the controller and the owner.
- The list of ended statuses: Phase 2 owns it. Phases 3 and 9 only read it.
- `delivery.repository.ts`: Phase 2 changes the takeover only.
- `cli/src/daemon/delegations.ts`: Phase 4 changes the read of the settings. Phase 5 may delete the older launch path; it leaves the read alone.
- `rex-forwarder.ts`: Phase 5 adds the renewal and the deadline, Phase 6 repairs the event loop and the reading of reports. Keep to your part and do not move code.
- `command-channel.ts`: Phase 5. If the daemon leaves out its token there, Phase 1 adds only that.
- `mcp/src/agent-session-tools.ts`: Phase 8. Phase 1 adds only the refusal for a session that the connection does not own.
- `agent-session.service.ts` is also touched by Phase 1 (`start`, the check of rights) and Phase 5 (`moveInProcessSubagents`).
- `sdk/src/agent-lineage.ts`: Phase 7 only.
- Before you mark a pull request ready, take in the newest `feature/dependable-agent-work`.
