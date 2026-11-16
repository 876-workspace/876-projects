# Accounts and quota windows

876 models provider billing credentials and quota state at the logical account level rather than per host, while keeping raw tokens and provider credentials strictly local to each machine. Multiple machines using the same subscription share one logical account, pool their quota window readings, and coordinate fallback when a bucket or credential stops working.

See [Usage preflight and buckets](./usage-preflight-and-buckets.md) for how preflight reads and probes these windows, [T3 setup with several accounts](./t3-multi-account-setup.md) for T3 account mapping, [Machines and the fleet view](./machines-and-fleet-view.md) for machine enrollment, and the [Fleet documentation index](./README.md).

## Logical accounts and machine instances

The API separates shared identity from host-specific paths:

| Concept | Database model / table | Scope | Purpose |
| --- | --- | --- | --- |
| Logical account | `Account` (`projects_accounts`) | Organization tenant, keyed by `(tenantId, accountRef)` | Holds display `label`, `providerKey`, `kind`, `visibility`, `status`, optional `planId` / `planLabel`, data-treatment overrides (`trainsOnInputs`, `zeroRetention`), `renew` / `renewsAt`, and `notes` |
| Machine instance | `AccountInstance` (`projects_account_instances`) | Host-local, keyed by `(tenantId, machineId, harnessKey, configLocation)` | Links one machine's config directory (and optional `t3InstanceId`) to a logical `Account`, tracking `lastSeenAt` |
| Limit snapshot | `AgentLimitSnapshot` (`projects_agent_limit_snapshots`) | Shared across machines, keyed by `(tenantId, harnessKey, accountRef, bucket, windowKind, scopeModel)` | Stores the latest quota reading for one bucket/window regardless of which machine observed it |
| Route health | `AgentRouteHealth` (`projects_agent_route_health`) | Shared across machines, keyed by `(tenantId, scopeKey)` | Records active `quota` (bucket-level) or `auth` (account-level) suspensions and `resetAt` |

### Account fields

- **`kind`**:
  - `subscription` — seat or consumer/coding plan backed by a provider account (for example Claude, Codex, or Antigravity).
  - `api` — metered API credential (for example OpenRouter).
  - `install` — an install-scoped configuration keyed to one machine and config location (such as OpenCode or a subscription whose provider account ID cannot be read locally).
- **`visibility`**: `private` (default) or `organization`.
- **`status`**: `active` (default), `exhausted`, `suspended`, or `disabled`.
- **Data-treatment overrides**: `trainsOnInputs` (`boolean | null`) and `zeroRetention` (`boolean | null`) override plan defaults when explicitly set (`null` defers to the linked plan or leaves retention unconfirmed). Only the account owner (`ownerUserId`) may update these overrides (`projects/forbidden` otherwise). See [Plans and subscriptions](./plans-and-subscriptions.md) for plan defaults.

## Salted `accountRef` identity and secret hygiene

876 never sends OAuth tokens, refresh tokens, API keys, or raw email addresses to the API to identify an account.

1. When a machine enrolls via `POST /v1/organizations/:organizationId/delivery/machines/enroll`, the API returns the organization's per-tenant `accountRefSalt` (`Tenant.accountRefSalt`). The daemon stores this salt locally in `~/.876/machine-credential.json` with mode `0600`.
2. For provider-identified accounts, `formatAccountRefPayload` joins `${salt.trim()}\0${providerKey.trim()}\0${identity.trim()}` and `computeAccountRef` takes the SHA-256 hex digest. The resulting `accountRef` is deterministic across every machine in the same organization that uses the same provider identity.
3. For install-scoped accounts (OpenCode, or low-confidence fallback when no provider account ID can be read locally), `buildInstallAccountIdentity` constructs `install:${machineId.trim()}:${configLocation.trim()}` and hashes it with `computeInstallAccountRef`. Including `machineId` and `configLocation` ensures unrelated installs on different machines never merge.

Local definitions live in `~/.876/accounts.json` (mode `0600`). Built-in secret guards (`assertNoSecretText`, `assertSafeEnvVarName`, and `assertSafeEnvMap`) reject raw token strings, secret-looking patterns, and literal key values before anything is written to `~/.876/accounts.json` or synced to the API. For API-key accounts such as OpenRouter, configure an environment variable **name** (for example `--api-key-env OPENROUTER_API_KEY`) rather than the secret value itself.

### Local non-secret metadata detection

`readProviderAccountMetadata` inspects local config files strictly for non-secret identifiers and skips token files:

