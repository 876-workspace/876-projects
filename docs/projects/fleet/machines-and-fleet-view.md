# Machines and the fleet view

The fleet view gives operators and orchestrators a live picture of every enrolled machine, its CPU/memory/disk capacity and pressure, active and queued heavy jobs, held operation locks, running agents (managed, observed, and T3-reported), safe cleanup candidates, shared account quota windows, and suspended routes.

Related guides: [Installing the daemon on another machine](./daemon-install.md) · [Accounts and quota windows](./accounts-and-quota-windows.md) · [The heavy-work queue and operation locks](./heavy-queue-and-locks.md) · [Cleanup and safe-stop rules](./cleanup-and-safe-stop.md) · [Live capture and harnesses](./live-capture-and-harnesses.md) · [Fleet documentation index](./README.md)

## How machines report to the fleet

Each enrolled daemon (`cli/src/daemon/machine-monitor.ts`, `cli/src/daemon/heartbeat.ts`) maintains telemetry over `POST /v1/organizations/:organizationId/delivery/machines/:machineId/heartbeat`:

- **60-second heartbeat (`HEARTBEAT_MS = 60_000`)**: Sent every minute even when zero managed agents are running. Updates `sampledAt` and `lastHeartbeatAt`, and receives `{ draining, repositories, commands, acceptedT3Executions }` in response. Usage window collection runs every 10th tick (`USAGE_EVERY_TICKS = 10`).
- **180-second online TTL (`MACHINE_ONLINE_TTL_SECONDS = 180`)**: The API marks `online: true` whenever `sampledAt` is within 180 seconds; otherwise `online: false`. Heartbeats with timestamps more than 60 seconds in the future are rejected.
- **Snapshot ring buffer and publish cadence**: `MachineSampler` (`cli/src/daemon/machine.ts`) keeps a 60-sample in-memory history and publishes a new `snapshot` when `meaningfulChange` is detected or at least every 10 minutes (`SNAPSHOT_REFRESH_MS = 10 * 60_000`).
- **Change-driven updates**: `processes` (observed harness processes) and `stopCandidates` are sent whenever the set changes; `heavyStats` is sent on change at most every 10 minutes; `facts` and `inventories` are sent on change or every 6 hours.

### What telemetry includes — and what stays local

| Category | Fields reported | Privacy & sampling notes |
| --- | --- | --- |
| **Facts** | `os`, `arch`, `kernel`, `cpuModel`, `cpuCount`, `totalMemoryBytes`, `diskTotalBytes`, `diskFreeBytes`, `osFingerprint`, plus `t3EnvironmentId`, `t3Version`, `t3LinkedEnvironments` | Hardware, OS identity, and detected T3 environment metadata. |
| **Snapshot** | `sampledAt`, `cpuUtilization`, `freeMemoryBytes`, `availableMemoryBytes`, `totalMemoryBytes`, `loadAverage` (`[1m, 5m, 15m]`), `swapTotalBytes`, `swapFreeBytes`, `cpuPressure`, `memoryPressure`, `diskTotalBytes`, `diskFreeBytes`, `processIds`, `queuedCount`, `heavy` (`entries`, `waiters`, `learnedLimits`, `memAvailableMb`, `availableMemoryBytes`, `memoryPressure`) | Linux reads `/proc/meminfo` (`MemAvailable`, `SwapTotal`, `SwapFree`), `/proc/pressure/{cpu,memory}` PSI percentages (0–100), and `statfs` on `$HOME`. Non-Linux falls back to `os.freemem()` and `os.loadavg()`. |
| **Inventories** | **Tools** (`MACHINE_TOOLS`: `node`, `pnpm`, `git`, `gh`, `claude`, `codex`, `agy`, `opencode`, `cline`, `t3`, `eight76`); **Credentials** (`CREDENTIAL_PATHS` metadata); **Checkouts** (`warmCheckouts`) | Credential checks call `stat()` only and report `{ path, exists, mtime }` — **credential file contents are never read or uploaded**. Checkouts scan `machine.json` `roots` up to depth 3 (max 2000 dirs, 200 checkouts) and match normalized `origin` URLs to registered repositories (`id`, `branch`, `head`, `dirty`, `nodeModules`). |

Full `inventories` and full `cleanupReport` payloads are omitted from fleet-wide list responses and returned only when querying a specific machine (`?machine=<idOrLabel>`).

