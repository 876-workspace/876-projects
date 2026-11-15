# T3 setup with several accounts

876 Projects can launch and observe threads in **T3 Code** alongside local CLI harnesses, letting you spread work across multiple T3 environments and multiple model-provider accounts (such as separate Anthropic subscriptions, OpenAI accounts, or API keys configured in T3) with unified execution policy checks, route-health tracking, and fleet visibility.

Related guides: [Accounts and quota windows](./accounts-and-quota-windows.md) · [Usage preflight and buckets](./usage-preflight-and-buckets.md) · [Installing the daemon on another machine](./daemon-install.md) · [Machines and the fleet view](./machines-and-fleet-view.md) · [Fleet documentation index](./README.md)

## How T3 integration works

Unlike local CLI profiles (`runtime: "process"`), a T3 Launch Profile (`runtime: "t3"`) connects to a T3 Code server over **MCP Streamable HTTP** (`cli/src/daemon/runtimes/t3.ts`):

- **No local worker process**: The daemon calls `t3_thread_launch`, binds an Execution with `provider: "t3"` and `authority: "external"` (storing `threadRef`, `runRef`, `machineId`, and `metadata.environmentUrl`), and tracks progress via `t3_thread_wait` (10-minute calls, `T3_TIMING.waitMs = 600_000`), `t3_thread_read` (`view: "activity"`, emitting runtime events with `source: "t3"`), and 60-second heartbeats (`T3_TIMING.heartbeatMs = 60_000`).
- **Preflight still applies**: Before contacting T3, `cli/src/daemon/delegations.ts` and `cli/src/daemon/preflight.ts` run execution-policy eligibility (`policyEligibility`) and usage preflight (`runUsageStep`) so disallowed models, signed-out routes, and exhausted accounts are caught or rerouted onto another healthy profile. Local workspace `node_modules`, CLI binary, and access-mode checks are skipped for T3 launches unless quota fallback selects a non-T3 local profile.
- **No `--attach` tmux mode**: `eight76 run --attach` refuses `runtime: "t3"` profiles because T3 owns thread execution remotely.

## 1. Pair each T3 environment (`eight76 t3 connect`)

In T3 Code, open **Settings → Sharing & access** and generate a pairing code for each T3 environment you want to delegate to (local or remote). Then pair that environment on the daemon host:

```bash
eight76 t3 connect --url http://127.0.0.1:3773 --pairing-code <code-1>
eight76 t3 connect --url https://t3-second.example.test --pairing-code <code-2>
```

`cli/src/daemon/runtimes/t3-connect.ts` performs RFC 7591 dynamic client registration (`POST /oauth/mcp/register`), exchanges the pairing code with PKCE S256 (`POST /oauth/mcp/decision` with `_tag: "pairing-code"` and `access: "approval-required"`), and saves `{ accessToken, expiresAt, scope }` in **`~/.876/t3-credentials.json`** (mode `0o600`), keyed by normalized URL (`normalizeT3Url` strips trailing slashes).

> **30-day token expiry:** T3 Code issues access tokens with a 30-day lifetime and **no refresh token** (`cli/src/daemon/runtimes/t3-credentials.ts`). Once expired (or missing), T3 delegations fail at launch with `t3-not-connected` (surfaced as `[t3-not-connected]` by `eight76 delegate` and mapped to `projects/invalid-request` by MCP `mapDaemonPreflightCode`); re-run `eight76 t3 connect` with a fresh pairing code.

## 2. Register accounts and map T3 provider instances

To track usage, route health, and fallback independently per subscription or key inside T3, register each logical account and link each T3 `providerInstanceId` in `~/.876/accounts.json` (`cli/src/daemon/accounts.ts`, `cli/src/daemon/accounts-command.ts`):

```bash
# 1. Define logical accounts (or reuse ones created via `eight76 accounts detect --apply`)
eight76 accounts add claude-a --provider anthropic --label "Claude A" --kind subscription
eight76 accounts add claude-b --provider anthropic --label "Claude B" --kind subscription

# 2. Map each T3 provider instance onto the corresponding account and harness
eight76 accounts map t3-claude-a \
  --harness claude \
  --account claude-a \
  --t3-instance <t3-provider-instance-id-a>

eight76 accounts map t3-claude-b \
  --harness claude \
  --account claude-b \
  --t3-instance <t3-provider-instance-id-b>
```

Key account and usage rules for T3:

- **Secrets stay out of `accounts.json`**: Never pass raw API keys or tokens; `accounts.ts` rejects secret strings (`assertNoSecretText`). For API-key T3 instances, pass `--api-key-env VAR_NAME` (the environment variable name only).
- **Automatic workspace sync**: `eight76 accounts add`, `eight76 accounts map`, and daemon startup (`onEnrolled`) call `syncAccountsToApi`, hashing local accounts with the tenant's `accountRefSalt` and syncing instance bindings (including `t3InstanceId`) to `/delivery/accounts` and `/delivery/account-instances`.
- **Quota tracking with T3**: During preflight (`cli/src/daemon/usage-preflight.ts`), any existing suspension or exhausted ledger reading already recorded for `accountRef` blocks the route immediately and lets fallback try the next account. When no settled ledger window exists yet and no `T3UsageWindowSource` (`t3Source`) is wired in the daemon, T3 cannot be probed locally — preflight warns that quota for the profile is unverified and proceeds. When a `T3UsageWindowSource` is configured (`cli/src/daemon/t3-usage-source.ts`), `readT3UsageWindows` maps readings for `t3InstanceId` onto the mapped `accountRef` with `provenance: "t3"`.

