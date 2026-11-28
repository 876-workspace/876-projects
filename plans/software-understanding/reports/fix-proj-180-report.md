# PROJ-180: an Execution ends only when its process has exited

## Outcome

Fixed the root cause that marked two live `agy2-neon-xhigh` workers (`agex_fdde788bc1fc4e9e9b02d8bda49bba07` and `agex_875a55eefdf54b0fab22cc7fd1e3de6e`) as `exited` / `exited-without-report` with synthetic recovery reports while their `agy.real` processes kept running, and closed the underlying process-group / descendant supervision gap so an Execution ends only after its process and every descendant / process-group member have exited (or been stopped by the daemon).

Note: `projects_read(resource: "issue", refs: ["PROJ-180"], view: "detail")` returned `PROJ-180: not found` under the delegated worker credential; the observed case was verified directly (read-only) from `/root/.876/daemon/journal.jsonl`, `/root/agy2-home/.876/daemon/journal.jsonl`, `/root/agy2-home/.876/daemon/daemon.log`, and the two worker run logs in `/root/.876/daemon/runs/`.

## Root cause with evidence

### 1. Observed PROJ-180 incident (split-brain profile-HOME daemon + nested `claude` hook hijacking the managed Execution)

Both affected workers ran `fix-proj-173.md` under profile `agy2-neon-xhigh` (`profile.env = { HOME: "/root/agy2-home" }`), launched by the main daemon (`/root/.876/daemon`, pid `257164`):

- **Worker 1 (`agex_fdde788bc1fc4e9e9b02d8bda49bba07`)**: spawned at `2026-11-26T23:48:23.479Z` (pid `310257`, `agy.real`, `cwd: /root/wt/agent-tools-main`).
  - At `23:52:47` (step 112 in `/root/.876/daemon/runs/agex_fdde788bc1fc4e9e9b02d8bda49bba07.log`, ~4m24s in), the worker ran `CLAUDE_CONFIG_DIR=/root/.claude timeout 30 claude -p /usage --output-format json </dev/null` (pid `312796`), and at `23:54:28` ran `claude2` (pid `314758`).
  - At `23:53:22.164Z` (4m59s after launch), `/root/agy2-home/.876/daemon/journal.jsonl` (lines 4–7) recorded `pid:312796:5734765` (`nativeRef: "claude-code:3cf20298-..."`) as `process.exited` -> `report.recovery_submitted` (`agexrpt_dde58ac6cc304467a0da498c5575b1f8`) -> `process.finalized` (`runtimeStatus: "exited"`, `endReason: "exited-without-report"`).
  - Meanwhile, the real `agy.real` worker (pid `310257`) stayed alive in `/root/.876/daemon` until cancelled at `00:03:02.206Z` (~10 minutes later), with every heartbeat in `/root/.876/daemon/journal.jsonl` failing with `projects/runtime-status-terminal: Execution agex_fdde788bc1fc4e9e9b02d8bda49bba07 already ended as exited; its process status cannot change.`
- **Worker 2 (`agex_875a55eefdf54b0fab22cc7fd1e3de6e`)**: spawned at `2026-11-26T23:55:14.746Z` (pid `316151`, `agy.real`, `cwd: /root/wt/agent-tools-main`).
  - At `23:58:50` (step 104 in `/root/.876/daemon/runs/agex_875a55eefdf54b0fab22cc7fd1e3de6e.log`), the worker ran `claude -p /usage` (pid `319423`), and at `23:59:19` ran `claude2` (pid `319816`).
  - At `23:59:26.316Z` (4m12s after launch), `/root/agy2-home/.876/daemon/journal.jsonl` (lines 12–17) finalized `pid:319423:5771061` with recovery report `agexrpt_968cd8f753a3417f81e7a0c48bc6f23a` and `runtimeStatus: "exited"` / `endReason: "exited-without-report"`, while `agy.real` (pid `316151`) kept running until cancelled at `00:03:03.391Z`.

Three defects in the codebase combined to cause this:

