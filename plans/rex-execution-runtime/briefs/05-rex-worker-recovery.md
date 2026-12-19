# Rex worker recovery after daemon, Rex and host restarts

Issue: PROJ-995
Repository: 876-projects, branch `feat/rex-recovery` from the branch holding Phase 4. Do not commit.
Decisions: D02, D03, D07. Read the Phase 1 report rows 8 to 11, and Issues PROJ-109 and PROJ-112 (both about workers and daemon death); do not redo what they deliver; say in the report which parts they already cover.
Read `engine.ts` `reconcileOrphanedSessions` (1109; it skips `provider === 't3'` at about 1133), `ownedByOtherProcess` (1003), and `resume.ts`.

## Objective

Restarts never end a live Rex worker and never pretend a restarted worker kept running.

## Target shape

1. Daemon restart: `reconcileOrphanedSessions` gains a Rex branch. For each journal entry with a `rexRef` and phase `running`: `inspect(ref)`. Alive: re-attach (resume heartbeats, re-subscribe to its exit). Gone: read the exit file, then `isProcessAlive(pid, startTime)`. A result found: record it. None: end as `lost` with detail `rex block gone, no exit recorded`.
2. Rex server restart while the daemon runs: on reconnect, the same procedure for every running Rex entry. A disconnected Rex never ends workers by itself.
3. Host restart: entries come back from the journal with no live block; recorded as interrupted (`cause: 'lost'`, detail names the reboot when `/proc/stat` btime is newer than the entry start).
4. Restarted work is a new attempt on the same Execution (existing attempt model; read `sdk/src/types/agent-sessions.ts` and the attempt fields there). Never mark it as an uninterrupted process.
5. Restart owner (D07): decide from the Phase 1 report. Recommended: `resume.ts` owns restarts; the wrapper registers no OSC 7577 resume command. Update D07 to agreed (remove `OPEN:` from its title) with the evidence, or propose the alternative in the report and stop before implementing restarts.

## Tests

- Unit: each branch above with fixtures (alive, gone with exit file, gone with live pid, gone with nothing, reboot).
- Unit: Rex disconnected for 10 minutes writes no exit.
- Manual on powerhouse (report): kill the daemon mid-run and restart it; restart `rex.service` mid-run; show session state after each.

## Report

Files, tests with output, the manual results, and the final text of D07.
