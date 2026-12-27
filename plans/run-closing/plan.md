# Closing of Issues and Runs

Base: `main`
Integration branch: `fix/run-closing`
Plan Issue: PROJ-1485. It also covers PROJ-1456.

## Summary

Two faults at the end of a delivery. A Run stays open for weeks after its Issue is done. And an Issue whose work was cancelled can be closed with a Run.

## Current evidence

| Area | Today | Where |
| --- | --- | --- |
| Open Runs | On 2026-12-27, 150 of 186 open Runs belonged to an Issue that was done | PROJ-1485 |
| Decision to close | `decideRunClosure` decides well, but is asked only when an Issue closes, a Run finalizes or a session ends | `apps/api/src/modules/delivery/delivery.run-auto-close.ts` |
| Issues closed by finalize | Those the pull request lists. Commit `a69e2cbbc` made it so. The state of their work is not looked at | `apps/api/src/modules/delivery/delivery.run-closeout.ts` |

## Phases

| Phase | Name | Issue | Needs | Brief |
| --- | --- | --- | --- | --- |
| 1 | Runs and Issues closed by the state of their work | PROJ-1485 | none | briefs/01-runs-and-issues-closed-by-the-state-of-their-work.md |
| 1a | Last work on an Issue in any Run | PROJ-1456 | 1 | briefs/01a-last-work-on-an-issue-in-any-run.md |
| 1b | Hourly jobs in the Worker tests | PROJ-1485 | 1 | briefs/01b-hourly-jobs-in-the-worker-tests.md |

## Verification

The orchestrator runs the sweep on a copy of the live database as a dry run and reads what it would close. The release waits for the owner.