1. **Delegated hooks registered nested subprocess PIDs and started a second daemon** (`cli/src/integration/hook-run.ts`: pre-fix lines 607–610, 924–942, 1102–1119, 1401–1429):
   - Although `hook-run.ts` already skipped ending the Execution on `session-end` when `PROJECTS_DELEGATION_TOKEN` was set (`// The delegated launcher owns the process exit outcome and token revocation`, pre-fix line 1266), `session-start` still called `registerPid()`, `startDaemonForHook()`, and `watchWithDaemon()` with the inherited `PROJECTS_EXECUTION_ID` and `PROJECTS_BRIEF_ID`.
   - When `agy2` ran `claude -p /usage`, that short-lived `claude` subprocess inherited `PROJECTS_EXECUTION_ID`, `PROJECTS_BRIEF_ID`, `PROJECTS_DELEGATION_TOKEN`, and `HOME=/root/agy2-home`. Claude's `SessionStart` hook (`eight76 hook claude-code SessionStart`) registered the short-lived `claude` PID under the parent `agy` worker's `executionId`.
2. **Managed launches with a profile `HOME` override did not propagate `PROJECTS_DAEMON_DIR`** (`cli/src/daemon/engine.ts`: pre-fix lines 764–776; `sdk/src/agent-daemon/protocol.ts:14–18`):
   - `agy2-neon-xhigh` overrides `HOME=/root/agy2-home` (`~/.876/profiles.json:133–140`). Because `Engine.spawn` did not pass `PROJECTS_DAEMON_DIR: this.options.paths.dir`, hooks/CLIs inside `agy2` resolved `daemonPaths("/root/agy2-home")` and talked to a separate split-brain daemon in `/root/agy2-home/.876/daemon` (pid `86241`) rather than the supervising daemon in `/root/.876/daemon` (pid `257164`).
3. **`Engine.register` and `Engine.finalizeEntry` allowed an observed entry to hijack and finalize an Execution already owned by another process** (`cli/src/daemon/engine.ts`: pre-fix lines 465–530 and 1430–1434):
   - `Engine.register` keyed observed entries solely by `pid:${pid}:${startTime}` without checking whether `params.executionId` was already owned locally by a managed/running entry (so the same hijack would also occur on a single daemon, e.g., on `agy1` if it ran `claude -p /usage`) or remotely by a `projects`-managed launch / another machine / another live PID.
   - `Engine.finalizeEntry` only skipped terminal delivery for `externalT3Owned` (pre-fix lines 1430–1434), so when the short-lived `claude` PID exited 3–8 seconds later, `Engine.poll` (`!isProcessAlive`, pre-fix lines 1090–1097) triggered `markExited` -> `finalizeEntry`, filing a synthetic recovery report and marking the live `agy` Execution `exited` / `exited-without-report` (`cli/src/end-reason.ts:542–546`, `cli/src/daemon/classify.ts:136–144`).

### 2. Process-group / descendant supervision gap

Even for the legitimate owning entry itself, `Engine` ended the Execution as soon as the single leader PID exited:

- `cli/src/daemon/engine.ts` (pre-fix lines 814–818): `child.exited.then(...)` called `markExited` immediately without checking whether members of its process group (`pgid`/`sid`) or descendants were still alive.
- `cli/src/daemon/engine.ts` (pre-fix lines 367–373 in `start()` and 1090–1097 in `poll()`): only checked `isProcessAlive(entry.pid, entry.startTime)`, ignoring surviving process-group members or descendants.
- `cli/src/daemon/engine.ts` (pre-fix lines 972, 1084, 1104): `cancel()`, startup quota/auth stop, and `max-runtime` fired `terminateGroup(entry.pid, killGraceMs)` asynchronously and finalized immediately once the leader exited, even if a descendant ignored `SIGTERM` or ran in another process group/session.

## Work performed & failing-first reproduction

Before changing any production code, added 7 reproduction tests covering every part of the failure chain and ran them via `eight76 heavy`:

Command:
```bash
cd /root/wt/proj168/cli && eight76 heavy --class test --key proj-180-repro -- npx vitest run src/daemon/engine.test.ts src/integration/hook-lineage.test.ts --maxWorkers=1
```