| Harness / provider | Files inspected | Non-secret fields read | Files never read / special handling |
| --- | --- | --- | --- |
| Codex (`codex` / `openai`) | `<configDir>/auth.json` | `tokens.account_id`, `tokens.accountId`, `auth.account_id`, `auth.accountId`, `auth.chatgpt_account_id` | Falls back to `computeInstallAccountRef` with `confidence: 'low'` if absent |
| Claude Code (`claude` / `anthropic`) | `.claude.json` (and parent directory `.claude.json` when dir basename is `.claude`), `config.json`, `settings.json`, `account.json` | `oauthAccount.accountUuid`, `accountUuid`, `account_uuid`, `oauthAccount.organizationUuid`, `organizationUuid`, `userID`, `accountId` | Never reads `.credentials.json` |
| Antigravity (`agy` / `google`) | `google_accounts.json`, `account.json`, `settings.json`, `antigravity.json` | `googleAccountId`, `accountId`, `userId`, `sub`, `id`, `active` | Never reads `oauth_creds.json`; if `active` contains `@`, `providerAccountId` remains `null` in `~/.876/accounts.json` while `active` is hashed transiently into `accountRef` |
| OpenCode (`opencode`) | — | Machine ID + config directory | Always `kind: 'install'` with `confidence: 'high'` |

When scanning a machine, `detectAccounts` inspects:

- `~/.claude` and `~/.claude-*`
- `~/.codex` and `~/.codex-*`
- `~/.gemini` (`agy`) and `~/agy*-home/.gemini`
- `~/.local/share/opencode` (or `~/.config/opencode`)
- Any distinct `configDir` paths configured in `~/.876/profiles.json`

At runtime, instance environment resolution honors `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, and `HOME`.

## Managing accounts with `eight76 accounts`

```bash
eight76 accounts list [--json]

eight76 accounts add <accountKey> --provider <providerKey> \
  [--label <label>] [--kind <subscription|api|install>] \
  [--provider-account-id <id>] [--account-ref <ref>] \
  [--plan <planLabel>] [--status <status>] [--renew <renew>] \
  [--visibility <private|organization>] [--notes <text>] [--json]

eight76 accounts map <instanceId> --harness <harness> --account <accountKey> \
  [--config-dir <path>] [--env <VAR_NAME|KEY=VALUE>] [--api-key-env <VAR_NAME>] \
  [--t3-instance <id>] [--provider <providerKey>] [--label <label>] \
  [--kind <subscription|api|install>] [--provider-account-id <id>] [--json]

eight76 accounts detect [--apply] [--salt <salt>] [--machine-id <id>] [--json]

eight76 accounts set-window <accountKeyOrRef> --harness <harness> \
  --bucket <bucket> --window <windowKind> \
  [--state <available|exhausted>] [--used <n>] [--limit <n>] [--used-percent <n>] \
  [--unit <unit>] [--scope <scope>] [--raw-id <id>] [--scope-model <model>] \
  [--resets-at <unix|iso>] [--resets-in <seconds|duration>] \
  [--observed-at <unix|iso>] [--json]
