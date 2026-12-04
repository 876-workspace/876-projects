# Process tracking follow-up: engine tests and offline launches

Issue: PROJ-281. Read `plans/delegation-service/reports/11-process-tracking-and-exit-reasons.md` and `02-launch-holds-and-calling-session.md` first. Do not commit.

1. `cli/src/daemon/engine.test.ts` has 4 failures: three queue/slot-limit tests and "reports a live managed worker whose observer registration was refused". Phase 2 changed the rule: the worker limit and fair share now warn and admit instead of holding. Update the three slot-limit tests to expect admission with a `MACHINE_AT_CAPACITY` or `FAIR_SHARE` warning. For the observer test, find whether the code or the test is wrong (run it on `git stash`-free `git show HEAD~8:cli/src/daemon/engine.ts` comparison if needed) and fix the right one.
2. `cli/src/daemon/offline-launch.ts` awaits `exited` only with `--wait`. Hand a launched offline worker to the running daemon's exit watch (the daemon `sweep`/registry path in Brief 11) so it is ended with a typed reason when it exits, not only at the next offline sync.
3. Add the missing sweep test: no API call when nothing changed.

Tests: `engine.test.ts`, `offline-launch` tests and `exit-reasons.test.ts`, vitest `--maxWorkers=1`. Skip typechecks.
Report: `plans/delegation-service/reports/11b-process-tracking-continued.md`, short.
