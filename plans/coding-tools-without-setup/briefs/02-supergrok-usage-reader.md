# SuperGrok usage reader

## Objective

A signed-in Grok account appears in the usage ring, sheet, fleet status and launch advice with its weekly limit, reset time and plan, on its own.

## Scope

- `cli/src/daemon/accounts.ts`, `usage-installs.ts`, `usage-collector.ts`, `usage-readers.ts`, `plan-label.ts`, `buckets.json`
- `sdk/src/usage-summary.ts`
- `cli/src/harnesses/adapters.ts` and where binaries are looked up, for requirement 4
- The tests beside these files, and `src/features/usage/usage-fixtures.ts` if a new name needs it

Phase 1 is on the branch already. Read `../plan.md` and `../decisions/D02-grok-usage-source.md` first.

## Requirements

### 1. The account

- Detect `~/.grok`, and `~/.grok-*` directories as further installs, the way Codex directories are found. The variable that points Grok at a directory is `GROK_HOME`; confirm it in `/root/.grok/README.md` or `/root/.grok/docs` before using it in `ACCOUNT_CONFIG_VARIABLES`.
- Signed in: `auth.json` exists and is larger than 2 bytes. Read its size only; a signed-out file is `{}`.
- Provider `xai`, kind `subscription`.
- Identity: the principal ID from `_x.ai/auth/info`, hashed like other identities, so two machines signed in to one account make one account. Use the team ID when the principal is a team. Detection must stay quick: keep the identity with the account once read, and read it again when `auth.json` changes. Until it is read, the account has low confidence, and must not stay as a second account afterwards.
- Never store or log the email, name or picture that response carries.

### 2. The reader

Start `[grok, agent, --no-leader, stdio]` with the install's environment and send JSON-RPC lines, as the Codex branch of `readHarnessUsage` does:

1. `initialize` with `{"protocolVersion":1,"clientCapabilities":{}}`. Wait for its answer before the next request.
2. `_x.ai/billing` with `{}`.
3. `_x.ai/auth/info` with `{}` when the identity is needed.

Open no session. End the process when the answers are in or at the timeout, and leave no child behind. Notifications arrive between answers; match answers by `id`. If `RunCommand` only takes all input at once, check whether Grok answers when the three lines are written together; if not, extend the runner in one place.

Real answer to `_x.ai/billing` on 24 December 2026:

```json
{"config":{"creditUsagePercent":1.0,"currentPeriod":{"type":"USAGE_PERIOD_TYPE_WEEKLY","start":"2026-12-24T17:34:23.407+00:00","end":"2026-12-31T17:34:23.407+00:00"},"prepaidBalance":{"val":0},"isUnifiedBillingUser":true,"billingPeriodStart":"2026-12-24T17:34:23.407+00:00","billingPeriodEnd":"2026-12-31T17:34:23.407+00:00"},"subscription_tier":"SuperGrok"}
```

| Field | Reading |
| --- | --- |
| `creditUsagePercent` | `usedPercent`; `used` the same, `limit` 100, unit percent as other readers do; 100 or more is `exhausted` |
| `currentPeriod.type` weekly | `weekly`, 10080 minutes |
| Another period type | The length from `start` and `end`; `unknown` when either is missing |
| `currentPeriod.end` | `resetsAt` |
| `subscription_tier` | The plan name, shown as `SuperGrok`; source `grok-billing` |
| `creditUsagePercent` missing | A failed read, never 0% |

Bucket `grok`, `rawId` `grok-weekly`. Add the `buckets.json` row for `grok`, all models, weekly, with no suggested ping. A sign-in error is `auth-required`. An unknown method or another shape is a failed read with a short message, and earlier readings stay.

The prepaid balance is not shown: its unit is not known.

### 3. Where it shows

- `HARNESS_PRODUCT` gets `grok: 'Grok'`, so the ring reads `Usage: Grok weekly limit 1% used`.
- Confirm the xAI and Grok marks draw in the ring and sheet from the existing brand files.
- Confirm `eight76 usage check --harness grok --account grok --verbose` works and prints no token, email or name.
- Launch advice treats a spent weekly window as out until its reset.

### 4. Grok mistaken for Cursor

Grok's installer adds a binary named `agent`, which is also one of Cursor's names, so `eight76 setup` on powerhouse reports Cursor as installed at `/usr/local/bin/agent`. Find Cursor by `cursor-agent` first, and accept `agent` only when it does not resolve into another tool's directory such as `.grok`. Test both cases.

## Constraints

- Match each file's style. No new dependencies, version fields or compatibility paths. No visual design change.
- Never open `auth.json`. Never print a secret or a personal detail.
- Do not commit, push, stash, switch branches or start agents. Do not write to `/root/.876` or `/root/.grok`.

## Out of scope

- Reading limits out of Grok's error text when a run is cut off. No sample exists yet.

## Verification

- `vitest run --maxWorkers=4` on every test file you change and the existing tests of every file you change, in `cli`, `sdk` and the web app's `src/features/usage`. Run the packages at the same time.
- `tsc --noEmit` in `cli` and `sdk`, with `NODE_OPTIONS=--max-old-space-size=4096`.
- One live read on this machine with the built or source CLI, compared with the answer of `_x.ai/billing`. Report the percent and reset time only.

## Deliverables

The code, the tests and `plans/coding-tools-without-setup/reports/02-supergrok-usage-reader.md` with Summary, Changes, Changed files, Verification, Deviations and Known limitations.
