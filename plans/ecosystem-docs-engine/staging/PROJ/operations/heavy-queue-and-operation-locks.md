---
title: Heavy-work queue and operation locks runbook
summary: Arbitrate host CPU/RAM with HeavyQueue, capture fingerprinted deduplicated verifications, and serialize deploys and migrations with fenced OperationLocks.
layer: operations
kind: runbook
sources:
  - cli/src/heavy.ts
  - cli/src/heavy-stats.ts
  - cli/src/daemon/queue.ts
  - cli/src/daemon/costs.ts
  - cli/src/daemon/fingerprint.ts
  - cli/src/daemon/operation-lock.ts
  - cli/src/daemon/remote-job.ts
  - apps/api/src/modules/delivery/delivery.locks-service.ts
  - apps/api/src/modules/delivery/delivery.locks-repository.ts
  - apps/api/prisma/schema/operation-lock.prisma
replaces:
  - /root/projects/876-projects/docs/projects/fleet/heavy-queue-and-locks.md
---

# Heavy-work queue and operation locks runbook

**Owner:** 876 Projects Fleet Runtime & Delivery API.

Two layers prevent competing builds, tests, installs, deployments, and migrations from thrashing hosts or overlapping across machines: the host-local **`HeavyQueue`** (CPU/RAM/PSI admission and same-machine verification deduplication) and PostgreSQL-backed **`OperationLock`** leases with monotonic fencing tokens.

## Heavy-work classes and admission gates

Every queued job declares a `HeavyClass` and canonical `--key` (`/^[a-zA-Z0-9][a-zA-Z0-9:._/-]{0,119}$/`, default `<basename(cwd)>:<class>`). Until `~/.876/daemon/costs.json` records peak RSS samples for a key (p90 across the newest `HISTORY_LIMIT = 50` runs, never storing command arguments), `HeavyQueue` uses `DEFAULT_COST_MB`:

| Class | Purpose | Default cost (MiB) | Lock requirement |
| --- | --- | --- | --- |
| `check` | Typecheck, lint, static analysis | `2560` | Optional (`--lock`) |
| `test` | Unit, integration, E2E tests | `1536` | Optional (`--lock`) |
| `build` | App/package/container builds | `3072` | Optional (`--lock`) |
| `install` | Package installs | `1024` | Optional (`--lock`) |
| `deploy` | Deployments | `3072` | **Required** (`--lock <scope>`) |
| `migrate` | Schema or data migrations | `1536` | **Required** (`--lock <scope>`) |

`decideHeavyAdmission` (`cli/src/daemon/queue.ts`, rechecked every `15_000` ms) requires all four checks to pass:

1. **Memory reserve:** `768` MiB on hosts with `<= 4096` MiB RAM, or `1536` MiB on larger hosts.
2. **Linux memory PSI:** `/proc/pressure/memory` `some avg10` must be `< 20`%.
3. **Concurrency cap:** Active admitted + unowned busy `/proc` trees `< max(1, floor(cpuCount / 2))`.
4. **Headroom with startup reservations:** `floor(availableMb - reserveMb - reservedMb) >= costMb`, where `reservedMb` sums `max(0, job.costMb - job.rssMb)` across currently running jobs so simultaneous cold starts never oversubscribe RAM.

Priority tiers (strict head-of-line blocking prevents small low-priority jobs from starving blocked higher-priority waiters; `install` ranks after other classes within the same tier; FIFO on ties): `0` (`deploy`/`migrate`), `1` (server-verified `role === 'orchestrator'`), `2` (other `executionId`), `3` (background / no `executionId`).

## CLI usage, stats, and verification deduplication

```bash
# Run through HeavyQueue (defaults: --max-wait 20m, max 24h)
eight76 heavy --class <check|test|build|install|deploy|migrate> \
  [--key <key>] [--max-wait <duration>] [--lock <scope>] \
  [--verify <name> [--kind <kind>] [--level <worker|orchestrator|product>]] \
  -- <command…>

# Capacity precheck (exits 0 free, 75 busy; falls back to local /proc if daemon offline)
eight76 heavy --check [--class <class>] [--key <key>] [--json]

# Inspect learned p90 memory/duration, wait time, exit-75 counts, and cannot-fit limits
eight76 heavy stats [--since 7d] [--json]
```

