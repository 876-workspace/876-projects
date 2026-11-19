---
title: Accounts and shared quota windows
summary: Pool AI provider accounts and quota window readings across machines using salted logical account identities without uploading credentials or email addresses.
layer: guides
kind: feature
sources:
  - cli/src/daemon/accounts.ts
  - cli/src/daemon/accounts-command.ts
  - cli/src/daemon/quota.ts
  - sdk/src/accounts.ts
  - sdk/src/usage-ledger.ts
  - apps/api/src/modules/delivery/delivery.accounts-service.ts
replaces:
  - /root/projects/876-projects/docs/projects/fleet/accounts-and-quota-windows.md
---

# Accounts and shared quota windows

876 Projects models AI provider subscriptions and API keys as logical organization accounts while keeping all OAuth tokens, refresh tokens, API keys, and raw email addresses strictly local to each machine. Multiple hosts sharing the same subscription pool quota readings and coordinate fallback automatically.

## In plain words

When a machine enrolls, it receives the organization's per-tenant salt and hashes non-secret local provider identifiers into a deterministic `accountRef`. Every machine using that same Claude, Codex, or Antigravity account produces the exact same `accountRef`, so quota exhaustion observed on one machine immediately protects delegations on every other machine without ever sending secrets over the wire.

## How to use it

Manage local accounts and manual window overrides with `eight76 accounts`:

{% code language="bash" title="Manage logical accounts and windows" %}
```bash
# Inspect configured local accounts and instances
eight76 accounts list [--json]

# Auto-discover local Claude, Codex, Antigravity, and OpenCode installs
eight76 accounts detect [--apply]

# Add a logical account explicitly
eight76 accounts add <accountKey> --provider <providerKey> \
  [--label <label>] [--kind subscription|api|install] \
  [--provider-account-id <id>] [--visibility private|organization]

# Map a host-local harness directory, API key env var name, or T3 instance to a logical account
eight76 accounts map <instanceId> --harness <harness> --account <accountKey> \
  [--config-dir <path>] [--api-key-env <VAR_NAME>] [--t3-instance <id>]

# Record a manual quota window reading or reset time
eight76 accounts set-window <accountKeyOrRef> --harness <harness> \
  --bucket <bucket> --window <windowKind> \
  [--state available|exhausted] [--used-percent <n>] [--resets-in <duration>]
```
{% /code %}

- **Secret hygiene:** Built-in guards reject raw tokens, secret-looking strings, and literal key values before writing local account config or syncing to the API. For metered API accounts such as OpenRouter, pass an environment variable name (`--api-key-env OPENROUTER_API_KEY`) rather than the secret value.
- **Account kinds:** `subscription` (seat or consumer/coding plan), `api` (metered API key), or `install` (install-scoped account keyed to machine ID and config directory so unrelated installs never collide).
- **Visibility and ownership:** Accounts default to `private` visibility (or `organization`) and status `active` (`exhausted`, `suspended`, `disabled`). Only the account owner may update `trainsOnInputs` and `zeroRetention` data-treatment overrides.

## How it works

### Non-secret local detection

Account discovery inspects standard local harness directories (`~/.claude*`, `~/.codex*`, `~/.gemini`, `~/agy*-home/.gemini`, `~/.local/share/opencode`, plus configured profile directories) and reads only non-secret account IDs while skipping credential files (never reading Claude `.credentials.json` or Antigravity `oauth_creds.json`). If Antigravity stores an email address in `active`, it is hashed transiently into `accountRef` without saving the email string.

### Open quota windows and cross-machine aggregation

Limit snapshots use open strings rather than hard-coded provider tiers:

- **`bucket`:** Shared quota pool (such as `claude`, `argon`, `gemini`, `codex`, `openrouter`, `openrouter:free`).
- **`windowKind`:** Well-known values `five_hour`, `daily`, `weekly`, `weekly_model`, `monthly`, `credits`, and `balance`, plus optional `windowMinutes`.
- **`scope`:** `account` (default), `model`, `model_family`, `tool`, or `pool`, with optional `scopeModel` and `rawId`.
- **`state` and provenance:** Stored as `available` or `exhausted` (consumers derive `presumed-available` once `resetsAt` passes), tagged with provenance (`t3`, `reader`, `reported`, `probed`, `error`, `inferred`, `manual`) and confidence (`high`, `medium`, `low`).

Snapshots are keyed across the whole organization without `machineId`, reject older `observedAt` timestamps so delayed telemetry cannot overwrite fresher readings, and automatically clear matching `quota` route suspensions when an `available` reading arrives.

- **Freshness thresholds:** Snapshots stay fresh for **10 minutes** (skipping redundant probes) and become **stale after 30 minutes** (idle `api` accounts with zero windows are never flagged stale).
- **Visibility surfaces:** The Fleet web page renders per-account status badges, window bars, and **Next available** summaries grouped by model family; CLI commands `eight76 fleet` and `eight76 usage` surface the same shared accounts, suspended routes, and estimated usage costs.

{% under-the-hood title="Under the hood" targetEntity="module:cli/daemon" %}
Salted SHA-256 `accountRef` computation (`formatAccountRefPayload`, `computeAccountRef`, `computeInstallAccountRef`), secret guards (`assertNoSecretText`), and local detection live in `cli/src/daemon/accounts.ts` and `sdk/src/accounts.ts`. Server tables (`projects_accounts`, `projects_account_instances`, `projects_agent_limit_snapshots`, `projects_agent_route_health`) and endpoints (`/delivery/accounts`, `/delivery/account-instances`, `/delivery/limit-snapshots`, `/delivery/usage/summary`, `/delivery/fleet`) live in `apps/api/src/modules/delivery/`.

{% source path="cli/src/daemon/accounts.ts" role="owner" /%}
{% source path="cli/src/daemon/accounts-command.ts" role="owner" /%}
{% source path="sdk/src/accounts.ts" role="owner" /%}
{% source path="apps/api/src/modules/delivery/delivery.accounts-service.ts" role="owner" /%}
{% /under-the-hood %}