## Fleet surfaces

### Web UI (`/fleet` and `/agents`)

- **`/fleet`** (`src/app/(app)/fleet/page.tsx`, `src/features/fleet/`):
  - Requires `delivery` module access, `delivery.view` permission, and `AGENTS_FLAG` (`projects-agents`).
  - Polls `/api/delivery/fleet` every 60 seconds (`FLEET_REFRESH_MS = 60_000`) with `Cache-Control: private, no-store`.
  - **Accounts strip (`AccountsStrip`)**: Shows a **Next available** summary grouped by model family (sorted by immediately available accounts first, then UTC reset time, signed-out, or reset unknown) plus per-account quota bucket cards (`Available`, `Out of quota`, `Unknown`, and `Stale` once older than `STALE_READING_SECONDS = 1800` / 30 min).
  - **Machine cards (`MachineCard`)**: Displays machine label, state pill (`Offline` wins when `!online`; otherwise `Draining` or `Online`), role (`Agents` vs `Interactive`), OS/arch/core/RAM specs, Memory and Disk meters, Pressure (`High` when `max(memoryPressure, cpuPressure) >= 10` = `HIGH_PRESSURE_PERCENT`, else `Low`), waiting-for-capacity count, and `Learned limits`.
  - **Agents (`MachineAgents`)**: Lists every active agent (`managed`, `reported`, or `observed`) built by `machineAgents` (`delivery.machine-service.ts`), showing harness/model, provenance pill (`Managed`, `Observed`, or `Unknown` for self-reported / external T3 bindings), `Protected` or `Can be stopped` badges, account, Run ID, start age, and a `T3 thread` link when the machine reports a T3 environment URL.
  - **Heavy now (`MachineQueue`)**: Shows running heavy workloads (`Queued`, `Guarded`, `Observed`) with RSS, peak RSS, and age, plus waiting items (`#position`, `behind <key>`, wait duration).
  - **Held locks (`MachineLocks`)**: Lists active operation locks on the machine with holder execution ID and expiry countdown.
  - **Cleanup (`MachineCleanup`)**: Lists stop candidates with reasons, the latest cleanup pass summary (`actions` done, `proposals` proposed), and a **Show proposed cleanups** button that fetches `/api/delivery/fleet?machine=<id>` to inspect `cleanupReport.proposals`.
  - **Heavy work stats (`MachineStats`)**: Collapsible multi-day summary (`sinceDays`, total wait minutes, total exit-75 refusals, per-key p90 peak memory / p90 duration / sample counts, keys in `cannotFit`, and daily wait/refusal rows).
- **`/agents`** (`src/app/(app)/agents/page.tsx`, `src/features/agents/fleet/`):
  - `groupSessionsByMachine` groups live lead sessions under their `runtime.machineId` in fleet machine order (with a trailing **No machine** group when unattributed).
  - Each session row (`SessionFleetLine`) renders `MachineChip`, provenance badge (`Managed` / `Observed` / `Unknown`), `StopCandidateBadge`, `T3ThreadLink`, `RuntimeActivity` (amber `Last activity` badge after `QUIET_AFTER_SECONDS = 300`), and `QuotaEnd`.

### MCP tools (`eight76 fleet` and `projects_context`)

- **`eight76 fleet`** (`mcp/src/delegation-tools.ts`, `mcp/src/fleet.ts`):
  - Called with no arguments, returns concise fleet text and the `FleetStatus` JSON across all machines: machine capacity/pressure, learned limits, T3 environment details, agent lines, heavy running/waiting lines, stop candidates (with exact `eight76 fleet stop` commands), latest cleanup summary, held locks, `Never stopped` protected rules, account quota windows, and suspended routes.
  - Called with `{ machine: "<idOrLabel>" }`, appends per-machine JSON detail containing `id`, `sampledAt`, `facts`, `snapshot`, `inventories`, `cleanupReport`, `locks`, and T3 fields.
- **`projects_context`**: Automatically appends the single-line `Machines: ...` summary (`machinesSummary`) to its markdown context response so planning agents see current machine availability immediately.

### HTTP API

