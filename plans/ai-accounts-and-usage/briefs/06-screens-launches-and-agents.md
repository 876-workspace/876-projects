# Screens, launches and agents

## Objective

Every place that shows or uses limits reads the new contract through `accountState`. People see the same ring and pages as before, with clearer reasons.

## Scope

`git grep -lE 'windowKind|usedPercent|UsageLimitReading|rawId'` lists about 50 files. The main ones:

- SDK: `usage-ledger.ts`, `usage-summary.ts`, `gateway-usage.ts`, `fleet-readiness.ts`, `machines.ts`, `types.ts`
- API: `delivery.fleet-accounts.ts`, `delivery.fleet-repository.ts`, `delivery.quota-windows.ts`, `fleet-metric-runners.ts`
- Web: `src/features/usage/*`, `src/features/fleet/*`
- CLI and MCP: `fleet-context.ts`, `keepalive.ts`, `notices.ts`, `launch-recipe.ts`, `classify.ts`, `mcp/src/fleet.ts`, `mcp/src/usage-tools.ts`

## Requirements

### 1. Record first

Before you change anything, write a test that builds the usage summary (`usage-summary.ts`) and the fleet answer from the fixtures in `usage-fixtures.ts` and `fleet-fixtures.ts`, and saves percentage, tone, order, titles, headline and ring for each account. Keep it green through the phase. A difference is allowed only for the cases in the table below.

| Case | Before | After |
| --- | --- | --- |
| Failed read without an earlier reading | Nothing, or an old percentage | The reason and the next step from D12 |
| Limit in the plan and not in the answer | Nothing | "Not reported" |
| Balance and total of a gateway | Shown as limits in some places | The balance is a balance; the total is gone |

### 2. One view

- The API returns `AccountState` with each account, calculated at the time of the request, and the limits and balances of the contract. `UsageLimitReading`, `gatewayUsageCard`, `rawId` and the bridge from Phase 4 are removed.
- The gateway card and the account card take the same data. A money limit shows "$1.00 of $5.00 used" with the meter; a percentage shows "88% used"; a count shows "120 of 300 requests". A balance is its own line.
- Titles come from the key and `covers`: "5-hour limit", "Weekly limit", "Weekly limit, Opus", "Monthly allowance". An unknown key shows its period, such as "3-hour limit".
- An account that cannot work names the limit: "Weekly limit used up. Resets Saturday 16:58." With several, name the one that resets last.
- Reasons use fixed texts from one file. No text from a provider reaches a screen.
- Name, logo and group follow the provider (D13), so DeepSeek through Vercel stands under Vercel, with "used in Codex" as a detail.

### 3. Launch advice

Check these cases in the code that advises on launches, before and after:

| Account | Advice |
| --- | --- |
| Five-hour 0%, weekly used up | Out until the weekly reset |
| Weekly at 95% | Available, low |
| Reset passed, no new reading | Unknown, not free |
| Read failed, good reading 10 minutes ago | The good reading, with a note |
| Never read | Unknown |
| A model's own weekly limit used up, another model asked for | Available |
| Web search limit used up | Available |

| Two accounts of one provider, one used up, none named | The one with room |
| The provider answers that the balance is used up while the worker starts | The launch names that reason, and not the last line of the output |

Nothing here refuses a launch. The last two rows close PROJ-1747: `delegate` chose a used-up account, and the reason read `}`. The same rule closes PROJ-1518: a launch on an empty Token Pass ended with `exit status 1`, and should say "Token Pass is used up until <date>". An account whose usage was read without a problem after a refused sign-in is never called signed out, on any screen or in the fleet line that agents get (PROJ-1480).

### 4. Agents

`usage.summary`, `fleet` and the session start text name the state, the blocking limit and the reset. They are at most as long as today.

### 5. History and statistics

Charts of a limit over time and the fleet metrics continue across the migration without a gap. Check this with rows from before and after it.

## Constraints

- The ring, its size, colours and place do not change. The order of accounts does not change.
- No new request from the browser.

## Out of scope

Choosing which accounts count, and new cards.

## Verification

- The recorded comparison from section 1, the advice table, and `usage-model` tests for money, count, unlimited and unknown.
- Existing tests of `src/features/usage` and `src/features/fleet`.
- Screenshots of the ring, the sheet and Fleet usage at 390 and 1440 pixels, before and after, if you can run the app.
- `git grep` finds none of the removed names. Typecheck and lint of every package.

## Deliverables

The code, the tests, a changeset, and `plans/ai-accounts-and-usage/reports/06-screens-launches-and-agents.md`.