- **Exit codes & child setup:** Sets `EIGHT76_HEAVY_ACTIVE=1`, `PROJECTS_OPERATION_FENCING_TOKEN` (when locked), and Linux OOM score `500` (exits `75` if adjustment fails). Exits `75` on wait timeout or lost admission/lease (`876-host-busy:` block to stderr), `130`/`143` on `SIGINT`/`SIGTERM`, `127` on spawn error, always calling `settleManagedGroup` (`KILL_GRACE_MS = 10_000`) before releasing locks. If the daemon is unreachable or `PROJECTS_DAEMON=off`, unlocked commands warn and run directly; **locked commands fail closed with exit `75`**.
- **Fingerprinted `--verify` capture & deduplication:** `computeVerificationFingerprint` (`cli/src/daemon/fingerprint.ts`) SHA-256 hashes `HEAD^{tree}`, binary `git diff`, sorted untracked non-ignored files, lockfile, repo-relative `cwd`, `argv`, and local toolchain versions (without spawning `tsc`). Captures a 64 KiB `TailByteBuffer` (`outputDigest`), parses Vitest summary counts, records `passed`/`failed`/`could-not-run` (`exitCode: 75` blocks `required` completion gates), and attaches identical concurrent same-machine `(fingerprint, command)` callers as a `SharedWaiter` (`COMPLETED_STATUS_TTL_MS = 60_000` ms).
- **Daily stats retention:** Keeps `DAILY_RETENTION_DAYS = 90` days of `waitMs`, `exit75Count`, and PSI counters, flagging `cannot-fit` keys whose p90 peak exceeds `totalMemoryMb - reserveMb`.

## Distributed `OperationLock` leases and fencing tokens

PostgreSQL table `projects_operation_locks` (`@@id([tenantId, scope])`) serializes deploys, migrations, and cross-host exclusive scopes via `/v1/organizations/:organizationId/delivery/operation-locks` (`GET`, `POST /acquire`, `/renew`, `/release`):

- **Constraints:** `scope` and `machineId` `1`–`200` chars; `ttlSeconds` `30`–`3600` (CLI uses `90` s). Caller delegation `executionId` must match `holderExecutionId` (`projects/forbidden`), and target execution must be non-terminal (`projects/execution-not-found`, `projects/execution-terminal`).
- **Monotonic fencing tokens:** Rows are never deleted (`release` sets `expires_at = 0`). First acquire sets `fencing_token = 1`; each subsequent takeover increments `fencing_token = fencing_token + 1`. Expiry always compares against PostgreSQL `statement_timestamp()`.
- **Synchronous `OperationLease` client (`cli/src/daemon/operation-lock.ts`):** Direct HTTP (10 s timeout), **never** buffered through `Outbox`. Renews every `ttlSeconds / 3` (30 s for 90 s TTL). On lost lease (`409 projects/operation-lock-lost`) or renewal failure, immediately terminates the child process group (`SIGTERM` → 10 s → `SIGKILL`) and exits `75`. Releases only after `settleManagedGroup` confirms all descendants exited.

## Known failures

| Symptom | Cause | Mitigation |
| --- | --- | --- |
| Exit `75` with `876-host-busy:` | Host memory, PSI (`>= 20%`), or concurrency cap blocked admission past `--max-wait` | Wait for `retry-after` seconds (min 60 s), offload via `--on <machine>`, or report `could-not-run-here: host busy` |
| Locked command exits `75` ("Daemon unavailable") | Exclusive `--lock` jobs never fail open when the daemon is stopped | Start the daemon (`eight76 daemon start`) and retry |
| `409 projects/operation-lock-held` | Another non-terminal execution holds the lock scope | Inspect `Held locks` in `/fleet` or `eight76 fleet` and wait for release or expiry |
| `409 projects/operation-lock-lost` mid-run | Lease expired or was lost during renewal; child group was killed automatically | Verify network/DB health and re-run idempotent deployment or migration |

## Settings and sources

{% source path="cli/src/heavy.ts" role="owner" /%}
{% source path="cli/src/daemon/queue.ts" symbol="decideHeavyAdmission" role="enforcer" /%}
{% source path="cli/src/daemon/costs.ts" symbol="DEFAULT_COST_MB" role="owner" /%}
{% source path="cli/src/daemon/fingerprint.ts" symbol="computeVerificationFingerprint" role="owner" /%}
{% source path="cli/src/daemon/operation-lock.ts" role="enforcer" /%}
{% source path="apps/api/src/modules/delivery/delivery.locks-service.ts" role="enforcer" /%}
{% source path="apps/api/prisma/schema/operation-lock.prisma" role="owner" /%}
