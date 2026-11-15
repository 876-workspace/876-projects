# Cleanup and safe-stop rules

A long-running fleet host runs agent harnesses alongside developer editors, terminal multiplexers, local databases, and CI-style heavy jobs. Cleanup in 876 Projects is intentionally conservative: it protects the daemon and interactive user sessions while deterministically reaping orphaned daemon launches, owned dev servers, stale managed worktrees, and old run logs.

Related guides: [Fleet docs index](README.md) · [Daemon installation](daemon-install.md) · [The heavy-work queue and operation locks](heavy-queue-and-locks.md) · [Machines and the fleet view](machines-and-fleet-view.md)

---

## OOM killer priorities

Under severe memory pressure, the Linux kernel OOM killer scores processes via `/proc/<pid>/oom_score_adj`. 876 Projects biases those scores so worker bursts sacrifice themselves before the daemon:

- **Daemon protection (`cli/src/daemon/service.ts`)**: The generated `systemd` unit sets `OOMScoreAdjust=-500` (with `Restart=on-failure` and `RestartSec=5`) so the daemon stays alive to reap leftovers, flush outbox events, and report `oom` deaths.
- **Worker and heavy command targeting (`cli/src/daemon/processes.ts`)**: Both managed agent launches (`managedCommand`) and `eight76 heavy` runs wrap commands on Linux to write `WORKER_OOM_SCORE_ADJ = 500` to `/proc/self/oom_score_adj` before `exec`, exiting `75` if the write fails so workers never silently run at the daemon's protected `-500` score. Guarded commands (`dist/guard.js`) also set `/proc/self/oom_score_adj` to `500` unless `EIGHT76_GUARD_OOM=0` is set. Child processes inherit the `500` score automatically.
- **Kernel OOM classification (`cli/src/daemon/classify.ts`)**: When a managed process exits via `SIGKILL`, `kernelOomKilled` checks `journalctl -k` (falling back to `dmesg`) for `Killed process <pid>`, `oom-kill:...pid=<pid>`, or `Out of memory: Kill process <pid>` / `Killed process <pid>`. If kernel logs are unreadable, the daemon never guesses `oom` and keeps `endClass = 'killed'`.

---

## The safe-to-stop rule (`decideStop`)

Before any process can be marked reaped or proposed for stopping, `decideStop` (`cli/src/daemon/stop-rules.ts`) evaluates it against strict safety conditions using its `(pid, startTime)` identity.

### Protected processes (never stopped)

`protectedReason` (`cli/src/daemon/observer.ts`) permanently shields:

- PID `1` (`init process`) and the daemon's own PID (`876 daemon`)
- `T3 server` (`t3`, `t3-resource-monitor`), `cloudflared`, `VS Code or code-server`, `sshd`, `systemd`, `VS Code agent host`, `Codex app-server`, and `opencode serve`
- Any process whose parent chain contains `tmux`, `tmux: server`, `screen`, or `SCREEN` (`attached terminal session`), or `code` / `code-server` (`VS Code terminal`)

### Four conditions required to stop a process

An unprotected process becomes stoppable **only when all four conditions hold**:

1. **Owner ended**: Its working directory no longer exists (`cwdExists === false`), **or** it belongs to a daemon-managed launch that already ended, **or** it belongs to an observed execution whose session ended at least `SESSION_ENDED_GRACE_MS = 10` minutes (`600_000` ms) ago. Processes with an `unknown` owner whose working directory still exists are always kept (`owner unknown`).
2. **Continuous idle window**: Observed CPU usage stayed below `IDLE_CPU_PERCENT = 1`% of one core continuously for at least `IDLE_WINDOW_MS = 10` minutes (`600_000` ms, tracked by `IdleTracker` across samples).
3. **No busy children**: `busyChildren === 0`.
4. **No protection match**: `protectedReason === null`.

### Automatic reap vs manual stop candidates

- **Managed processes (`owner.kind === 'managed'`)**: `decideStop` returns decision `'reap'`. The daemon automatically stops orphaned managed groups/sessions when every live member passes `decideStop`.
- **Observed processes (`owner.kind === 'observed'`)**: `decideStop` returns decision `'candidate'`. The daemon never stops observed processes automatically; instead, it publishes them in machine heartbeats as `stopCandidates` so a person or orchestrator can inspect and confirm stopping them.

---

## Cleanup cadence, triggers, and verified group termination

`CleanupService` (`cli/src/daemon/cleanup.ts`) serializes two background timers alongside on-demand commands:

| Trigger | Interval / command | Scope |
| --- | --- | --- |
| Process tick (`PROCESS_TICK_MS`) | Every `60_000` ms (`1` min) | Updates `IdleTracker`, reaps ended managed groups passing `decideStop`, reconciles `PortRegistry`, refreshes `stopCandidates` |
| Periodic cleanup scan (`CLEANUP_SCAN_MS`) | Every `3_600_000` ms (`1` h) | Full cleanup pass across processes, ports, worktrees, branches, run logs, and disk; uploads `CleanupReport` |
| CLI manual cleanup | `eight76 fleet cleanup [--run <runId>] [--on <machine> \| --all]` | Runs immediately on local daemon or queues command on remote/all Run machines |
| API run cleanup | `POST /v1/organizations/:organizationId/delivery/runs/:runId/cleanup` | Queues `cleanup` machine commands for every host that ran Executions in `<runId>` |
| Confirmed process stop | `eight76 fleet stop <machine> <pid>:<startTime> [--yes]` | Prompts on interactive TTY unless `--yes`; daemon rechecks `(pid, startTime)` and `decideStop` before signaling |

*(To pause new managed launches on a machine without touching existing processes, use `eight76 fleet drain <machine>` and `--off` to resume admission.)*

### Verified termination sequence (`stopVerified`)

When stopping an approved target (`cli/src/daemon/cleanup.ts`, `processes.ts`):

1. **OpenCode session abort (`stopWithAbort`)**: If stopping an `opencode run --attach <url>` client, attempts `POST /session/:id/abort` on the local `opencode serve` for matching directory first.
2. **Tuple verification**: Re-reads `/proc` to verify `(pid, startTime)` matches before every signal so OS PID reuse cannot hit an unrelated process.
3. **Graceful group termination (`terminateGroup` / `settleManagedGroup`)**: Sends `SIGTERM` to the process group (`-pgid`, or the individual PID if not group leader), waits up to `KILL_GRACE_MS = 10_000` ms (`10` s), and sends `SIGKILL` to any remaining survivors.

---

## Dev server port tracking (`PortRegistry`)

`PortRegistry` (`cli/src/daemon/ports.ts`) prevents background dev servers spawned during runs or tests from leaking ports after work ends, while leaving user-started servers untouched:

- **Linux socket scan**: Reads `/proc/net/tcp` and `/proc/net/tcp6` for sockets in `LISTEN` state (`0A`) and matches socket inodes via `/proc/<pid>/fd`.
- **Ownership boundary**: Registers **only** listeners owned by daemon-managed process groups (`source: 'run'`) or processes carrying `EIGHT76_HEAVY_ACTIVE=1` (`source: 'heavy'`), storing state in `~/.876/daemon/ports.json`. All foreign listeners appear in cleanup reports under `kept` and are never touched.
- **Teardown**: When the owning execution ends and passes `decideStop`, registered listeners are terminated (`SIGTERM` -> `10` s -> `SIGKILL`) and removed from `ports.json`.

---

## Worktree, branch, log, and disk hygiene

### Run log retention

- `pruneRunLogs` (`cli/src/daemon/processes.ts`) keeps the newest `RUN_LOGS_KEPT = 20` `.log` files in `~/.876/daemon/runs/` and removes older files.
- The daemon's own `daemon.log` rotates at `5` MB, keeping `.1` and `.2`.

### Worktrees and branches

During full cleanup passes (`cleanup.ts`), git worktrees are classified by origin:

- `daemon`: recorded in `~/.876/daemon/owned-worktrees.json` or matching a managed entry's `cwd`
- `claude-code`: matching `/.claude/worktrees/agent-*`
- `t3`: matching `~/.t3/worktrees/<project>/<name>`
- `other`: any remaining worktree

Strict deletion boundaries apply:

- **Never removed automatically**: `pinned` checkouts (`/.projects-source/`), `attached` worktrees (any live process `cwd` or running entry inside), `dirty` worktrees (`git status --porcelain` non-empty), `locked` or `prunable` worktrees, and unmerged + unpushed worktrees/branches.
- **Auto-removed only when daemon-owned**: Clean worktrees merged into `origin/HEAD`, `main`, `master`, or configured base branches (or pushed to upstream `@{u}`) qualify as removable, **but only `origin === 'daemon'` worktrees (`git worktree remove` without `--force`) and daemon-owned merged branches (`git branch -d`) are deleted automatically**. External `claude-code`, `t3`, and `other` worktrees are only reported under `proposals`.

### Disk thresholds

