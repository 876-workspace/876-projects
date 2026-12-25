# Connect an account, and missing plans

## Objective

A person connects a subscription with one command, and the catalog knows the plans that the ring shows.

## Scope

- `cli/src/daemon/accounts-command.ts`, `accounts.ts`, and a new `cli/src/daemon/accounts-connect.ts`
- `cli/src/daemon/ai-readers/registry.ts`, from the plan "One usage report format"
- `sdk/src/ai-catalog/seed/plans.ts`, `organizations.ts`, `providers.ts`; `delivery.account-plan.ts` (`PLAN_KEY_BY_PROVIDER_LABEL`)
- `src/features/fleet/` and `src/features/usage/`: only the empty state and one help text

Read every decision and the research file first. Check that `sdk/src/ai-report/contract.ts` and `cli/src/daemon/ai-readers/registry.ts` exist. Without them, this plan cannot start.

## Requirements

### 1. Command

```text
eight76 accounts connect                     list what can be connected, and what already is
eight76 accounts connect <provider> [--name <name>] [--region <region>] [--key-stdin]
eight76 accounts disconnect <name>
```

`accounts connect opencode-go`:

1. Says which key is needed, with the address where the person makes it.
2. Asks for the key without showing it. With `--key-stdin` it reads one line from standard input. A key as an argument is refused, because it would stay in the shell history.
3. Writes `~/.876/secrets/<account>.env` with mode 0600 in a folder with mode 0700: write a new file, set its mode, then rename it. Refuse a folder that other people can write to.
4. Runs the reader once and shows the limits. When the key is refused, it deletes the file and says why. When the provider is down, it keeps the key and says so.
5. Adds the account and its install through the existing functions (`upsertLocalAccount`, `mapLocalInstance`) and syncs them.

- Connecting the same account again replaces the key. The account's reference comes from the provider's own account id where the answer has one, and otherwise from a random link id that is kept locally. It is never made from the key.
- `connect vercel` replaces the present steps with `accounts map --usage-source --env-file`. Accounts that were mapped by hand keep working.
- `disconnect` stops the reader, deletes the key file, and asks whether to remove the account's history. Without a terminal, the history stays.
- An account can have no tool: `tool` is null in the report. Check that the fleet pages and launch advice accept it.

### 2. Registry

Each reader that needs a key declares `connect`: name, key page, key variable, regions, and whether it is `official`. The command, its list and the app's help text read this, so that a new reader adds no code there.

### 3. Plans

Add these to the catalog, each with price, limits, `sourceUrl` and `checkedAt`, in the form of `opencode-go`:

| Provider | Plans | Limits |
| --- | --- | --- |
| `vercel` | Token Pass, Token Pass Plus | Pass: `five_hour` money at 20% of the month, `monthly` money. Plus: `monthly` only |
| `xai` | The SuperGrok plans on the provider's own page | `weekly` percentage |
| `zai` | GLM Coding Plan Lite, Pro, Max | `five_hour` and `weekly` credits, with the amounts in the research file |
| `moonshot` | Kimi memberships that include Kimi Code | `five_hour`, `monthly` percentage |
| `minimax` | M Plan Go, Explore, Build, Scale | `five_hour` and `weekly` percentage; Scale only `weekly` |

- Take prices and names from the provider's page on the day you write them, and put the address in the entry. When a page cannot be read, leave the price list empty and say so in the report. Do not fill it from memory.
- Check the limits of the existing ChatGPT, Claude, Google and Copilot plans against their pages, because the ring now explains missing limits from them. Correct what is wrong. A plan without a five-hour limit has no such entry.
- Extend `PLAN_KEY_BY_PROVIDER_LABEL` for the new plans.

### 4. Plans that end or change

Many subscriptions last weeks: a trial, a promotion, a plan that was cancelled.

- `accounts connect` and `accounts add` take `--ends <date>`. It is stored as the end of the plan (`renewsAt` with `renew` off today; check both fields and use what exists).
- Three days before the end, the owner gets one notice. After it, the plan is shown as "ended, checking" until the provider reports a plan. Nothing is assumed from the date alone.
- When the provider reports another plan, the account follows it, and the end date is removed. The rules are in Phase 2 of `plans/leaner-agent-calls`; use them if they are merged, and do not write them twice.
- An account that has been signed out or without a plan for 30 days is offered for removal in Fleet usage, and by `eight76 accounts connect` in its list. Its history stays. Nothing is removed by itself.

### 5. In the app

The usage sheet and Fleet usage, when a person has no account: "Connect an AI subscription to see what is left of it", with the command to copy. There is no form for keys in the browser.

## Constraints

- No key in a log, an error, a process argument, an environment that a worker inherits, or the server.
- `checkSecretLookingEnv` and the checks in `validateAccountsConfigNoSecrets` stay.

## Out of scope

The readers for the new providers.

## Verification

- Tests with a temporary home folder and a false provider: connect, wrong key, provider down, connect again, disconnect; file modes; a key in an argument is refused; the key is in no output.
- Catalog seed tests. Typecheck of `sdk`, `cli` and the API.

## Deliverables

The code, the tests, a changeset, and `plans/more-usage-ring-subscriptions/reports/01-connect-an-account-and-missing-plans.md`, with a table of each plan, its page and the date you read it.
