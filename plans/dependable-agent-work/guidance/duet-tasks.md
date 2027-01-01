# Tasks for Claude Duet

**Changed on 2027-01-01, 13:40 UTC: Claude Duet carries out Phases 1, 2, 4 and 6 only.** Our own workers do all the others, also where the prompt or this file says otherwise. Duet finishes its four phases, acts on the comments there, and starts nothing else from this list.

One chat starts these as separate tasks, four at a time: 1, 4, 2 and 6 first. Each has its own branch, made from the newest `feature/dependable-agent-work`, and its own pull request into it. The orchestrator may add rows; read the list again whenever a task ends.

| Phase | Work | Start | Branch | Brief |
| --- | --- | --- | --- | --- |
| 1 | Rights over sessions and machine commands | Now | `feature/dependable-agent-work-01-session-rights` | `01-rights-over-sessions-and-machine-commands.md` |
| 2 | True record of an ended session | Now | `feature/dependable-agent-work-02-session-ends` | `02-true-record-of-an-ended-session.md` |
| 3 | True answers about sessions and plans | Taken by our own workers. Do not start | `feature/dependable-agent-work-03-true-answers` | `03-true-answers-about-sessions-and-plans.md` |
| 4 | Launch rules that hold | Now | `feature/dependable-agent-work-04-launch-rules` | `04-launch-rules-that-hold.md` |
| 5 | Access and time limits of workers | Taken by our own workers. Do not start | `feature/dependable-agent-work-05-worker-limits` | `05-access-and-time-limits-of-workers.md` |
| 6 | Reports and secrets of workers | Now | `feature/dependable-agent-work-06-reports-and-secrets` | `06-reports-and-secrets-of-workers.md` |
| 7 | Safe setup and working checks | Taken by our own workers. Do not start | `feature/dependable-agent-work-07-setup-and-checks` | `07-safe-setup-and-working-checks.md` |
| 8 | Tool answers and repository checks | Taken by our own workers. Do not start | `feature/dependable-agent-work-08-answers-and-checks` | `08-tool-answers-and-repository-checks.md` |
| 9 | True states in the live view | Taken by our own workers. Do not start | `feature/dependable-agent-work-09-live-view` | `09-true-states-in-the-live-view.md` |
| 10 | Approval of a plan | Taken by our own workers. Do not start | `feature/dependable-agent-work-10-plan-approval` | `10-approval-of-a-plan.md` |
| 11 | Phases of a Decision | Taken by our own workers. Do not start | `feature/dependable-agent-work-11-decision-phases` | `11-phases-of-a-decision.md` |
| 12 | State of a plan from its Issues | Taken by our own workers. Do not start | `feature/dependable-agent-work-12-plan-state` | `12-state-of-a-plan-from-its-issues.md` |
| 13 | Correction of delivered plans | Taken by our own workers. Do not start | `feature/dependable-agent-work-13-delivered-plans` | `13-correction-of-delivered-plans.md` |
| 14 | Rights over machines and worker access | Taken by our own workers. Do not start | `feature/dependable-agent-work-14-machine-rights` | `14-rights-over-machines-and-worker-access.md` |
| 15 | Rules of a launch without an answer | Taken by our own workers. Do not start | `feature/dependable-agent-work-15-rules-without-answer` | `15-rules-of-a-launch-without-an-answer.md` |

Each time one is marked ready, start the next of 5, 7, 3, 8, 9. The credit is $75 for each 24 hours, so a finished phase is worth more than two half-finished ones.

Phases 10 to 13 were added on 2027-01-01. After 1, 4, 2 and 6 the order is 10, 11, 5, 7, 3, 8, 9. Phases 12 and 13 go before the rest as soon as they may start. This order also holds where the prompt names fewer phases.

Phase 12 makes its branch from the branch of Phase 10 and merges the branch of Phase 11 into it. Phase 13 makes its branch from that of Phase 12. Their pull requests still go into `feature/dependable-agent-work`, and say at the top which ones come first. Merge a later repair of an earlier phase into your branch when it arrives. Never squash or rebase these branches.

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
- `delivery.plan-import.ts`: Phase 3 changes step 9 (reports), Phase 11 step 8 (Decisions), Phase 12 adds one call at the end.
- `delivery.status-cascade.ts`: Phase 10 removes the acceptance of Decisions at the start, Phase 12 adds the entry for Issues.
- `delivery.plan-reconcile.ts`: Phase 10 removes the old acceptance, Phase 13 does the rest.
- `delivery.decision-inbox.ts`: Phase 11 changes `describeDecisionScope`, Phase 13 the list.
- `sdk/src/guidance/seed.ts`: Phase 10 changes the rules about approval, Phase 11 the text about the planning folder.
- `cli/src/plans.ts`: Phase 10 adds `approve`, Phase 11 changes the file of a Decision, Phase 13 `reconcile`.
- `agent-session.service.ts`: Phase 12 adds one call where a session moves its Issue.
- Before you mark a pull request ready, take in the newest `feature/dependable-agent-work`.

## Added on 2027-01-01, 16:15 UTC

| Phase | Work | Start | Branch | Brief |
| --- | --- | --- | --- | --- |
| 16 | Repairs from the reviews | When phases 1 and 6 are in `feature/dependable-agent-work` | `feature/dependable-agent-work-16-review-repairs` | `16-repairs-from-the-reviews.md` |
