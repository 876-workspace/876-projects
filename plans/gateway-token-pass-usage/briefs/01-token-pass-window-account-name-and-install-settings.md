# Token Pass window, account name and install settings

## Objective

Token Pass usage is read, named and kept correctly from the machine's settings to the usage ring.

## Scope

- `cli/src/daemon/accounts-command.ts` (`accounts map`) and its tests in `cli/src/daemon/new-install-setup.test.ts` or the existing accounts command test file
- `cli/src/daemon/usage-readers.ts`, `cli/src/daemon/usage-readers.test.ts`
- `sdk/src/usage-summary.ts`, `sdk/src/shared/ai-branding/identity.ts`, and the summary tests beside them
- `src/features/usage/usage-fixtures.ts` and its tests, only as far as the new names require

## Working setup

- Work only in `/root/wt/gateway-token-pass-usage`, branch `fix/gateway-token-pass-usage`. Dependencies are installed.
- `export PATH=$PATH:/root/.local/share/fnm/node-versions/v22.23.2/installation/bin` gives node and pnpm.
- Start a child 876 session with `projects_session`, parent `agex_01a2a8f57b0f71b6b934757a2667f16a`, and end it when done. If 876 refuses, carry on and say so in the report.

## Requirements

### 1. `accounts map` keeps settings

Today `instanceEntry` is built from flags alone and `mapLocalInstance` replaces the saved entry.

| Case | Result |
| --- | --- |
| Same instance id, same harness, same account key | Start from the saved entry; a flag that was passed replaces its field; every other field stays, including `envFile`, `usageSource`, `apiKeyEnv`, `configDir`, `env`, `t3InstanceId`, `access` and `args` |
| Harness or account key differs, or the install is new | Built from flags alone, so one account's key never follows to another |
| `--env KEY=VALUE` passed | Merged over the saved `env` |
| `--no-root-sandbox` | `rootSandbox` is absent, even when the saved entry has it |

`confidence` is worked out as today, using the resulting `configDir`. Where the code reads `configDir` or `apiKeyEnv` later in the command (account metadata, kind, MCP setup), use the resulting value.

Add two flags, in the usage text as well:

- `--usage-source <vercel-ai-gateway>`: any other value prints the allowed values and returns 2.
- `--env-file <path>`: stored as `envFile`; run `assertNoSecretText` on it as `importProfiles` does. Never read or print the file.

### 2. Idle Token Pass window

`vercelGatewayWindow` in `usage-readers.ts`:

| `started_at` | `resets_at` | Result |
| --- | --- | --- |
| null or absent | null or absent | `five_hour`, 300 |
| Both, reset after start | | From the span, as today |
| Only one, unparseable, or reset not after start | | `unknown`, null, as today |

A non-empty string that does not parse is not absent. Update the function's comment and cite https://vercel.com/docs/ai-gateway/token-pass. Add a test with this live response from 2026-12-24: `{"balance":"0","token_pass":{"granted":"5","remaining":"4.5605278544","resets_at":"2027-01-19T08:00:00.000Z","window":{"limit":"1","resets_at":null,"started_at":null,"used":"0"}},"total_used":"0.4394721456"}`. Expect window `five_hour`, 0 of 1, 0%, no reset, `available`; pass used 0.4394721456 of 5. Keep the existing cases that must stay `unknown`.

### 3. Account name and mark

In `summarizeAccount` (`usage-summary.ts`), an account with a gateway card gets `productName: 'Vercel AI Gateway'`, `providerKey: 'vercel'` and `harnessKey: null`. Other accounts do not change. Add `{ key: 'vercel', name: 'Vercel AI Gateway', iconKey: 'providers/vercel' }` to `AI_PROVIDERS`; the icon already exists in the brand manifest. Do not change the account's stored provider or its reference.

`freshLimits` and the ring keep counting the window and monthly rows. Balance and total rows have no percentage and stay out of the ring. Test: a summary with only the gateway account gives a ring of 9% with provider `vercel` and a label that names Vercel AI Gateway and the monthly limit; beside a Codex account the two have different product names.

Make the gateway entry in `usage-fixtures.ts` match what the summary now returns.

## Constraints

- Match the style of each file. No new dependencies, no version fields, no compatibility paths.
- No visual design change.
- Never print, read or store a key. Do not touch `/root/.876` or `/root/.config`.
- Do not commit, push, stash, switch branches or start other agents.

## Out of scope

- Deploying, and the machines' settings.
- Showing whether the pass is Token Pass or Token Pass Plus: the response does not say.

## Verification

- `vitest run` on the test files changed, plus `sdk/src/gateway-usage.test.ts`, `sdk/src/usage-summary.test.ts` (or the file that holds those tests), `cli/src/daemon/usage-collector.test.ts`, `cli/src/daemon/accounts.test.ts` and `src/features/usage`.
- `tsc --noEmit` in `sdk` and `cli`. Build `sdk` first if the others read its build output. The orchestrator runs the root typecheck on another machine; list it as not run.

Run the `sdk`, `cli` and web test runs at the same time, with at most 2 vitest workers each, and the two typechecks at the same time. This machine has 7.6 GB of memory shared with other sessions.

## Deliverables

The code, the tests, and `plans/gateway-token-pass-usage/reports/01-token-pass-window-account-name-and-install-settings.md` with Summary, Changes, Changed files, Verification, Deviations and Known limitations.

Reply with the files changed, each check as command and observed result, and anything left or deviating.
