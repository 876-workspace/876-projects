# Plans and models from the account

## Objective

876 knows the plan and the models of every account from what the account reports, notices a change within one reading, and warns before a launch with a model that the account does not have.

## Scope

- `cli/src/daemon/usage-readers.ts`: `readAgyTier` (line 477), `readAgyUsage` (line 510)
- `cli/src/daemon/usage-collector.ts`: the branch for `agy` (line 524), and those for `codex`, `claude` and `grok`
- `cli/src/daemon/accounts.ts`: `detectAccountPlanLabel` (line 1760), `syncAccountsToApi` (line 1793); `account-state.ts`, `plan-label.ts`
- `cli/src/fleet-context.ts`, `sdk/src/fleet-digest.ts` (`accountEntries`), `sdk/src/machines.ts`
- `apps/api/prisma/schema/delivery.prisma` (`Account`), the accounts service, `delivery.account-plan.ts`
- `sdk/src/ai-catalog/seed/plans.ts`
- The launch check: `cli/src/daemon/launch-target.js` and what `eight76 delegate` uses to choose a model; search for `UNKNOWN_MODEL` and `availableModels`

Read `../decisions/D06-what-an-account-reports-beats-what-was-entered.md` first.

## What goes wrong today

- `readAgyTier` looks for a field such as `tier` or `plan`. The answer of `agy -p /usage --output-format json` has only `description` and `groups`, so no plan is ever detected.
- The label then comes from `accounts.json`, where someone saved it once.
- The answer names the models, and the reader ignores them. Checked on 2026-12-25 for four accounts:

```json
{ "command": { "data": { "groups": [ {
  "name": "Gemini Models",
  "description": "Models within this group: Gemini Helium, Gemini Hydrogen",
  "buckets": [ { "window": "weekly", "remaining_fraction": 0.98 } ]
} ] } } }
```

- `agy models` lists the same as ids. Neither call uses tokens. Its output for a free account, one line per model, with a tab between the id and the name:

```text
gemini-helium-high	Gemini Helium (High)
gemini-helium-low	Gemini Helium (Low)
gemini-4-hydrogen-high	Gemini Hydrogen (High)
gemini-4-hydrogen-low	Gemini Hydrogen (Low)
```

The real output also has `xhigh` and `medium` for both. Use these lines as the test's answer.

## Requirements

### 1. Observed facts

```ts
export type AccountObservation = {
  /** Model ids or names as the tool gives them, or null when it does not say. */
  models: string[] | null
  /** Catalog families of these models, such as "gemini-hydrogen". */
  families: string[] | null
  plan: { label: string; from: 'reported' | 'limits' } | null
  observedAt: number
}
```

| Tool | Models | Plan |
| --- | --- | --- |
| `agy` | `agy models`, first column before the tab. When that fails, the names in `Models within this group:`, split at commas | By the table below |
| `codex` | The model list of the app server, if the client that reads the limits offers one (`model/list`). Otherwise null | `plan_type`, as today |
| `claude` | null | As today |
| `grok` | `grok models`, if the installed version has it. Otherwise null | `subscription_tier`, as today |
| Others | null | null |

- Look at each tool's help before you use a command, and do not use one that costs a model request.
- Read the models after a sign-in change, when the plan or the kinds of windows change, and otherwise once an hour. Limits keep their interval.
- Match a model to a catalog family with the existing model lookup. Keep an unknown one by its name.

### 2. Plan of an Antigravity account

| Report | Plan |
| --- | --- |
| A plan field exists | That |
| Some group has a five-hour window (`"window": "5h"`) that is not disabled, or a group lists Neon, Carbon or a Claude model | Paid: keep the entered or earlier paid label, and use `pro` when there is none |
| Every group has only a weekly window, and no group lists such a model | `free` |
| A five-hour window is `disabled` | It exists: paid. The tool marks it so while the weekly limit is spent |
| No groups, or an answer that is not understood | Unknown; the last observed plan stays with its time |