```

- `detect` prints discovered harness installations and derived references in dry-run mode unless `--apply` is passed to update `~/.876/accounts.json` and sync instances.
- `map` binds a harness profile/instance (by `configDir`, `env`, `apiKeyEnv`, or `t3InstanceId`) to a logical account in `~/.876/accounts.json`.
- `set-window` records a `manual` limit snapshot into the local ledger and pushes it to the API when connected, allowing operators to seed or override a quota window or recovery time directly.

## API endpoints and daemon synchronization

All account, limit-snapshot, and fleet routes live under `/v1/organizations/:organizationId`:

| Endpoint | Purpose |
| --- | --- |
| `POST /delivery/accounts` | Upsert a logical `Account` |
| `GET /delivery/accounts` | List accounts (optional query filters: `providerKey`, `kind`, `visibility`, `status`) |
| `GET /delivery/accounts/:accountRef` | Retrieve one logical account |
| `PATCH /delivery/accounts/:accountRef` | Update account metadata (`status`, `label`, `visibility`, `planLabel`, `trainsOnInputs`, `zeroRetention`, `notes`, `renew`, `renewsAt`) |
| `POST /delivery/account-instances` | Upsert a machine-local `AccountInstance` binding |
| `POST /delivery/limit-snapshots` | Upsert up to 50 quota window readings (`limitSnapshotInputSchema`) |
| `GET /delivery/usage/summary` | Retrieve token/estimated-cost groups and current account limit windows (`since`, optional `until`, `groupBy`, `projectId`, `runId`; maximum 366-day range) |
| `GET /delivery/fleet` | Retrieve machine health, suspended routes, and aggregated logical accounts with windows |
| `POST /delivery/route-health` | Upsert route suspension or healthy status |

When the daemon enrolls a machine, its `onEnrolled` hook runs `syncAccountsToApi` to upsert all configured local accounts and instances. Common API errors for account mutations and lookups are `projects/account-not-found`, `projects/forbidden`, and `projects/invalid-request`.

## Open quota window model and cross-machine aggregation

Rather than baking provider-specific tiers into database columns, `AgentLimitSnapshot` (`limitSnapshotInputSchema`) uses open string fields for buckets, windows, units, and scopes:

- **`bucket`**: Quota pool shared by one or more models on a harness (for example `claude`, `argon`, `gemini`, `codex`, `openrouter`, `openrouter:free`).
- **`windowKind`**: Open string with well-known values `five_hour`, `daily`, `weekly`, `weekly_model`, `monthly`, `credits`, and `balance`. `windowMinutes` stores the numeric duration (`null` when unknown or inferred without an explicit duration).
- **`scope`**: Open string with well-known values `account`, `model`, `model_family`, `tool`, and `pool` (default `account`). Optional `scopeModel` and `rawId` disambiguate model-specific or provider-native sub-windows.
- **`unit`, `used`, `limit`, `usedPercent`**: Optional numeric utilization fields (`usedPercent` bounded `0..100`).
- **`state`**: Stored as `available` or `exhausted`. Consumers derive `presumed-available` once `resetsAt !== null && resetsAt <= now`.
- **`provenance`**: `t3`, `reader`, `reported`, `probed`, `error`, `inferred`, or `manual`.
- **`confidence`**: `high`, `medium` (default), or `low`.
- **`resetsAt` & `observedAt`**: Integer Unix timestamps in seconds (`resetsAt` may be `null`).

### Cross-machine deduplication, freshness, and reset clearing

1. **Shared key omits `machineId`**: Because `AgentLimitSnapshot` is keyed by `(tenantId, harnessKey, accountRef, bucket, windowKind, scopeModel)`, machine B automatically sees quota exhaustion or headroom observed on machine A (`observedOnMachineId` is recorded for attribution only).
2. **Monotonic `observedAt`**: Upserts reject or ignore older timestamps so delayed telemetry from one machine cannot overwrite a fresher reading from another.
3. **Automatic quota suspension clearing**: Recording a snapshot with `state: 'available'` clears matching `reason: 'quota'` entries in `AgentRouteHealth` for that `(harnessKey, accountRef, bucket)` with `observedAt <= values.observedAt`.
4. **Tightest window & next available calculation**:
   - `selectTightestWindow` identifies the most constrained window on an account for summary badges (`tightestWindow`).
   - `computeNextAvailableAt` calculates when an exhausted account or bucket becomes usable: an account-wide suspension (`!bucket && !model`) with a `null` or already-expired `resetAt` produces `null` (unknown / signed out). Within each `(harnessKey, bucket, scopeModel ?? '')` scope, it takes `Math.max` of active future reset timestamps (or `null` if any active exhaustion has no future reset), then takes `Math.min` across scopes to report the earliest bucket likely to recover.
5. **Staleness and freshness thresholds**:
   - **30-minute staleness (`1800` seconds)**: Snapshots older than 1800 seconds are marked stale in fleet aggregation, UI rendering, and the daemon usage ledger. Accounts with zero windows are also marked stale **unless `kind === 'api'`** (so idle API-key accounts without limit snapshots are not flagged stale).
   - **10-minute ledger freshness (`600` seconds)**: Within 600 seconds, preflight treats cached local readings as fresh enough to skip redundant turn-free reads or paid probes; the daemon caches API ledger fetches for `30_000` ms (30 seconds).

## Fleet UI and MCP output

- **Fleet Web UI**:
  - **`AccountsStrip`** (`src/features/fleet/accounts-strip.tsx` on the Fleet page) displays each logical account's `label`, `providerKey`, status badges (`Out of quota`, `Stale`), and per-bucket/window progress rows (`Available`, `Out of quota`, `Unknown`).
  - `windowLabel` (`src/features/fleet/fleet-model.ts`) formats window kinds (`five_hour` renders as `5-hour`, underscores become spaces) and prefixes `~` when `windowMinutes === null || provenance === 'inferred'` (for example `~5-hour`).
  - Displays `Next available` grouped by model family (`now on ...`, `<account> at HH:MMZ`, `<account> signed out`, or `<account> reset unknown`).
  - **`T3ThreadLink`** (`src/features/fleet/t3-thread-link.tsx`) renders deep links next to T3-backed runtime sessions inside `MachineAgents` (`src/features/fleet/machine-agents.tsx`) and `SessionFleetLine` (`src/features/agents/fleet/session-fleet-line.tsx`).
- **MCP `eight76 fleet`** (available to agents and orchestrators with `projects.read`): includes `Accounts:` and `Suspended routes:` sections summarizing shared account windows and active route suspensions.
- **MCP `eight76 usage`** (orchestrator tool with `projects.read`): returns `groups` (token counts plus `costLabel: 'estimate'`, setting `estimatedCost` to `null` whenever `unpricedObservations > 0`) alongside `Limits:` grouped per logical account with human-readable availability (`now`, `at HH:MMZ (in ...)`, `signed out`, `reset unknown`, or `unverified`).