- `GET /v1/organizations/:organizationId/delivery/fleet` — returns `fleetStatusSchema` (`{ object: 'fleet', machines, protectedRules, suspendedRoutes, accounts }`).
- `GET /v1/organizations/:organizationId/delivery/fleet?machine=<idOrLabel>` — includes `inventories` and full `cleanupReport` on the matched machine (`id` first, then unique `label`; returns `projects/machine-not-found` or `projects/machine-ambiguous` on mismatch).

## Fleet operator commands

The `eight76 fleet` command (`cli/src/daemon/fleet-command.ts`) manages machine availability, safe process stopping, and cleanup passes locally (via the daemon socket when targeting the current host) or remotely (via API commands picked up on the target machine's next heartbeat):

```bash
# Drain or resume a machine for new delegations and remote heavy jobs
eight76 fleet drain <machine>
eight76 fleet drain <machine> --off

# Stop a safe-to-stop observed/candidate process using pid:startTime identity
eight76 fleet stop <machine> <pid>:<startTime> [--yes]

# Run an immediate cleanup pass on the local host, a named machine, or all online machines
eight76 fleet cleanup [--run <runId>] [--on <machine> | --all]
```

- **Draining**: Setting a machine to `draining` stops local `delegation.start` calls, pauses remote command-channel polling (`command-channel.ts`), and blocks remote `eight76 heavy --on <machine>` selection (`projects/machine-draining`). Already-running agents and jobs finish normally.
- **Safe-stop guarantees**: `eight76 fleet stop` always identifies processes by `<pid>:<startTime>` (kernel start tick) so PID reuse cannot hit an unrelated process, and the daemon re-evaluates `PROTECTED_PROCESS_RULES` (`init process`, `T3 server`, `cloudflared`, `VS Code or code-server`, `VS Code agent host`, `VS Code terminal`, `sshd`, `systemd`, `876 daemon`, `Codex app-server`, `opencode serve`, `attached terminal session`) before signaling.

## Running remote heavy jobs (`eight76 heavy --on <machine>`)

To offload heavy verification onto an idle machine in your fleet, pass `--on <machine>` to `eight76 heavy` (`cli/src/heavy.ts`, `cli/src/daemon/remote-job.ts`, `sdk/src/daemon-commands.ts`):

```bash
eight76 heavy --on build-box-1 -- pnpm typecheck
eight76 heavy --on build-box-1 --commit <40-or-64-char-sha> -- pnpm test -- cli/src/daemon/machine.test.ts
eight76 heavy --on build-box-1 -- pnpm --filter @876/projects-api build
```

How remote heavy execution works:

1. **Machine & repository resolution**: Resolves `<machine>` via `GET /delivery/fleet?machine=<target>` (`id` or unique `label`), refusing offline or draining hosts with exit code `75`. Resolves the repository (`origin` remote URL) and commit SHA (`--commit`, or current `HEAD` verified against `origin`). Unpushed commits are rejected.
2. **Strict command allowlist**: Remote `heavy_job` commands only permit root `pnpm` scripts **`typecheck`**, **`test`**, or **`build`**, an optional single `--filter` / `-F` workspace filter, and (for `test` only) up to 20 safe positional target arguments (no shell metacharacters, `..`, or leading `-`/`/`). `--lock` and `--verify` cannot be combined with `--on`.
3. **Command submission & polling**: Submits `POST /v1/organizations/:organizationId/delivery/daemon/commands` (`kind: 'heavy_job'`, default `--max-wait` `20m`, range `1s`–`1h`; server expires unpicked commands at `maxWaitMs + 120s`). The target machine's daemon polls every 30 seconds (`COMMAND_POLL_MS = 30_000`), acknowledges before running, and streams terminal result/output tail back to the server.
4. **Detached worktree isolation on target**: The target daemon locates a matching warm checkout in its configured `roots`, runs `git fetch --quiet --prune origin`, verifies the SHA exists on a remote ref under `refs/remotes/origin`, creates an isolated detached worktree under `~/.876/worktrees/<sanitized-id>-<8char>`, enqueues against the target's `HeavyQueue`, runs `pnpm install --frozen-lockfile --prefer-offline` if `node_modules` is absent, executes the `pnpm` script with `EIGHT76_HEAVY_ACTIVE=1` and `shell: false` (default execution timeout 30m, max 1h), and always removes and prunes the temporary worktree in `finally`.
5. **Exit code `75`**: Returned when the target machine is offline, draining, busy / refused by target `HeavyQueue` admission, or the command expires before pickup.
