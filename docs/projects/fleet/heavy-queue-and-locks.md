# The heavy-work queue and operation locks

Compilers, typecheckers, test runners, bundlers, package installs, deployments, and database migrations contend for the same host CPU and memory. On a machine running multiple agents and interactive developer sessions, launching unbounded heavy commands at once causes thrashing, out-of-memory kills, and wasted retries.

876 Projects coordinates this work through two complementary mechanisms:

- **The daemon heavy-work queue (`HeavyQueue`)** arbitrates CPU slots, memory headroom, memory pressure (PSI), priority order, learned per-key costs, and same-machine verification deduplication.
- **Server-backed operation locks (`OperationLock`)** serialize mutually exclusive operations (such as `deploy` and `migrate`) across machines and executions using database-enforced leases and monotonic fencing tokens.

Related guides: [Fleet docs index](README.md) · [The repo shim and machine guard](repo-shim-and-machine-guard.md) · [Cleanup and safe-stop rules](cleanup-and-safe-stop.md) · [Machines and the fleet view](machines-and-fleet-view.md)

---

## Heavy-work classes and memory defaults

Every queued job declares a `HeavyClass` and a canonical key (`--key`, matching `/^[a-zA-Z0-9][a-zA-Z0-9:._/-]{0,119}$/`, defaulting to `<basename(cwd)>:<class>`).

When a key has not yet built up observed peak memory samples on the machine, the queue falls back to `DEFAULT_COST_MB` (`cli/src/daemon/costs.ts`):

| Class | Purpose | Default cost (MiB) | Lock requirement |
| --- | --- | --- | --- |
| `check` | Typechecking, linting, static analysis | `2560` | Optional (`--lock`) |
| `test` | Unit, integration, E2E test suites | `1536` | Optional (`--lock`) |
| `build` | App/package/container builds | `3072` | Optional (`--lock`) |
| `install` | Package installs (`pnpm install`, etc.) | `1024` | Optional (`--lock`) |
| `deploy` | Deployments | `3072` | **Required** (`--lock <scope>`) |
| `migrate` | Schema or data migrations | `1536` | **Required** (`--lock <scope>`) |

Once at least one completed sample exists for a key in `~/.876/daemon/costs.json`, `costs.cost(key, jobClass)` uses the key's learned p90 peak RSS (`requiredMb`) instead of `DEFAULT_COST_MB[jobClass]`.

Separately, launching a new managed agent execution checks a `DEFAULT_MIN_MEMORY_MB` baseline of `1500` MiB and rechecks blocked admission every `ADMISSION_RECHECK_MS` (`15_000` ms).

---

## Admission gates and memory budgeting

Before admitting a queued job (and on each `15_000` ms recheck tick), `decideHeavyAdmission` (`cli/src/daemon/queue.ts`) evaluates four host-level checks:

1. **Memory reserve**: Keeps at least `768` MiB unallocated on hosts with `<= 4096` MiB total RAM, or `1536` MiB on larger hosts (`memoryReserveMb`).
2. **Linux memory PSI gate**: Reads `/proc/pressure/memory` (`some avg10`). If memory pressure is `>= 20`, admission blocks with `memory pressure <n>% (limit <20%)`.
3. **Concurrency cap**: Allows at most `max(1, floor(cpuCount / 2))` simultaneous heavy jobs. Active count is the sum of daemon-admitted heavy jobs plus unowned busy process trees detected by whole-machine `/proc` scanning (see [The repo shim and machine guard](repo-shim-and-machine-guard.md)).
4. **Memory headroom and unallocated reservations**: Reads `MemAvailable` from `/proc/meminfo` (falling back to `os.freemem()`) and requires:

   ```text
   floor(availableMb - reserveMb - reservedMb) >= costMb
   ```

   Here `reservedMb` is the sum of `max(0, job.costMb - job.rssMb)` across currently running admitted jobs. Reserving the gap between a running job's estimated cost and its current RSS prevents multiple simultaneous launches from oversubscribing RAM during cold startup before memory grows.

---

## Priority tiers and head-of-line blocking

Pending jobs are ordered by `heavyPriority` and `heavyClassRank`:

| Tier | Condition |
| --- | --- |
| `0` | `deploy` and `migrate` |
| `1` | Jobs whose `executionId` resolves server-side (`api.session(executionId)`) to `role === 'orchestrator'` (role is never trusted from client claims) |
| `2` | Worker and other jobs carrying an `executionId` |
| `3` | Background jobs with no `executionId` |

