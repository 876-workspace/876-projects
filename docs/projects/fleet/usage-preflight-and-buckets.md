# Usage preflight and buckets

Before launching a managed worker, T3 delegation, or `eight76 usage check`, the daemon evaluates execution eligibility, quota bucket availability, cached limit snapshots, turn-free readers, and bounded paid probes so exhausted or signed-out routes fail fast or switch to an available sibling account.

See [Accounts and quota windows](./accounts-and-quota-windows.md) for logical account identity and cross-machine window storage, [Execution policy](./execution-policy.md) for policy eligibility rules, and the [Fleet documentation index](./README.md).

## Quota buckets

Multiple models on the same harness often draw from a single shared quota pool (bucket). Exhausting one model in a bucket suspends every other model mapped to the same bucket on that `(harnessKey, accountRef)`.

Seed bucket rules live in `cli/src/daemon/buckets.json` and can be customized or extended in `~/.876/buckets.json`:

| Harness | Model glob pattern | Bucket | Windows | Default probe model |
| --- | --- | --- | --- | --- |
| `agy` | `claude-*`, `gpt-oss-*` | `claude` | `five_hour` (300 min), `weekly` (10080 min) | `claude-sonnet-5-5-low` |
| `agy` | `gemini-4-argon-*`, `gemini-pro-orchestrator-*` | `argon` | `weekly` (10080 min) | `gemini-4-argon-low` |
| `agy` | `gemini-*` | `gemini` | `five_hour` (300 min), `weekly` (10080 min) | `gemini-3.8-flash-low` |
| `codex` | `*` | `codex` | `five_hour` (300 min), `weekly` (10080 min) | None (turn-free reader only) |
| `claude` | `*` | `claude` | `five_hour` (300 min), `weekly` (10080 min) | None (turn-free reader only) |

- **Fallback bucket**: If no rule matches `(harness, model)`, the bucket name defaults to the `harness` name.
- **Shared suspension semantics**: Quota suspensions (`AgentRouteHealth` with `reason: 'quota'`) are keyed by `(harnessKey, accountRef, bucket)` with `model: null`. Both `isRouteSuspended` (in profile resolution) and API route-health filtering match any model whose bucket equals the suspended bucket. Exhausting `claude-sonnet-*` on `agy` therefore blocks `gpt-oss-*` on that same account while keeping `gemini` and `argon` models eligible.
- **Window inference & suspect pool splits**: `windowKindFromMinutes` and `inferWindowKind` map observed reset horizons when a harness reports a reset time without naming a window. When two distinct buckets on the same account report reset timestamps within `BUCKET_SUSPECT_SECONDS` (`2` seconds) of one another, the daemon logs a `bucket-map-suspect` warning indicating the two buckets may share an underlying quota pool.

## Local usage ledger and route-health suspensions

The daemon maintains `~/.876/daemon/usage.json` (`UsageLedger`) alongside an outbox capped at `PENDING_MAX = 500` items to combine local readings with recent server-side snapshots:

| Constant | Value | Meaning |
| --- | --- | --- |
| `LEDGER_FRESH_SECONDS` | `600` (10 min) | Cached snapshot is treated as current; turn-free reads and paid probes are skipped |
| `LEDGER_STALE_SECONDS` | `1800` (30 min) | Snapshot is stale and requires refresh; reset-less `quota` route suspensions expire |
| `LEDGER_API_CACHE_MS` | `30_000` (30 s) | TTL for caching fetched server account/route-health state inside preflight |
| `PENDING_MAX` | `500` | Maximum queued outbox entries buffered locally when offline or syncing |

`bucketStatus` classifies each `(harness, accountRef, bucket)` tuple into one of four states:

- `available`: A fresh `available` reading covers the bucket.
- `exhausted`: An `exhausted` snapshot or active `quota` suspension has a reset time in the future (or `resetsAt: null` within the 1800 s window).
- `presumed-available`: Previously `exhausted`, and `resetsAt <= now`.
- `unknown`: No reading exists or all readings are older than `1800` seconds.

### Quota vs auth suspensions

`buildRouteHealthScopeKey` constructs distinct suspension keys for quota vs authentication failures:

- **`quota` suspension**: Sets `bucket` to the exhausted bucket and `model: null`. Cleared automatically when `resetAt` passes, after `1800` seconds if `resetAt` is `null`, when a newer `AgentLimitSnapshot` arrives with `state: 'available'`, or when a `healthy` `POST /delivery/route-health` update is recorded.
- **`auth` suspension**: Sets `bucket: null`, `model: null`, and `resetAt: null`. Authentication suspensions do **not** expire on a timer; they stay suspended until `recoverAuth` / `authCheck` succeeds or a `healthy` route-health update clears them.

