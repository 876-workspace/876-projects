---
title: Set up T3 Code with multiple AI accounts
summary: Pair T3 Code environments, map provider instances to logical accounts, add T3 launch profiles, and configure multi-account fallback routing.
layer: guides
kind: how-to
sources:
  - cli/src/daemon/runtimes/t3.ts
  - cli/src/daemon/runtimes/t3-connect.ts
  - cli/src/daemon/runtimes/t3-credentials.ts
  - cli/src/daemon/runtimes/t3-probe.ts
  - cli/src/daemon/t3-usage-source.ts
  - cli/src/daemon/profiles.ts
replaces:
  - /root/projects/876-projects/docs/projects/fleet/t3-multi-account-setup.md
---

# Set up T3 Code with multiple AI accounts

876 Projects can launch and observe threads inside **T3 Code** alongside local CLI harnesses so delegations spread across multiple T3 environments and provider accounts with shared execution-policy checks, route-health tracking, and fleet visibility.

## Before you begin

- Install and start the 876 agent daemon on the host.
- Confirm your T3 Code server(s) are reachable (tested against T3 version `0.1.6`; newer or untested versions emit a one-time warning without blocking launches).
- Note that T3 launches skip local binary/`node_modules` checks unless quota fallback moves work to a local CLI profile, and `eight76 run --attach` does not support T3 profiles because T3 owns remote thread execution.

## Steps

{% steps variant="numbered" %}
{% step title="Pair each T3 environment with a pairing code" scope="operator" expanded=true %}
In T3 Code, open **Settings > Sharing & access** and generate a pairing code for each environment, then pair on the daemon host:

{% code language="bash" title="Pair T3 environments" %}
```bash
eight76 t3 connect --url http://127.0.0.1:3773 --pairing-code <code-1>
eight76 t3 connect --url https://t3-second.example.test --pairing-code <code-2>
```
{% /code %}

{% callout type="caution" title="30-day token lifetime with no refresh" %}
T3 Code issues access tokens that expire after 30 days with no refresh token. Once expired, launches fail with `t3-not-connected`; re-run `eight76 t3 connect` with a fresh pairing code.
{% /callout %}
{% /step %}

{% step title="Register logical accounts and map T3 provider instances" scope="operator" expanded=true %}
Define one logical account per subscription or key and link each T3 `providerInstanceId` so quota suspensions and fallback track each account independently:

{% code language="bash" title="Map T3 provider instances to accounts" %}
```bash
eight76 accounts add claude-a --provider anthropic --label "Claude A" --kind subscription
eight76 accounts add claude-b --provider anthropic --label "Claude B" --kind subscription

eight76 accounts map t3-claude-a \
  --harness claude \
  --account claude-a \
  --t3-instance <t3-provider-instance-id-a>

eight76 accounts map t3-claude-b \
  --harness claude \
  --account claude-b \
  --t3-instance <t3-provider-instance-id-b>
```
{% /code %}

For API-key T3 instances, pass `--api-key-env VAR_NAME` (never pass raw secrets). Accounts and instance bindings sync automatically to the workspace ledger using salted `accountRef` hashes.
{% /step %}

{% step title="Add one Launch Profile per T3 environment and account" scope="operator" expanded=true %}
Create a named profile for each `(environmentUrl, providerInstanceId, harness, model, account)` combination:

{% code language="bash" title="Create T3 launch profiles" %}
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
{% /code %}

Set `--harness` (`claude`, `codex`, and so on) and an explicit `--model` rather than leaving the defaults so project execution rules and account mappings match accurately. `--workspace-strategy` accepts `worktree`, `existing_worktree` (default), or `root`.
{% /step %}

{% step title="Order multi-account fallback in routing policy" scope="operator" expanded=true %}
List T3 profiles and any local CLI fallbacks in preferred order per role. `eight76 routing set` replaces the whole routing policy, so include every role you want to keep:

{% code language="bash" title="Role routing fallback order" %}
```bash
eight76 routing set --yes \
  --profiles-by-role implementer=t3-claude-a,t3-claude-b,claude-local \
  --profiles-by-role reviewer=t3-codex-a,t3-claude-b
```
{% /code %}

Validate configured profiles with `eight76 profiles list` and `eight76 profiles check`.
{% /step %}
{% /steps %}

## What happens next

- The daemon connects to T3 over MCP Streamable HTTP, launches threads with `external` authority, sends 60-second heartbeats while long-polling `t3_thread_wait` (10-minute windows), and reports T3 environment details and deep thread links into `/fleet` and `/agents`.
- `eight76 cancel <executionId>` interrupts the remote T3 thread, and accepting a Brief on the server automatically triggers the daemon to stop the completed T3 thread on its next heartbeat.

## When something goes wrong

| Problem | Cause | Fix |
| --- | --- | --- |
| Launch fails with `t3-not-connected` | T3 access token is missing or exceeded its 30-day lifetime | Generate a new pairing code in T3 Code and run `eight76 t3 connect` |
| Implicit workspace-path thread matching stops working after adding a second T3 server | CWD thread matching works only when **exactly one** valid non-expired T3 environment is paired | Target work explicitly with named `--profile` launch profiles when using 2+ T3 environments |
| Live T3 wait stops updating after daemon restart | Active bindings persist for cancellation/acceptance stop, but in-memory wait loops do not resume (5 consecutive wait failures mark an execution `lost`) | Inspect thread status directly via the T3 thread link or wait for heartbeat reconciliation |
| Quota preflight warns that T3 quota is unverified | No cached ledger window exists and no live T3 usage window source is wired | Preflight proceeds safely; known ledger exhaustions still trigger fallback immediately |

{% under-the-hood title="Under the hood" targetEntity="module:cli/daemon" %}
Pairing (`POST /oauth/mcp/register` + PKCE `S256` `/oauth/mcp/decision`) and credential storage (`~/.876/t3-credentials.json`, `0o600`) live in `cli/src/daemon/runtimes/t3-connect.ts` and `t3-credentials.ts`; thread supervision and persistent binding records (`~/.876/daemon/t3-bindings.json`, `0o600`) live in `cli/src/daemon/runtimes/t3.ts`; heartbeat probing (`TESTED_T3_VERSIONS = ['0.1.6']`) lives in `t3-probe.ts`.

{% source path="cli/src/daemon/runtimes/t3.ts" role="owner" /%}
{% source path="cli/src/daemon/runtimes/t3-connect.ts" role="owner" /%}
{% source path="cli/src/daemon/runtimes/t3-credentials.ts" role="owner" /%}
{% source path="cli/src/daemon/runtimes/t3-probe.ts" symbol="TESTED_T3_VERSIONS" role="owner" /%}
{% source path="cli/src/daemon/t3-usage-source.ts" role="owner" /%}
{% /under-the-hood %}