Pro and Ultra cannot be told apart from this answer. Do not guess between them: an entered `ultra` stays while the report says paid.

One report is enough to change to a paid plan. A change to `free` needs two reports in a row, at least one interval apart, so that one odd answer does not change it. The models change with the first report.

### 3. Which label wins

`detectAccountPlanLabel` returns the first of: reported plan, plan from limits, entered label. Today an entered label is used whenever nothing is detected; this stays only when the tool can never report a plan.

- When an observation contradicts the entered label, `accounts.json` is not changed. The server stores both, and `planSource` says `reported`, `limits` or `entered`.
- An account has an optional `planEndsAt`, which `accounts add --renew` sets today as `renew` and `renewsAt`. After that time an entered plan is shown as "ended, checking", until a report confirms a plan.
- A free Codex account can have a monthly window. `windowKindFromMinutes` returns `43200m` for 30 days; return `monthly` for 28 to 31 days.

### 4. Server

- `Account` gets `observedModels Json?`, `observedFamilies String[]`, `observedAt BigInt?` and `planSource String?`. The account route takes them from the daemon only.
- When the plan or the families change, write an event for the account's owner: "agy2 is now on the free plan. It has Helium and Hydrogen. Neon is no longer available." Use the notice service (`delivery.notice-service.ts`), once per change.
- Add the catalog plans that are missing: Antigravity free (weekly limit, families Helium and Hydrogen) and ChatGPT free (monthly limit). Take their facts from the providers' pages, and name the page. In `PLAN_KEY_BY_PROVIDER_LABEL`, `free` points to them.

### 5. Launch check

When an account has observed models that are not older than two hours, and the model asked for is not among them:

- `eight76 delegate`, `run --brief` and `delegate.start` answer before anything starts: `agy2 does not have gemini-neon. It has: Gemini Helium, Gemini Hydrogen. Accounts with gemini-neon now: none.`
- The code is `MODEL_NOT_ON_ACCOUNT`. It is a wrong model name for that account, like an unknown model today, and not a limit of use. `--force-model` starts it anyway.
- With an older or missing list, the launch goes on with a warning.
- Aliases such as `agyN-neon` follow the same check.

## Cases

| Account | Result |
| --- | --- |
| Entered `pro`, report weekly only with Helium and Hydrogen, twice | `free`, source `limits`, one notice |
| The same, once | Models changed, plan still `pro` |
| Entered `free`, report with a five-hour window | `pro` at once |
| Entered `ultra`, report with a five-hour window | `ultra` |
| Paid, weekly limit spent, five-hour window `disabled` | Stays paid |
| Signed out | Unknown; last plan and models with their time |
| New account without a label | From the report |
| Trial with an end date that has passed, no report | "ended, checking" |

## Constraints

- Change only what this Brief names. Do not reformat or move other code.
- Do not commit, push, stash, switch branches or start other agents. The orchestrator commits after a review.
- No compatibility paths and no version fields.
- Follow `.agents/rules/testing.md`. Never weaken a test to make it pass. If an old test expects the old answer, change it and name it in the report.
- If a line named here has moved, search for the function name. If the function is gone, stop and write that in the report.
- No token or e-mail address in a stored observation or a log.
- Limits of use never refuse a launch.

## Out of scope

The look of the ring, and new providers. The plan "One usage report format" moves these facts into its report later; keep the names of the fields.

## Verification

- Each row of the cases. Use `cli/src/daemon/__fixtures__/usage/agy.json` for a paid account, and add the answer above as `agy-free.json`.
- The launch check: fresh list, old list, no list, `--force-model`.
- One notice for a change, and none for the same report again.
- Database test for the new columns. Typecheck of `sdk`, `cli`, the API and `mcp`.

## Deliverables

The code, the migration, the tests, a changeset, and `plans/leaner-agent-calls/reports/02-plans-and-models-from-the-account.md`.