## Turn-free usage readers and paid probes

When cached ledger state is missing, stale, or `presumed-available`, preflight first tries turn-free usage sources (`readHarnessUsage`) before spending a paid probe turn:

| Source / harness | Mechanism | Output provenance & buckets |
| --- | --- | --- |
| T3 runtime (`t3Source` / `readT3UsageWindows`) | Reads T3 account usage windows when wired | `provenance: 't3'`; if absent on a `t3` profile, preflight proceeds with an `unverified` quota warning |
| OpenRouter (`readOpenRouterUsage`) | Queries OpenRouter `/key` and `/credits` endpoints using `apiKeyEnv` (never storing secret values) | `provenance: 'reader'`; records `openrouter` and `openrouter:free` buckets |
| Antigravity (`readAgyUsage`) | Runs `agy -p /usage --output-format json` (skips accounts marked `disabled: true`) | `provenance: 'reader'` |
| Claude Code (`readClaudeUsage`) | Runs `claude -p /usage --output-format json` | `provenance: 'reader'` |
| Codex (`usage-probe` + `readCodexRollout`) | Queries `codex app-server --listen stdio://` (`initialize`, `initialized`, `account/rateLimits/read`), falling back to the newest `rollout-*.jsonl` under `$CODEX_HOME/sessions` or `~/.codex/sessions` | `provenance: 'reader'` (also captured on Codex execution exit) |

### Paid probes (`probeBucket`)

When turn-free readers cannot confirm whether a stale or `presumed-available` bucket has recovered, the daemon can run a minimal probe turn (`probeBucket`) subject to strict caps and locking:

- **Supported harness**: `agy` only (sends `"reply ok"` with `--print-timeout 60s` and a 90 s runner timeout against the bucket's `probeModel`).
- **Budget caps**:
  - `PROBE_PER_BUCKET_SECONDS = 900`: at most 1 probe per `(harness:accountRef, bucket)` every 15 minutes.
  - `PROBE_PER_ACCOUNT_PER_DAY = 12`: at most 12 probes per account per day, enforced locally via `~/.876/daemon/probe-budget.json` (24 h rolling window) and coordinated across machines with an `OperationLease` fencing check on `probe-budget:${harness}:${accountRef}:${day}` (admissions above 12 fail closed with `budget-spent`).
- **Cross-machine probe serialization**: Before running a probe, a machine acquires an `OperationLease` lock (`PROBE_LOCK_TTL_MS = 120_000` ms). Peer machines seeing the lock wait up to `PROBE_LOCK_WAIT_MS = 30_000` ms (polling every 2 s) so two hosts do not probe the same account simultaneously.
- **Token accounting**: Tokens spent by a probe turn are reported via `onTokens` (`engine.recordProbeUsage`) with `source: 'probe'`.

## Eight-step `runPreflight` pipeline

`runPreflight` runs checks in a strict order so disallowed routes and missing workspaces never consume probe turns:

1. **Workspace check**: Verifies `cwd` exists (`workspace-missing`) and that `node_modules` is present when `package.json` exists (`workspace-not-installed`). Skipped for `runtime: 't3'` or `usageOnly: true` (re-run if step 3 moves a T3 request onto a local profile).
2. **Policy eligibility (`runEligibilityStep`)**: Calls execution-policy checks across candidate routes before any quota reading or probe runs. If all candidates are disallowed, fails immediately with `policy-refused`.
3. **Usage & quota (`runUsageStep`)**: Evaluates eligible candidate profiles, consults route health and the usage ledger, runs turn-free readers / bounded probes as needed, and either selects an available candidate (recording `chose <acct> (<refused> exhausted)` if it switched accounts) or fails with `no-quota` (`876-no-quota: <model> ...`) or `auth-required`.
4. **Access mode**: Rejects `trusted` access on unsupported harnesses (`access-unsupported`; only `codex` and `claude` support `trusted`).
5. **Harness availability**: Probes the local harness binary version (`harness-unavailable` if missing or failing).
6. **Auth check**: Runs `profile.authCheck` if configured (`auth-required`: `auth: <acct> on <machine> is signed out`).
7. **Model validation**: Verifies the configured model against discovered/available harness models.
8. **MCP probe**: Runs an MCP server initialization check.

Steps 4–8 are skipped when `usageOnly: true` or when the winning profile uses `runtime: 't3'`.

- **Label vs reference separation**: Local caches, `OperationLease` probe keys, and API snapshots always use the canonical salted `accountRef`, whereas user-facing notices (`876-no-quota`, `chose ...`, and `876-quota: go account=...`) display the friendly label (`profile.account ?? profile.harness` / `account.label`).
- **MCP code mapping**: `DAEMON_PREFLIGHT_TO_PROJECTS_CODE` in MCP delegation tooling translates daemon preflight codes into structured MCP error responses.

## Monthly `usage.budget` guardrail

Separate from provider rate-limit buckets, organizations, teams, and projects can set the enforced `usage.budget` preference (`period: 'month'`, positive `amount`, 3-letter `currency`, up to 5 `warnAtPercent` thresholds in `1..100`, and `mode: 'warn' | 'block-delegation'`).

- Crossing a configured `warnAtPercent` threshold emits deduplicated `usage.budget-warning` execution notices.
- In `block-delegation` mode, when estimated monthly usage meets or exceeds `amount`, new managed delegations are rejected before queueing with `projects/usage-budget-exceeded` (budget lookup errors fail open so telemetry outages do not wedge delegation). Estimates rely on public model prices and are not an invoice.

## `eight76 usage` CLI

```bash
eight76 usage check --harness <harness> --account <account> --model <model>
eight76 usage classify --harness <harness> --account <account> --model <model> [--exit-code <n>] [--signal <s>] [--observed-at <epoch-seconds>]
eight76 usage show
```

- **`check`**: Runs usage preflight (`usageOnly: true`) for `(harness, account, model)`, prints `876-quota: go account=<account>` on success (with any warning in parentheses) or the preflight error message on failure, and exits with:
  - `0` — quota available (`go`)
  - `75` — quota exhausted / suspended (`no-quota`)
  - `1` — `auth-required` or other preflight failure
  - `2` — invalid flags or unmapped account (when `account !== harness` and no matching profile maps it)
- **`classify`**: Reads the trailing `16,000` characters from standard input, runs `parseHarnessEnd`, records either an `exhausted` quota snapshot (`provenance: 'error'`) or an `auth` route suspension into the local ledger and API, prints the parsed JSON result, and exits `0`. (`--observed-at` expects integer epoch seconds and is only accepted by `classify`.)
- **`show`**: Prints the current local usage ledger (`await usage.ledger.read()`) as formatted JSON and exits `0`.

## Runtime quota detection, startup retries, and fallbacks

Quota and auth failures discovered after a worker starts are handled differently depending on whether they occur during the 90-second startup window or after useful work begins:

1. **Output & rollout classification**: `parseHarnessEnd` inspects terminal events and the last 5 lines of output for `codex`, `agy`, and `claude` to identify quota vs auth errors, matching `bucket` and `windowKind`. `parseQuotaReset` extracts relative delays, ISO-8601 timestamps, or local/IANA wall-clock reset times. On exit of Codex or Claude Code executions, the engine also parses native rollout/session logs (`readCodexRollout` / `readClaudeSession`) and queues usage observations (and Codex limit snapshots) through the outbox.
2. **Startup evidence watch (first `90_000` ms)**: While a managed worker is within 90 seconds of `spawnedAt ?? registeredAt`, the engine polls its run log tail with `parseHarnessEnd`. On detecting a `quota` or `auth` failure, it records `startupEvidence`, immediately persists the ledger snapshot and route suspension via `onStartupEvidence` (`handleDelegationExit` with `evidenceOnly: true`), and terminates the process group.
3. **Same-Execution startup retry**: When a managed process exits within `90_000` ms due to `usage-limit` or `auth`, and the delegation has no explicit target (`!hasExplicitTarget`) and `delegation.autoFallback !== 'never'`, the daemon calls `prepareRetry` and re-runs `startDelegation` with `startupRetry: true` on the **same** Execution. Startup retries neither notify the parent nor consume the post-startup fallback allowance. The final notice includes an `attempts:` line naming the attempted profiles and account labels in order; those labels survive daemon journal replay.
4. **Single post-startup fallback**: Once a worker runs past the 90-second startup window, a `usage-limit` or `auth` failure suspends the route (`AgentRouteHealth`), records an `exhausted` `error` limit snapshot, emits a compact `876-ended:` notice (up to 2000 characters), and — when `!hasExplicitTarget`, `delegation.autoFallback !== 'never'`, and the Execution's `continuationNote` does not already begin with `'fallback after'` — creates **at most one** fallback child Execution on the same Brief (`continuationNote` starting with `'fallback after ...'`). Delegations that named an explicit target never auto-switch accounts or profiles.
