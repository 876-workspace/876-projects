---
title: Fleet cleanup, OOM priorities, and safe-stop runbook
summary: Conservative process protection rules, four-condition safe-stop logic, Linux OOM scores, dev-server port cleanup, worktree hygiene, watchdogs, and durable outbox behavior.
layer: operations
kind: runbook
sources:
  - cli/src/daemon/cleanup.ts
  - cli/src/daemon/stop-rules.ts
  - cli/src/daemon/observer.ts
  - cli/src/daemon/processes.ts
  - cli/src/daemon/classify.ts
  - cli/src/daemon/ports.ts
  - cli/src/daemon/engine.ts
  - cli/src/daemon/outbox.ts
  - cli/src/daemon/notices.ts
  - sdk/src/agent-end-reason.ts
  - sdk/src/notices.ts
replaces:
  - /root/projects/876-projects/docs/projects/fleet/cleanup-and-safe-stop.md
---

# Fleet cleanup, OOM priorities, and safe-stop runbook

**Owner:** 876 Projects Fleet Runtime.

Cleanup protects the daemon and interactive user sessions while deterministically reaping orphaned daemon launches, owned dev servers, daemon-owned merged worktrees, and old run logs.

## OOM killer priorities and classification

- **Daemon protection (`cli/src/daemon/service.ts`):** `systemd --user` sets `OOMScoreAdjust=-500` (`Restart=on-failure`, `RestartSec=5`) so the daemon survives memory pressure to flush outbox events and report `oom` kills.
- **Workers and heavy jobs (`cli/src/daemon/processes.ts`):** Managed launches and `eight76 heavy` write `WORKER_OOM_SCORE_ADJ = 500` to `/proc/self/oom_score_adj` on Linux before `exec` (exiting `75` if the write fails). Machine guard (`dist/guard.js`) also sets `500` unless `EIGHT76_GUARD_OOM=0`. Children inherit `500`.
- **Kernel OOM attribution (`cli/src/daemon/classify.ts`):** On `SIGKILL`, `kernelOomKilled` inspects `journalctl -k` (fallback `dmesg`) for kernel OOM kill lines matching `<pid>`. If kernel logs are unreadable, the daemon never guesses `oom` and keeps `endClass = 'killed'`.

## Safe-to-stop rules (`decideStop`)

### Permanently protected processes (`protectedReason`)

`cli/src/daemon/observer.ts` never stops:

- PID `1` (`init process`) and the daemon's own PID (`876 daemon`)
- `T3 server` (`t3`, `t3-resource-monitor`), `cloudflared`, `VS Code or code-server`, `VS Code agent host`, `sshd`, `systemd`, `Codex app-server`, `opencode serve`
- Any process whose ancestor chain includes `tmux` / `tmux: server` / `screen` / `SCREEN` (`attached terminal session`) or `code` / `code-server` (`VS Code terminal`)

### Four mandatory stop conditions

An unprotected process qualifies **only when all four hold**:

1. **Owner ended:** `cwdExists === false`, or it belongs to an ended daemon-managed launch, or it belongs to an observed session ended at least `SESSION_ENDED_GRACE_MS = 600_000` ms (10 min) ago. Processes with `unknown` owner and an existing `cwd` are always kept.
2. **Continuous idle window:** CPU usage `< IDLE_CPU_PERCENT` (`1%` of one core) continuously for `>= IDLE_WINDOW_MS` (`600_000` ms / 10 min).
3. **No busy children:** `busyChildren === 0`.
4. **Unprotected:** `protectedReason === null`.

Managed processes (`owner.kind === 'managed'`) receive decision `'reap'` and auto-stop once every live group member passes; observed processes (`owner.kind === 'observed'`) receive `'candidate'` and are surfaced as `stopCandidates` for manual/confirmed stop only.

## Triggers, termination sequence, and hygiene

| Trigger | Cadence / command | Scope |
| --- | --- | --- |
| Process tick (`PROCESS_TICK_MS`) | Every `60_000` ms (1 min) | Updates `IdleTracker`, reaps ended managed groups passing `decideStop`, reconciles `PortRegistry`, refreshes `stopCandidates` |
| Periodic cleanup scan (`CLEANUP_SCAN_MS`) | Every `3_600_000` ms (1 h) | Full pass across processes, ports, worktrees, branches, logs, and disk; uploads `CleanupReport` |
| Manual / run cleanup | `eight76 fleet cleanup [--run <runId>] [--on <machine> \| --all]` or `POST .../delivery/runs/:runId/cleanup` | Runs immediately locally or queues cleanup commands on target/Run hosts |
| Confirmed process stop | `eight76 fleet stop <machine> <pid>:<startTime> [--yes]` | Prompts on TTY unless `--yes`; re-verifies `(pid, startTime)` and `decideStop` before signaling |