Observed failing-first result (`exit 1`, `7 failed | 32 passed`):
1. `engine.test.ts` — `does not end a running managed Execution when a short-lived child registers via watch.register under the same executionId`: **FAILED** (`received { runtimeStatus: "exited", endReason: "exited-without-report", exitCode: null }` while `exec:exe_1` was still running).
2. `engine.test.ts` — `does not let a second daemon finalize a projects-managed Execution owned by another process`: **FAILED** (`received { runtimeStatus: "exited", endReason: "exited-without-report", exitCode: null }`).
3. `engine.test.ts` — `passes PROJECTS_DAEMON_DIR to managed workers whose profile overrides HOME`: **FAILED** (`expected '' to be '/tmp/.../.876/daemon'`).
4. `engine.test.ts` — `keeps tracking an Execution until a descendant in its process group exits`: **FAILED** (`expected 'finalized' to be 'running'`).
5. `engine.test.ts` — `keeps tracking when a descendant moves into a new session with PROJECTS_EXECUTION_ID and the leader exits`: **FAILED** (`expected 'finalized' to be 'running'`).
6. `engine.test.ts` — `stops surviving descendants on cancel before marking the Execution cancelled`: **FAILED** (`expected 'finalized' to be 'running'`).
7. `hook-lineage.test.ts` — `does not register a pid or observed daemon watcher from a delegated worker hook`: **FAILED** (`readPidEntry` returned the child PID entry with `executionId: "agex_delegated_owner"` instead of `null`).

## Changes

- `cli/src/daemon/observer.ts`:
  - Added `'agy.real': 'agy'` to `HARNESS_ALIASES` (line 61).
  - Extended the existing process-tree owner beside `descendants()` with `liveProcessGroup()` (lines 481–526, reusing `descendants()` rather than adding a second tree walker) and `readExecutionMatches()` (lines 534–559) to find live leader, process-group/session (`pgid`/`sid`) members, tracked descendants, `PROJECTS_EXECUTION_ID` matches (for `setsid`-detached managed descendants), and transitive descendants with start-time and PID-reuse guards.
- `cli/src/daemon/engine.ts`:
  - Propagated `PROJECTS_DAEMON_DIR: this.options.paths.dir` into managed launches when not already set in `env` (`spawn()`, lines 1082–1093) so profile-`HOME` workers always talk to the supervising daemon.
  - Added `activeExecutionOwner()` (lines 567–574) and `ownedByOtherProcess()` (lines 581–608), wired into `register()` (lines 732–773) and `finalizeEntry()` (lines 1800–1801), so observed watchers cannot claim or finalize an Execution owned locally by a managed/live entry or remotely by a `projects`-managed launch, external T3 runtime, another machine, or another live PID on the same machine.
  - Added `liveMembers()`, `isEntryAlive()`, `stopTick()`, `beginStop()`, and `handleChildExit()` (lines 408–565, 1148–1181), wired into `start()` (lines 623–634), `cancel()` (line 1324), `poll()` (lines 1381–1476), `watchReport()` (lines 1484–1503), `markExited()` (lines 1587–1593), `prepareRetry()` (lines 1029–1031), and `stop()` (lines 690–695):
    - When a managed leader exits normally while descendants/process-group members are alive, `Engine` records `pendingExits` and keeps `phase: 'running'` until every descendant exits.
    - When an end comes from `cancel()`, `max-runtime`, startup quota/auth stop, or a fatal signal on the leader (`exit.signal !== null`), `Engine` stops the process group and all surviving descendants (`SIGTERM` -> `SIGKILL` after `killGraceMs`, verifying `startTime` before signaling) and finalizes only after all of them have exited.
    - `start()` skips live in-process children/pending exits and checks `isEntryAlive()` on replay so a daemon restart does not mark an Execution `lost` while its process-group descendants are still alive.
- `cli/src/integration/hook-run.ts`:
  - Skipped `registerPid()`, `startDaemonForHook()`, `updatePidEntry()`, and `watchWithDaemon()` when `PROJECTS_DELEGATION_TOKEN` is present (lines 607, 926–928, 1107–1109, 1412–1440), matching the existing `session-end` ownership rule (line 1273).
- `cli/src/daemon/engine.test.ts`:
  - Added the 6 PROJ-180 integration tests under `describe('PROJ-180: Execution ends only when its process and descendants exit', ...)` (lines 1221–1502).
