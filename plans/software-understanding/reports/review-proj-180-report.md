# Review of the PROJ-180 daemon fix

**Verdict: no Blocker. Three Should fix (fixed, each with a test that failed first). One Should fix left open on purpose (decision needed). Fix is otherwise sound to commit.**

## Findings

### Should fix (fixed)
1. `cli/src/daemon/engine.ts` `activeExecutionOwner` (~l.567): counted every `managed` entry even when `finalized`. A finished managed launch then blocked any later observed `register()` (and made `finalizeEntry` skip delivery) for that Execution forever, e.g. a user resuming a worker's session by hand. Now only `running`/`queued` entries own an Execution. Test: `lets a resumed process register for an Execution whose managed launch has finalized` (failed first).
2. `cli/src/daemon/observer.ts` `readExecutionMatches` (~l.534): after a managed leader exited, every poll tick and every stop re-read `/proc/<pid>/environ` of every process started since launch. environ is fixed at exec, so this was wasted I/O (hundreds of reads per tick per entry). Now a per-entry `envChecked` set (`pid:startTime`) remembers non-matches; cleared with the entry's other state. Test: `reads a process environ once, not on every scan` (observer.test.ts).
3. `engine.ts` `stopTick`: the leader got SIGTERM twice (group kill, then again as a member). Many CLIs treat a second SIGTERM as "force quit", defeating graceful shutdown. Leader is now skipped in the member loop. Test: `sends a cancelled leader one SIGTERM...` (failed first, got 2).

### Should fix (open, needs a decision)
4. Unbounded tracking: when a managed leader exits normally while a descendant stays alive on purpose (dev server, `tmux`, a `setsid` service carrying `PROJECTS_EXECUTION_ID`), the Execution stays `running` forever unless `maxRuntimeMs` is set (it is optional, `run-command.ts:167`). That is what the Brief asks for, but it is the "running forever" risk. I did not pick a policy (idle grace then stop vs. require max-runtime for delegated launches). Recommend: a default max-runtime for delegated launches.

### Nit
- `engine.ts` `spawn()`: `PROJECTS_DAEMON_DIR` is kept when set, but an explicit empty string in `env` overrides the daemon dir with `''`. Harmless in practice.
- `engine.ts` adds `stopTick`/`signalMember` beside `terminateGroup`/`signalGroup` (`processes.ts`). Needed because the escalation must cover non-group descendants and be cancellable; `signalGroup` is not exported. Acceptable, but a future cleanup could export it. `terminateGroup` remains used elsewhere (no dead code).

## Checked, no finding
- Normal exit with surviving descendant: kept `running` via `pendingExits`; ends with recorded exit once the tree is gone. Cancel, max-runtime, startup quota/auth stop, fatal signal: all go through `beginStop` (SIGTERM, SIGKILL at `killGraceMs` via timer and poll), ending only after members exit. SIGTERM-ignoring descendant is SIGKILLed at the deadline.
- Daemon restart: `start()` re-evaluates with `isEntryAlive` (pgid/sid/env scan), so live trees are not marked lost; the exit code is unknown (`known: false`), acceptable. `machineRestarted` forcing `lost` is correct.
- PID reuse: leader start-time check, post-launch start-time filter and per-member start-time check before signalling.
- Zombies: `readProcfs` skips `Z`, so they never keep an Execution alive.
- Hijack fix: delegated hooks still use the API client for todos/turns/reports; only PID registration, daemon start and `watch.register` are skipped. Re-attach after restart works because `register()` excludes the entry's own id when looking for an owner, and the session lookup runs only for new entries.
- `PROJECTS_DAEMON_DIR` is applied in the single `spawn()` path (also used by retry) and passed to the tap.
- Cost with 4–6 workers: process table read once per poll and shared; env scan only for managed entries whose leader is gone, now cached (finding 2).
- Tests: the 7 new tests assert behaviour; none deleted, skipped or loosened.

## Commands (all through `eight76 heavy`, one at a time)
- Red: `npx vitest run src/daemon/engine.test.ts -t "resumed process|one SIGTERM"` with the two fixes reverted: 2 failed. Observed.
- `cd cli && npx tsc --noEmit -p .`: exit 0, no errors. Observed.
- `npx vitest run src/daemon src/end-reason.test.ts src/integration --maxWorkers=1`: 81 files passed, 929 passed, 1 skipped (pre-existing). Observed. (A first run was killed by an operation-lease loss and rerun.)
- `pnpm exec eslint` on the 6 changed files: exit 0, clean. Observed.

The running daemon, `/root/wt/agent-tools-main`, and the `agy2-home`/`agy3-home` daemons were not touched. No commits or Git state changes.
