---
title: Usage preflight, quota buckets, and fallback runbook
summary: Configure quota bucket pools, diagnose turn-free readers and bounded agy probes, enforce monthly usage budgets, and operate the eight76 usage CLI.
layer: operations
kind: runbook
sources:
  - cli/src/daemon/buckets.json
  - cli/src/daemon/buckets.ts
  - cli/src/daemon/usage-ledger.ts
  - cli/src/daemon/usage-preflight.ts
  - cli/src/daemon/usage-probe.ts
  - cli/src/daemon/usage-readers.ts
  - cli/src/daemon/usage-command.ts
  - cli/src/daemon/preflight.ts
replaces:
  - /root/projects/876-projects/docs/projects/fleet/usage-preflight-and-buckets.md
---

# Usage preflight, quota buckets, and fallback runbook

**Owner:** 876 Projects Fleet Runtime.

Before starting a managed worker, T3 delegation, or `eight76 usage check`, the daemon evaluates workspace health, execution policy, shared quota buckets, cached limit snapshots, turn-free readers, and bounded probes so exhausted or signed-out accounts fail fast or switch to an available sibling account.

## Seed quota buckets (`buckets.json`)

Exhausting one model in a bucket suspends every other model mapped to that same `(harnessKey, accountRef, bucket)`. Seed rules live in `cli/src/daemon/buckets.json` and can be extended in `~/.876/buckets.json`:

| Harness | Model glob patterns | Bucket | Windows | Default probe model |
| --- | --- | --- | --- | --- |
| `agy` | `claude-*`, `gpt-oss-*` | `claude` | `five_hour` (300 m), `weekly` (10080 m) | `claude-sonnet-5-5-low` |
| `agy` | `gemini-4-argon-*`, `gemini-pro-orchestrator-*` | `argon` | `weekly` (10080 m) | `gemini-4-argon-low` |
| `agy` | `gemini-*` | `gemini` | `five_hour` (300 m), `weekly` (10080 m) | `gemini-3.8-flash-low` |
| `codex` | `*` | `codex` | `five_hour` (300 m), `weekly` (10080 m) | None (turn-free reader only) |
| `claude` | `*` | `claude` | `five_hour` (300 m), `weekly` (10080 m) | None (turn-free reader only) |

Unmatched models fall back to a bucket named after `harness`. When two distinct buckets on one account report identical reset timestamps within `BUCKET_SUSPECT_SECONDS = 2` s, the daemon logs `bucket-map-suspect`.

## Local ledger, suspensions, readers, and bounded probes

`UsageLedger` (`~/.876/daemon/usage.json`, `cli/src/daemon/usage-ledger.ts`) caches readings alongside a local outbox (`PENDING_MAX = 500`):

- **`LEDGER_FRESH_SECONDS = 600` (10 min):** Skips turn-free reads and paid probes.
- **`LEDGER_STALE_SECONDS = 1800` (30 min):** Marks readings stale and expires reset-less `quota` suspensions (`LEDGER_API_CACHE_MS = 30_000` ms).
- **Quota vs auth suspensions:** `quota` suspensions key on `(harness, accountRef, bucket)` with `model: null` and auto-clear at `resetAt`, after 1800 s if reset-less, or on a fresh `available` snapshot. `auth` suspensions key on `(harness, accountRef)` with `bucket: null, resetAt: null` and **never expire on a timer** — they clear only when auth succeeds again or a `healthy` update arrives.
- **Turn-free readers (`usage-readers.ts`):** T3 (`readT3UsageWindows`, `provenance: 't3'`), OpenRouter (`/key` and `/credits` via `apiKeyEnv`, buckets `openrouter` & `openrouter:free`), Antigravity (`agy -p /usage --output-format json`), Claude Code (`claude -p /usage --output-format json`), and Codex (`codex app-server --listen stdio://` `account/rateLimits/read`, falling back to latest `rollout-*.jsonl`).
- **Bounded paid probes (`probeBucket`, `agy` only):** Runs `"reply ok"` (`--print-timeout 60s`, 90 s runner cap) against `probeModel`, capped at **1 probe per 15 min per bucket** (`PROBE_PER_BUCKET_SECONDS = 900`) and **12 probes per account per 24 h** (`PROBE_PER_ACCOUNT_PER_DAY = 12` in `~/.876/daemon/probe-budget.json` plus cross-machine `OperationLease` fencing on `probe-budget:${harness}:${accountRef}:${day}`; above 12 fails closed with `budget-spent`). Serialized across machines via `OperationLease` (`PROBE_LOCK_TTL_MS = 120_000` ms, peer wait `30_000` ms). Probe token usage records with `source: 'probe'`.