## 3. Add Launch Profiles per account and T3 environment

Create one named profile in `~/.876/profiles.json` for each `(environmentUrl, providerInstanceId, harness, model, account)` route you want available (`cli/src/cli.ts`, `cli/src/daemon/profiles.ts`):

```bash
eight76 profiles add t3-claude-a \
  --runtime t3 \
  --environment-url http://127.0.0.1:3773 \
  --provider-instance <t3-provider-instance-id-a> \
  --harness claude \
  --model claude-sonnet-4-6 \
  --account claude-a \
  --workspace-strategy existing_worktree

eight76 profiles add t3-claude-b \
  --runtime t3 \
  --environment-url http://127.0.0.1:3773 \
  --provider-instance <t3-provider-instance-id-b> \
  --harness claude \
  --model claude-sonnet-4-6 \
  --account claude-b \
  --workspace-strategy existing_worktree
```

| Flag | Required for T3 | Behavior |
| --- | --- | --- |
| `--runtime t3` | Yes | Marks the entry as a T3 Code launch profile. |
| `--environment-url <url>` | Yes | Normalized and matched against `~/.876/t3-credentials.json`. |
| `--provider-instance <id>` | Recommended | Passed as `providerInstanceId` to `t3_thread_launch` to choose a specific T3 provider account/instance. |
| `--workspace-strategy` | No | `worktree`, `existing_worktree`, or `root` (defaults to `existing_worktree`). |
| `--harness <harness>` | Recommended | CLI defaults to `"t3"` if omitted; set the underlying harness (`claude`, `codex`, etc.) so policy rules and `resolveProfileAccount` match your mapped account instances. |
| `--model <model>` | Optional | CLI defaults to `"default"` (omits `model` on `t3_thread_launch` so T3 uses the instance default). Set an explicit model for policy enforcement and exact model routing. |
| `--account <accountKey>` | Recommended | Binds the profile to the account key in `~/.876/accounts.json` for preflight quota checks and fallback. |

### Ordering multi-account fallback

Configure `profilesByRole` via `agent_routing_config` (MCP) or your organization/project routing policy so delegations try accounts in order, or fail over between T3 and local CLI profiles automatically:

```json
{
  "profilesByRole": {
    "implementer": ["t3-claude-a", "t3-claude-b", "claude-local"],
    "reviewer": ["t3-codex-a", "t3-claude-b"]
  }
}
```

Inspect active profiles locally with `eight76 profiles list` or validate them with `eight76 profiles check`.

## 4. Machine probing, fleet display, and lifecycle caveats

- **T3 probing on heartbeats (`cli/src/daemon/runtimes/t3-probe.ts`)**: `MachineMonitor` executes `t3 --version`, `t3 status`, and `t3 environment list` (falling back to `~/.local/bin/t3`), reporting `t3EnvironmentId`, `t3Version`, and up to 50 `t3LinkedEnvironments` (`{ id, label, url, status }`) on the machine record. `TESTED_T3_VERSIONS` is currently `['0.1.6']`; untested versions log a one-time warning rather than blocking launches.
- **Fleet UI & MCP (`src/features/fleet/`, `mcp/src/fleet.ts`)**: Live T3 threads appear on machine cards and `/agents` session rows with an `Unknown` provenance badge (`reported` wire provenance / `external` authority), `Source T3`, and a `T3 thread` link opening the reported environment URL.
- **Stopping & auto-stopping on Brief acceptance**:
  - `eight76 cancel <executionId>` calls `cancelT3Delegation`, sending `t3_thread_interrupt`.
  - When an Execution bound to a T3 thread is accepted on the server, `machineHeartbeat` returns it in `acceptedT3Executions`, and the daemon automatically calls `stopT3Thread` (`t3_thread_interrupt` with `stop: true`) and records `metadata.t3Stopped: true`.
- **Single-environment caveat for CWD thread matching**: `matchT3ThreadByCwd` (`cli/src/daemon/runtimes/t3.ts`) can match an already-running T3 thread by workspace path only when **exactly one** valid non-expired environment exists in `~/.876/t3-credentials.json`. With two or more paired T3 environments, always target work through explicit Launch Profiles (`--profile`) rather than relying on implicit CWD thread matching.
- **Active watch across daemon restarts**: Active T3 bindings persist in `~/.876/daemon/t3-bindings.json` (mode `0o600`) so cancellation and acceptance-stop can look up the environment URL, while in-memory `t3_thread_wait` polling loops stop if the daemon restarts (5 consecutive wait failures mark an Execution `lost`).
