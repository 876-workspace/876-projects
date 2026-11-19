---
title: Machines, fleet view, and remote heavy jobs runbook
summary: Monitor enrolled machines via heartbeats and /fleet, drain or clean hosts with eight76 fleet, and offload allowlisted verification checks with eight76 heavy --on.
layer: operations
kind: runbook
sources:
  - cli/src/daemon/machine-monitor.ts
  - cli/src/daemon/heartbeat.ts
  - cli/src/daemon/fleet-command.ts
  - cli/src/daemon/remote-job.ts
  - cli/src/heavy.ts
  - sdk/src/daemon-commands.ts
  - apps/api/src/modules/delivery/delivery.machine-service.ts
  - src/app/(app)/fleet/page.tsx
replaces:
  - /root/projects/876-projects/docs/projects/fleet/machines-and-fleet-view.md
  - /root/projects/876-projects/docs/projects/fleet/README.md
---

# Machines, fleet view, and remote heavy jobs runbook

**Owner:** 876 Projects Fleet Runtime & Delivery API.

The fleet view tracks every enrolled machine's CPU/memory/disk headroom, memory pressure (PSI), active and queued heavy jobs, operation locks, running agents, cleanup candidates, shared account quota windows, and suspended routes.

## Telemetry cadence and privacy boundaries

Each daemon reports to `POST /v1/organizations/:organizationId/delivery/machines/:machineId/heartbeat`:

- **60-second heartbeat (`HEARTBEAT_MS = 60_000`):** Runs continuously even with zero agents; returns `{ draining, repositories, commands, acceptedT3Executions }`. Quota usage collection runs every 10th tick (`USAGE_EVERY_TICKS = 10`).
- **180-second online TTL (`MACHINE_ONLINE_TTL_SECONDS = 180`):** Machines with `sampledAt` within 180 s show **Online**; heartbeats more than 60 s in the future are rejected.
- **Publish cadence:** `MachineSampler` buffers 60 samples in memory and publishes a `snapshot` on meaningful change or every 10 minutes (`SNAPSHOT_REFRESH_MS`). `processes` and `stopCandidates` send on change; `heavyStats` at most every 10 minutes; `facts` and `inventories` on change or every 6 hours.
- **Privacy guarantees:** Credential inventory (`CREDENTIAL_PATHS`) calls `stat()` only and reports `{ path, exists, mtime }` — **credential file contents are never read or uploaded**. Full `inventories` and `cleanupReport` omit from fleet-wide listings and return only on `GET /v1/organizations/:organizationId/delivery/fleet?machine=<idOrLabel>`.

| Telemetry category | Reported fields |
| --- | --- |
| Facts | `os`, `arch`, `kernel`, `cpuModel`, `cpuCount`, `totalMemoryBytes`, `diskTotalBytes`, `diskFreeBytes`, `osFingerprint`, `t3EnvironmentId`, `t3Version`, `t3LinkedEnvironments` |
| Snapshot | `sampledAt`, `cpuUtilization`, `freeMemoryBytes`, `availableMemoryBytes`, `loadAverage`, swap, Linux PSI `cpuPressure`/`memoryPressure` (0–100), disk, `processIds`, `queuedCount`, `heavy` |
| Inventories | Installed `MACHINE_TOOLS` (`node`, `pnpm`, `git`, `gh`, `claude`, `codex`, `agy`, `opencode`, `cline`, `t3`, `eight76`), `stat()`-only credential paths, `warmCheckouts` (depth 3, max 2,000 dirs / 200 checkouts) |

## Health and fleet surfaces

- **Web UI (`/fleet` and `/agents`):** `/fleet` requires the `delivery` module, `delivery.view`, and `projects-agents` flag, polling `/api/delivery/fleet` every 60 s (`Cache-Control: private, no-store`). Displays `AccountsStrip` (Next available + quota windows, stale > 1800 s), `MachineCard` (`Offline` > `Draining` > `Online`, `High` pressure when `max(memoryPressure, cpuPressure) >= 10`), `MachineAgents` (`Managed`/`Observed`/`Unknown`, `Protected`/`Can be stopped`, `T3 thread` link), `MachineQueue`, `MachineLocks`, `MachineCleanup`, and `MachineStats`. `/agents` groups lead sessions by machine with amber `Last activity` after 300 s (`QUIET_AFTER_SECONDS`).
- **CLI & Context:** `eight76 fleet` (a CLI-only command; there is no MCP tool for it) prints fleet-wide or single-machine (`--machine`) status, while MCP `projects_context` automatically appends a single-line `Machines: ...` summary.

