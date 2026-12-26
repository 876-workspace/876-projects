# Clean exits at session end and in the daemon: report

Issue: PROJ-1416. The worker stopped at its usage limit before it filed a report. The orchestrator read the whole diff, ran the checks and wrote this.

## Changes

- A child that ends its session as completed without a report stays completed, and its summary says that no report was filed. A final report still decides: failed gives failed, partial gives handed off.
- The daemon ends a worker that exited with code 0 and no report as handed off, with a partial recovery report. Other endings are unchanged.
- The recovery report of a clean exit sends no notice of its own, so the parent gets one.

## Old failing tests

- Three in work-handoffs.agent-items expected In review after a finish. Commit 6142bd521 changed that on purpose: the status follows the pull request. The tests were corrected.
- Three in cli/src/integration/integration.test.ts pass since Phase 5.

## Checks

| Check | Result |
| --- | --- |
| Engine, recovery report and integration tests of the command line | 181 passed, 1 failed under load and passed four times alone, with and without this change |
| Session and report service tests | 179 passed |
| Handoff and session ending tests on a database | 69 passed |
| Typechecks of the command line and the API | Passed |

## Not run

A live worker. Checked after the release.