- At **`>= 80%`** filesystem usage (`DISK_PROPOSE_PERCENT = 80`), cleanup reports propose running `pnpm store prune` and list unattached checkout `node_modules` directories whose timestamps have been idle for `>= 14` days (`NODE_MODULES_UNUSED_MS`). Cleanup **never** deletes `node_modules` or store caches automatically.
- At **`>= 85%`** usage (`DISK_ALERT_PERCENT = 85`), the report sets `disk.alert = true` and raises a disk alert proposal.

---

## Watchdogs, outbox, end classification, and parent notices

### Engine watchdogs (`cli/src/daemon/engine.ts`)

`DEFAULT_TIMING` coordinates runtime supervision across managed and watched executions:

| Watchdog / timer | Default | Behavior |
| --- | --- | --- |
| Process poll (`pollMs`) | `2000` ms | Tracks child liveness, output tails, report paths, and exits |
| Orphan scan (`scanMs`) | `10_000` ms | Scans PID registry (`watcher.ts`) for exited watched executions |
| Execution heartbeats (`heartbeatMs`) | `60_000` ms | Enqueues `runtime-update` heartbeats via `Outbox` |
| Admission recheck (`admissionMs`) | `15_000` ms | Rechecks queued managed launches (`DEFAULT_MIN_MEMORY_MB = 1500`) |
| Startup unconfirmed window (`startupWindowMs`) | `240_000` ms (`4` min) | Polled every `30_000` ms; journals `startup.unconfirmed` and notifies parent if unconnected without killing the process |
| Post-exit report wait (`reportWaitMs`) | `30_000` ms | Polled every `5000` ms after exit before finalizing |
| Running report stability (`reportStableMs`) | `60_000` ms | Emits `child.report-ready` once a running child's report stays unchanged |
| Kill grace (`killGraceMs`) | `10_000` ms | Grace period between `SIGTERM` and `SIGKILL` |
| Terminal retention (`retainMs`) | `24` h | Retains finalized entries in `~/.876/daemon/state.json` for `eight76 wait` |

### Durable outbox (`cli/src/daemon/outbox.ts`)

Daemon execution telemetry, heartbeats, usage observations, and cleanup records persist in `~/.876/daemon/outbox.jsonl` per execution in FIFO order. Transient delivery failures retry with exponential backoff from `1000` ms up to `60_000` ms, dropping stale deliveries after `OUTBOX_MAX_AGE_MS = 24` hours. *(Operation locks never pass through the outbox and always execute synchronously.)*

### End reasons, end classes, and parent notices

- **End reasons (`sdk/src/agent-end-reason.ts`)**: Stored agent end reasons are `usage-limit`, `auth`, `permission-denied`, `startup-timeout`, `crashed`, `timed-out`, `max-runtime`, `lost`, `oom`, `canceled`, `exited-without-report`, and `completed`, plus server-synthesized `auto-ended`.
- **Daemon end classes (`END_CLASSES`)**: `ok`, `crash`, `auth`, `killed`, `quota`, and `oom`. `formatEndNotice` (`cli/src/daemon/notices.ts`) summarizes terminal events as `876-ended: <endClass> ...`, followed by `evidence:` and `work:` change/report lines.
- **Parent execution notices (`sdk/src/notices.ts`, `delivery.notice-service.ts`)**: `EXECUTION_NOTICE_KINDS` comprises `child.connected`, `child.unconfirmed`, `child.exited`, `child.lost`, `child.report`, `child.report-ready`, `child.question`, `scope.violation`, `route.suspended`, `route.restored`, `policy.model-denied`, and `usage.budget-warning`. Each notice uses a deterministic `dedupeKey` (such as `terminal:<id>`, `connected:<id>`, `unconfirmed:<id>`, `report-ready:<id>`, `scope:<id>`). The daemon caches unseen notices per execution for `DAEMON_NOTICES_CACHE_TTL_MS = 10_000` ms, and formatted blocks cap display at `MAX_DISPLAYED_NOTICES = 5`.

---

## Fleet view surfacing

In the Fleet UI (`src/features/fleet/`):

- **Cleanup panel (`machine-cleanup.tsx`)**: Lists current `stopCandidates` (`Can be stopped` with PID and exact `decideStop` reason), last cleanup pass timestamp and action/proposal counts (`done` / `proposed`), and a button that fetches detailed cleanup `proposals` on demand from `/api/delivery/fleet?machine=<id>`.
- **Agents list (`machine-agents.tsx`)**: Marks shielded entries with `Protected`, highlights matching stop candidates (`Can be stopped` via `executionId` or `pid:<pid>`), and distinguishes daemon `Managed` launches from observed sessions.