## Operator commands and remote heavy jobs

{% steps variant="numbered" %}
{% step title="Drain, stop safe candidates, or run cleanup" scope="operator" expanded=true %}
```bash
# Pause or resume new delegations and remote heavy jobs without touching running work
eight76 fleet drain <machine>
eight76 fleet drain <machine> --off

# Stop an observed/candidate process safely by pid:startTime identity
eight76 fleet stop <machine> <pid>:<startTime> [--yes]

# Trigger immediate cleanup locally, on a target host, or across all online hosts
eight76 fleet cleanup [--run <runId>] [--on <machine> | --all]
```

Draining blocks local `delegation.start`, pauses remote command-channel polling, and rejects `eight76 heavy --on <machine>` (`projects/machine-draining`) while letting active work finish. `fleet stop` verifies `(pid, startTime)` and `PROTECTED_PROCESS_RULES` before signaling.
{% /step %}

{% step title="Offload heavy verification onto an idle fleet host" scope="operator" expanded=true %}
```bash
eight76 heavy --on build-box-1 -- pnpm typecheck
eight76 heavy --on build-box-1 --commit <sha> -- pnpm test -- cli/src/daemon/machine.test.ts
eight76 heavy --on build-box-1 -- pnpm --filter @876/projects-api build
```

1. **Strict allowlist:** Only root `pnpm` scripts `typecheck`, `test`, or `build`, at most one `--filter`/`-F`, and (for `test`) up to 20 safe positional target arguments (no shell metacharacters, `..`, or leading `-`/`/`). Cannot combine with `--lock` or `--verify`.
2. **Remote verification:** Commit (`HEAD` or 7–64 hex `--commit`) must exist on `refs/remotes/origin` (unpushed commits are rejected).
3. **Detached execution:** Submits `POST .../delivery/daemon/commands` (`kind: 'heavy_job'`, `--max-wait` `1s`–`1h`, default `20m`; server expires at `maxWaitMs + 120s`). The target daemon polls every 30 s, locates a matching warm checkout in `roots`, fetches `origin`, creates a detached worktree under `~/.876/worktrees/<id>`, runs through local `HeavyQueue` (`pnpm install --frozen-lockfile --prefer-offline` if `node_modules` missing, `EIGHT76_HEAVY_ACTIVE=1`, `shell: false`, 30 m default / 1 h max timeout, 32,768-char output tail), and always deletes and prunes the worktree in `finally`.
{% /step %}
{% /steps %}

## Roll back and recovery

To undo a drain, run `eight76 fleet drain <machine> --off`; the machine accepts delegations and remote heavy jobs again on its next heartbeat. A remote heavy job that expires or fails leaves no state to clean up, because its detached worktree is always removed when the job ends.

## Known failures

| Symptom | Cause | Mitigation |
| --- | --- | --- |
| `eight76 heavy --on` exits `75` | Target machine is offline, draining, refused by target `HeavyQueue`, or expired before pickup | Check `eight76 fleet` and choose an online non-draining machine or retry after capacity clears |
| Remote job rejects commit | Local commit has not been pushed to `origin` | Push the branch/commit to `origin` before targeting `--on` |
| `projects/machine-not-found` or `projects/machine-ambiguous` | Unknown label or duplicate labels across machines | Pass the exact `machineId` or set unique `label` values in `~/.876/machine.json` |

## Settings and sources

{% source path="cli/src/daemon/machine-monitor.ts" role="owner" /%}
{% source path="cli/src/daemon/heartbeat.ts" role="owner" /%}
{% source path="cli/src/daemon/fleet-command.ts" role="owner" /%}
{% source path="cli/src/daemon/remote-job.ts" role="owner" /%}
{% source path="sdk/src/daemon-commands.ts" role="enforcer" /%}
{% source path="apps/api/src/modules/delivery/delivery.machine-service.ts" symbol="machineAgents" role="owner" /%}
{% source path="src/app/(app)/fleet/page.tsx" role="caller" /%}