- `cli/src/daemon/observer.test.ts`:
  - Added `agy.real` alias coverage (line 428) and unit tests for `liveProcessGroup()` including leader-exit and leader-PID-reuse cases (lines 535–601).
- `cli/src/integration/hook-lineage.test.ts`:
  - Added test verifying delegated worker hooks do not write a PID entry or register an observed daemon watcher (lines 387–419).

## How it works now

1. A managed worker launched with a profile `HOME` override (such as `agy2-neon-xhigh`) inherits `PROJECTS_DAEMON_DIR` pointing to the supervising daemon, so it never spawns or talks to a split-brain daemon in `agy2-home/.876/daemon`.
2. Hooks firing inside a delegated worker (including nested harness subprocesses like `claude -p /usage`) do not register PID files, spawn a daemon, or call `watch.register`.
3. Even if an observed `watch.register` arrives for an `executionId` owned by a managed launch, another live PID, external T3, or another machine, `Engine.register()` ignores it and `Engine.finalizeEntry()` refuses to deliver terminal mutations for it.
4. For any supervised Execution, `Engine` only calls `markExited()` once the leader PID and every live member of its process group/session and descendant tree have exited. On cancel, max-runtime, startup stop, or fatal signal to the leader, `Engine` signals and escalates (`SIGTERM` -> `SIGKILL` after `killGraceMs`) across the entire surviving tree and finalizes only after they have exited.

## Verification

All heavy commands were executed one at a time via `eight76 heavy` in `/root/wt/proj168`:

1. Failing-first reproduction (before production edits):
   - Command: `cd /root/wt/proj168/cli && eight76 heavy --class test --key proj-180-repro -- npx vitest run src/daemon/engine.test.ts src/integration/hook-lineage.test.ts --maxWorkers=1`
   - Result: **failed as expected (exit 1)** — `2 failed` files, `7 failed | 32 passed (39)` (all 7 new PROJ-180 reproduction tests failed).
2. TypeScript typecheck (after fix):
   - Command: `cd /root/wt/proj168/cli && eight76 heavy --class check --key proj-180-tsc -- npx tsc --noEmit -p .`
   - Result: **passed (exit 0)** — 0 errors.
3. Required daemon + end-reason test suite (after fix):
   - Command: `cd /root/wt/proj168/cli && eight76 heavy --class test --key proj-180-daemon -- npx vitest run src/daemon src/end-reason.test.ts --maxWorkers=1`
   - Result: **passed (exit 0)** — `72 passed (72)` test files, `794 passed | 1 skipped (795)` tests (the 1 skipped test is the pre-existing opt-in live usage probe test).
4. Hook integration tests (after fix):
   - Command: `cd /root/wt/proj168/cli && eight76 heavy --class test --key proj-180-hooks -- npx vitest run src/integration/hook-lineage.test.ts src/integration/integration.test.ts --maxWorkers=1`
   - Result: **passed (exit 0)** — `2 passed (2)` test files, `72 passed (72)` tests.
5. ESLint on changed files only:
   - Command: `cd /root/wt/proj168 && pnpm exec eslint cli/src/daemon/observer.ts cli/src/daemon/observer.test.ts cli/src/daemon/engine.ts cli/src/daemon/engine.test.ts cli/src/integration/hook-run.ts cli/src/integration/hook-lineage.test.ts`
   - Result: **passed (exit 0)** — 0 errors, 0 warnings.

## Not done / Notes for the orchestrator

- Per instructions, no commits, pushes, Git state changes, or MCP writes (`projects_write`) were performed, and the live daemons and `/root/wt/agent-tools-main` were not touched or rebuilt.
- **Operational note**: two stale split-brain daemons are currently running on `hz-main` from earlier `agy2-home` / `agy3-home` hook invocations (`pid 86241` for `/root/agy2-home/.876/daemon` and `pid 86799` for `/root/agy3-home/.876/daemon`). Once this fix is merged and the CLI/daemon is rebuilt during a maintenance window when no workers depend on it, those two extra daemons can be stopped cleanly so only `/root/.876/daemon` runs.