Within the same priority tier, `install` (`heavyClassRank === 1`) sorts after ordinary classes (`check`, `test`, `build`, `deploy`, `migrate`, rank `0`); equal tier and rank preserve FIFO order.

When scanning pending jobs, `HeavyQueue` enforces **head-of-line blocking**: as soon as the highest-priority waiter cannot fit, admission stops for jobs behind it (`behindKey`) so small lower-priority tasks cannot starve larger or higher-priority waiters.

While queued, callers receive queue position, `behindKey`, waited time, and a computed `retry-after` hint (minimum `MIN_RETRY_AFTER_SEC = 60` s, estimated from running holders' p90 duration minus elapsed runtime).

---

## Running heavy commands with `eight76 heavy`

### Local queue mode

```bash
eight76 heavy \
  --class <check|test|build|install|deploy|migrate> \
  [--key <key>] \
  [--max-wait <duration>] \
  [--lock <scope>] \
  [--verify <name> [--kind <kind>] [--level <level>]] \
  -- <command…>
```

Key behaviors (`cli/src/heavy.ts`):

- **Wait budget (`--max-wait`)**: Supports `ms`, `s`, `m`, and `h` units; defaults to `20m`, maximum `24h`.
- **Child environment and OOM score**: Sets `EIGHT76_HEAVY_ACTIVE=1` (and `PROJECTS_OPERATION_FENCING_TOKEN` when locked) in the child environment, and wraps Linux executions via `managedCommand` so `/proc/self/oom_score_adj` is raised to `500` (exiting `75` if adjustment fails).
- **Admission and holder watchdogs**: While queued, polls holder liveness every `100` ms (`HOLDER_POLL_MS`). Once running, verifies daemon admission every `1000` ms (`verifyAdmission`).
- **Timeouts and lost admission**: If capacity is not granted within `--max-wait`, or if admission/lease is lost mid-run, prints the standard `876-host-busy:` diagnostic block to `stderr` and exits with code **`75`**.
- **Termination and cleanup**: Forwards `SIGINT` (exit `130`) and `SIGTERM` (exit `143`), returns `127` on spawn error, and always runs `settleManagedGroup(child.pid)` (`KILL_GRACE_MS = 10_000`) to drain descendants before releasing locks or finishing the queue entry.
- **Daemon offline fallback**: When `PROJECTS_DAEMON=off` or the daemon socket is unreachable, unlocked jobs warn and run directly (`exitCode` of the command). Locked jobs (`--lock`) **fail closed** with exit `75` (`Daemon unavailable; exclusive work requires the daemon and an operation lock.`).

### Capacity precheck (`--check`)

```bash
eight76 heavy --check [--class <class>] [--key <key>] [--json]
```

Checks current host capacity without starting a command. Exits `0` when free and `75` when busy, printing machine status, slots, memory headroom, PSI, active holders, queued waiters, and `retry-after` (or structured JSON with `--json`). When the daemon is unreachable or `PROJECTS_DAEMON=off`, falls back to local `/proc` inspection via `readLocalHeavyCheck` (`cli/src/daemon/proc-scan.ts`).

---

## Learned costs, daily stats, and `cannot-fit` limits

The daemon persists per-machine heavy statistics to `~/.876/daemon/costs.json` (`cli/src/daemon/costs.ts`), flushing every 30 samples and on job finish, expiry, or daemon stop:

- **Per-key windows**: Keeps the latest `HISTORY_LIMIT = 50` peak RSS samples (`peaksMb`) and durations (`durationsMs`) per key, computing nearest-rank p90 values (`p90PeakMb`, `p90DurationMs`). Command arguments are never stored in `costs.json`.
- **Daily counters**: Retains `DAILY_RETENTION_DAYS = 90` days of daily `waitMs`, `exit75Count`, `psiHighSamples` (`pressure >= 20`), and `psiTotalSamples`.
- **Unguarded observations**: When `/proc` scanning encounters a busy unguarded tree matching no configured signature, it records an `observed:...` candidate entry for visibility.
- **Host size limits (`cannot-fit`)**: `limits(reserveMb)` flags any key whose learned p90 memory exceeds `totalMemoryMb - reserveMb`.

Inspect local machine history via CLI (`cli/src/heavy-stats.ts`):

```bash
eight76 heavy stats [--since <N>d|<N>h] [--json]
```

`--since` defaults to `7d` (maximum `365d`). Machine heartbeats also publish bounded `heavyStats` snapshots (at most every `10` minutes when changed, capped at `100` keys and `100` `cannotFit` entries).

---

## Verification capture, fingerprinting, and deduplication

Passing `--verify <name>` (1–200 chars) links a heavy command to an 876 Run `Verification` record (`cli/src/heavy.ts`, `cli/src/daemon/fingerprint.ts`):

- **Metadata flags**:
  - `--kind`: `typecheck`, `lint`, `unit-test`, `integration-test`, `build`, `migration`, `runtime`, `ui`, `security`, or `manual-review` (inferred from command/name/class when omitted).
  - `--level`: `worker` (default), `orchestrator`, or `product`.
  - When `--class` is omitted alongside `--verify`, defaults to `test` for `vitest`/`jest`/`pytest`, otherwise `check`.
- **Execution fingerprint (`computeVerificationFingerprint`)**: Computes a SHA-256 hash over length- and NUL-framed inputs:
  - `HEAD^{tree}` (or Git's empty tree hash on an unborn `HEAD`)
  - `git diff --no-ext-diff HEAD --binary` (or `--cached` when unborn)
  - Sorted untracked non-ignored files (`git ls-files --others --exclude-standard -z`), hashing file contents or symlink targets
  - Root lockfile (`pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`)
  - Repo-relative `cwd` and command `argv`
  - Local toolchain metadata (`node`, `pnpm`, `typescript` version read from `node_modules` without spawning `tsc`, `vitest` version, and OS platform)
- **Verification lifecycle and completion gating**:
  - When `PROJECTS_EXECUTION_ID` and API connectivity exist (fail-open if offline), creates a `running` Verification on start, then streams stdout/stderr through `TailByteBuffer` (`MAX_VERIFY_OUTPUT_BYTES = 65_536`).
  - On exit, records `finishedAt`, `durationMs`, `exitCode`, `outputDigest` (SHA-256 of the raw 64 KB tail buffer), `testCount` / `failureCount` parsed from ANSI-stripped Vitest `Tests ... (<N>)` summary lines, and transitions status to `passed` (`exitCode === 0`) or `failed`.
  - If blocked by capacity or lost admission, records `could-not-run` (`exitCode: 75`). In `apps/api/src/modules/delivery/delivery.completion.ts`, required verification gates accept only `passed` or `waived`, so `running`, `failed`, and `could-not-run` block finalizing a `completed` Run when verification policy is `required`.
  - On read endpoints (`GET /delivery/runs/:runId/verifications` and individual retrieval), passing `?fingerprint=<sha>` sets computed `fresh` freshness unless project policy sets `verificationReuse === 'never'` (`apps/api/src/modules/delivery/delivery.execution-service.ts`).
- **Same-machine deduplication**: When a running job on `HeavyQueue` has both `fingerprint` and `command`, another local caller enqueuing the exact same `(fingerprint, command)` attaches as a `SharedWaiter` (`shared: true`) rather than spawning a second process. Waiters poll until the leader finishes (results cached for `COMPLETED_STATUS_TTL_MS = 60_000` ms) and return the leader's `verificationId`, status, and exit code.

---

## Remote heavy execution (`--on <machine>`)

To offload heavy work onto another enrolled online machine in the fleet (`cli/src/heavy.ts`, `cli/src/daemon/remote-job.ts`):

```bash
eight76 heavy --on <machine> [--commit <sha>] [--class check|test|build] [--key <key>] [--max-wait <dur>] -- <command…>
```

Safety and allowlist boundaries:

- **Restricted surface**: `--on` cannot be combined with `--lock` or `--verify`. Only `check`, `test`, and `build` classes and allowlisted root `pnpm` scripts (`typecheck`, `test`, `build`, with at most one `--filter` and up to `20` test target filters) are accepted (`sdk/src/daemon-commands.ts`).
- **Wait budget**: `--max-wait` must be between `1s` and `1h` (default `20m`).
- **Commit verification**: The caller resolves the commit (`HEAD` or 7–64 hex `--commit`) and verifies it exists on `refs/remotes/origin`. The target daemon finds a matching warm checkout across its configured repository roots, runs `git fetch --quiet --prune origin`, and re-verifies the commit on `refs/remotes/origin`.
- **Isolated detached execution**: On the remote daemon, the job queues through local `HeavyQueue`, creates a temporary detached worktree under `~/.876/worktrees/<id>`, installs frozen dependencies (`pnpm install --frozen-lockfile --prefer-offline`) if `package.json` and `pnpm-lock.yaml` exist without `node_modules`, runs under `managedCommand` (`EIGHT76_HEAVY_ACTIVE=1`, 30-minute default timeout), captures up to `32_768` chars of output tail (`MAX_DAEMON_OUTPUT_TAIL_CHARS`), and always deletes and prunes the worktree in `finally`.
- **Polling**: The CLI polls until terminal status (`succeeded`, `failed`, `busy`, `cancelled`, `expired`), returning `75` on `busy`/`expired` or the command's exit code on completion.

---

## Operation locks and fencing tokens

When two workflows cannot safely overlap even on different machines (deployments, schema migrations, or `--lock <scope>`), 876 Projects enforces distributed leases backed by PostgreSQL.

### Data model and API

- **Prisma model**: `OperationLock` mapped to `projects_operation_locks` (`apps/api/prisma/schema/operation-lock.prisma`), keyed by `@@id([tenantId, scope])` with `holderExecutionId`, plain string `machineId`, monotonic `BigInt` `fencingToken`, and `expiresAt` (`BigInt` Unix seconds).
- **Endpoints** (`apps/api/src/modules/delivery/delivery.locks-routes.ts`, behind internal key + `delivery` module checks):
  - `GET /v1/organizations/:organizationId/delivery/operation-locks` (returns up to `200` active locks ordered by `scope`)
  - `POST /v1/organizations/:organizationId/delivery/operation-locks/acquire`
  - `POST /v1/organizations/:organizationId/delivery/operation-locks/renew`
  - `POST /v1/organizations/:organizationId/delivery/operation-locks/release`
- **Validation & error codes** (`sdk/src/types/operation-locks.ts`, `delivery.locks-service.ts`, `apps/api/src/http/errors.ts`):
  - `scope` and `machineId`: `1`–`200` chars; `ttlSeconds`: integer `30`–`3600` (CLI uses `90` s).
  - Delegation caller identity (`executionId`) must match `holderExecutionId` (`projects/forbidden`). Target execution must exist and be non-terminal for `acquire` and `renew` (`projects/execution-not-found`, `projects/execution-terminal`).
  - Conflict on an active lock returns HTTP `409` `projects/operation-lock-held`. Renewing or releasing an expired or mismatched lease returns HTTP `409` `projects/operation-lock-lost`.
- **Monotonic fencing tokens (`delivery.locks-repository.ts`)**: Rows are never deleted (`release` sets `expires_at = 0`). First acquisition sets `fencing_token = 1`; any subsequent takeover after expiry increments `fencing_token = fencing_token + 1`. All expiry checks compare against PostgreSQL `statement_timestamp()` rather than client clocks.

### Client lease lifecycle (`OperationLease`)

In `cli/src/daemon/operation-lock.ts`:

1. **Synchronous acquisition**: Uses direct HTTP (`10` s timeout) and **never** buffers through the daemon `Outbox` — a stale offline lock operation cannot be replayed later.
2. **Fencing token propagation**: Sets `PROJECTS_OPERATION_FENCING_TOKEN=<token>` in the wrapped child's environment so downstream tools or deployment targets can verify lease freshness.
3. **Renewal and fail-fast abort**: Renews every `ttlSeconds / 3` (`30` s for the CLI's `90` s TTL). If renewal fails or returns lost/expired, `onLost()` immediately terminates the child process group (`SIGTERM`, then `SIGKILL` after `10` s) and `eight76 heavy` exits `75`.
4. **Ordered release**: Release runs only after `settleManagedGroup(child.pid)` confirms every process in the group has exited, eliminating overlap between an old worker's descendants and a new lock holder.

---

## Fleet view surfacing

In the Fleet UI (`src/features/fleet/`), heavy work and locks appear in four panels per machine:

- **Machine overview (`machine-card.tsx`)**: Memory and disk bars, `Pressure` indicator, `<N> waiting for capacity` summary, and `Learned limits` (`cannot-fit` warnings).
- **Queue (`machine-queue.tsx`)**: `Heavy now` shows admitted and observed running jobs (`Queued`, `Guarded`, or `Observed` badge, `who`, current/peak memory, age) plus `Waiting for capacity` entries (`#position`, `who`, `behind <key>`, waited duration).
- **Operation locks (`machine-locks.tsx`)**: `Held locks` lists each active `scope`, `holderExecutionId`, and remaining time (`expires in ...` or `expired`).
- **Statistics (`machine-stats.tsx`)**: Collapsible `Heavy work stats` table showing total wait minutes, `refused for capacity` (`exit75Count`), per-key `p90 memory`, `p90 time`, run count, `Cannot fit` entries, and daily breakdowns.