## Eight-step `runPreflight` pipeline

1. **Workspace check** (`cwd` exists, `node_modules` present; skipped for `t3` or `usageOnly`).
2. **Policy eligibility (`runEligibilityStep`)** — drops policy-refused candidates before touching quota or probes (`policy-refused`).
3. **Usage & quota (`runUsageStep`)** — checks ledger, route health, turn-free readers, and bounded probes; selects an available candidate or fails with `no-quota` / `auth-required`.
4. **Access mode** (`trusted` allowed only on `codex` and `claude`).
5. **Harness binary check** (`harness-unavailable`).
6. **Auth check** (`profile.authCheck` → `auth-required`).
7. **Model check** against discovered models.
8. **MCP initialization probe** (steps 4–8 skipped for `t3` or `usageOnly`).

Monthly spend guardrails use the enforced `usage.budget` preference (`period: 'month'`, `amount`, `currency`, up to 5 `warnAtPercent` thresholds, `mode: 'warn' | 'block-delegation'`); `block-delegation` rejects new managed launches with `projects/usage-budget-exceeded` while failing open on telemetry outages.

## CLI diagnostics (`eight76 usage`)

```bash
# Dry-run usage preflight: exits 0 (go), 75 (no-quota), 1 (auth/other), 2 (invalid flags/unmapped)
eight76 usage check --harness <harness> --account <account> --model <model>

# Classify trailing 16,000 stdin chars into exhausted snapshot or auth suspension
eight76 usage classify --harness <harness> --account <account> --model <model> [--exit-code <n>] [--signal <s>] [--observed-at <epoch>]

# Print formatted local usage ledger
eight76 usage show
```

## Runtime quota detection, startup retries, and fallbacks

- **First 90 s (`startupEvidence`):** Engine polls the run log tail with `parseHarnessEnd`; on quota/auth failure it persists the snapshot/suspension immediately, terminates the group, and — for unpinned targets with `delegation.autoFallback !== 'never'` — retries on the **same Execution** (`startupRetry: true`) without notifying the parent or spending the post-startup fallback.
- **After 90 s (single fallback):** Suspends the route, records an `exhausted` snapshot (`provenance: 'error'`), emits `876-ended:` (capped at 2,000 chars), and spawns **at most one** continuation child on the same Brief (`continuationNote` starting with `'fallback after ...'`). Pinned targets never auto-switch.

## Settings and sources

{% source path="cli/src/daemon/buckets.json" role="owner" /%}
{% source path="cli/src/daemon/buckets.ts" role="owner" /%}
{% source path="cli/src/daemon/usage-ledger.ts" symbol="LEDGER_STALE_SECONDS" role="owner" /%}
{% source path="cli/src/daemon/usage-preflight.ts" role="enforcer" /%}
{% source path="cli/src/daemon/usage-probe.ts" role="owner" /%}
{% source path="cli/src/daemon/usage-readers.ts" role="owner" /%}
{% source path="cli/src/daemon/usage-command.ts" role="owner" /%}
{% source path="cli/src/daemon/preflight.ts" role="enforcer" /%}