{% steps variant="numbered" %}
{% step title="Verified group termination (stopVerified)" scope="operator" expanded=true %}
1. For `opencode run --attach <url>`, first attempts `POST /session/:id/abort` on the matching local `opencode serve`.
2. Re-reads `/proc` to verify exact `(pid, startTime)` identity before every signal to defeat PID reuse.
3. Sends `SIGTERM` to `-pgid` (or PID if not group leader), waits up to `KILL_GRACE_MS = 10_000` ms, then sends `SIGKILL` to survivors.
{% /step %}

{% step title="Dev server ports, logs, worktrees, and disk thresholds" scope="operator" expanded=true %}
- **`PortRegistry` (`cli/src/daemon/ports.ts`):** Scans Linux `/proc/net/tcp{,6}` (`LISTEN` state `0A`) mapped to `/proc/<pid>/fd` inodes. Tracks **only** listeners owned by managed process groups (`source: 'run'`) or `EIGHT76_HEAVY_ACTIVE=1` (`source: 'heavy'`) in `~/.876/daemon/ports.json`; foreign listeners stay under `kept`.
- **Logs:** `pruneRunLogs` retains the newest `RUN_LOGS_KEPT = 20` files in `~/.876/daemon/runs/`; `daemon.log` rotates at 5 MB (`.1`, `.2`).
- **Worktrees & branches:** Classifies worktrees as `daemon` (`owned-worktrees.json` or managed `cwd`), `claude-code` (`/.claude/worktrees/agent-*`), `t3` (`~/.t3/worktrees/<project>/<name>`), or `other`. Never auto-deletes `pinned` (`/.projects-source/`), `attached`, `dirty`, `locked`/`prunable`, or unmerged/unpushed trees. Auto-deletes **only** clean, merged/pushed `origin === 'daemon'` worktrees (`git worktree remove` without `--force`) and daemon-owned merged branches (`git branch -d`); external trees appear only in `proposals`.
- **Disk alerts:** `>= 80%` (`DISK_PROPOSE_PERCENT`) proposes `pnpm store prune` and lists unattached `node_modules` idle `>= 14` days (never auto-deleted); `>= 85%` (`DISK_ALERT_PERCENT`) sets `disk.alert = true`.
{% /step %}
{% /steps %}

## Engine watchdogs, durable outbox, and notices

| Timer (`DEFAULT_TIMING`) | Default | Purpose |
| --- | --- | --- |
| `pollMs` / `scanMs` | `2_000` ms / `10_000` ms | Tracks managed child liveness/tails and scans PID registry for watched exits |
| `heartbeatMs` / `admissionMs` | `60_000` ms / `15_000` ms | Enqueues `runtime-update` heartbeats; rechecks queued launches (`DEFAULT_MIN_MEMORY_MB = 1500`) |
| `startupWindowMs` / `startupPollMs` | `240_000` ms / `30_000` ms | Journals `startup.unconfirmed` and notifies parent if unconnected without killing |
| `reportWaitMs` / `reportStableMs` | `30_000` ms / `60_000` ms | Post-exit wait before recovery report; running report stability before `child.report-ready` |
| `killGraceMs` / `retainMs` | `10_000` ms / `24` h | Signal escalation grace; finalized state retention in `state.json` for `eight76 wait` |

- **Outbox (`cli/src/daemon/outbox.ts`):** Persists telemetry, heartbeats, usage observations, and cleanup records in `~/.876/daemon/outbox.jsonl` (FIFO per execution, exponential backoff `1_000` ms to `60_000` ms, `OUTBOX_MAX_AGE_MS = 24` h; operation locks bypass outbox and stay synchronous).
- **End reasons & notices:** Stored end reasons (`sdk/src/agent-end-reason.ts`): `usage-limit`, `auth`, `permission-denied`, `startup-timeout`, `crashed`, `timed-out`, `max-runtime`, `lost`, `oom`, `canceled`, `exited-without-report`, `completed`, `auto-ended`. Daemon `END_CLASSES`: `ok`, `crash`, `auth`, `killed`, `quota`, `oom`. `EXECUTION_NOTICE_KINDS` (`sdk/src/notices.ts`): `child.connected`, `child.unconfirmed`, `child.exited`, `child.lost`, `child.report`, `child.report-ready`, `child.question`, `scope.violation`, `route.suspended`, `route.restored`, `policy.model-denied`, `usage.budget-warning` (10 s daemon notice cache, capped at 5 displayed notices).

## Settings and sources

{% source path="cli/src/daemon/cleanup.ts" role="owner" /%}
{% source path="cli/src/daemon/stop-rules.ts" symbol="decideStop" role="enforcer" /%}
{% source path="cli/src/daemon/observer.ts" symbol="protectedReason" role="enforcer" /%}
{% source path="cli/src/daemon/ports.ts" role="owner" /%}
{% source path="cli/src/daemon/engine.ts" role="owner" /%}
{% source path="cli/src/daemon/outbox.ts" role="owner" /%}
{% source path="sdk/src/agent-end-reason.ts" role="owner" /%}
{% source path="sdk/src/notices.ts" symbol="EXECUTION_NOTICE_KINDS" role="owner" /%}
