# Prices and one cost calculation

## Objective

One function decides what a request is worth and what was paid. The summary, the reports, the statistics, the run timeline and MCP all show its result.

## Scope

Read D05, D06, D07 and D10 first.

- `apps/api/prisma/schema/ai-catalog.prisma`, `AiModelRoutePricing`; `delivery.prisma`, `ExecutionUsage`; one migration
- `apps/api/src/modules/ai-catalog/sources/`: `pricing.ts` and a new `litellm.ts`
- A new file `apps/api/src/modules/delivery/delivery.usage-money.ts`; `delivery.usage.ts`
- `apps/api/src/modules/reports/reports.ai-repository.ts` and `executors/usage-rows.ts`
- `apps/api/src/modules/statistics/ai-metric-runners.ts` and `platform-statistics.repository.ts`
- `apps/api/src/modules/runtime/runtime.rollup.service.ts`
- `sdk/src/types.ts`, `sdk/src/delivery-provenance-types.ts`, `mcp/src/usage-tools.ts`, and the screens that read the changed fields

## Requirements

### 1. Prices

Add to `AiModelRoutePricing`: `cacheWrite1hPerMillion Decimal?`, `webSearchPerRequest Decimal?` and `derivedRates String[] @default([])`. A context tier in `pricingRules` gets an optional `cacheWrite1h`.

`litellm.ts` reads `https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json` with the same fetch, size limit, cache and failure rules as `models-dev.ts`.

| Rate | Key in the file, times 1,000,000 |
| --- | --- |
| One-hour write | `cache_creation_input_token_cost_above_1hr` |
| One-hour write above a tier | `cache_creation_input_token_cost_above_1hr_above_<n>k_tokens` |
| Web search per request | `search_context_cost_per_query.search_context_size_medium`, not multiplied |

- Match on provider and model id, only for models that the catalog already has. The file never creates a model and never changes another rate.
- If the input price in the file differs from the row's input price, do not use the file for that model. Log it once per refresh. The rates belong together.
- Anthropic without a rate: input × 2, with `cacheWrite1h` in `derivedRates`.
- `pricingRowMatches` compares the new rates, so a later change starts a new dated row. The first fill of a rate that was null updates every existing row of that model in place where its input price equals the current one. Earlier rows with another input price get the derived rate for Anthropic and stay null otherwise.
- The refresh continues when this file cannot be fetched.

Commit a small excerpt of the file as a test fixture, with a note of its source and licence.

### 2. One calculation

```ts
export type RequestRates = {
  input: Decimal; output: Decimal; cachedInput: Decimal
  cacheWrite5m: Decimal; cacheWrite1h: Decimal
  webSearch: Decimal | null; currency: string; pricingId: string
}

/** Rates at the request's time, tier and speed. Null when the model has no price. */
export function ratesFor(record: UsageRecordRow, prices: PriceBook): RequestRates | null

export function apiValueOf(record: UsageRecordRow, rates: RequestRates | null): Decimal | null

export type Cash =
  | { state: 'none' }                                            // 0 was paid
  | { state: 'billed' | 'estimated'; amount: Decimal; currency: string }
  | { state: 'unknown' }

export function cashOf(record: UsageRecordRow, apiValue: Decimal | null, currency: string | null): Cash
export function cacheSavingsOf(record: UsageRecordRow, rates: RequestRates): Decimal
```

- API-price value = uncached input × input + cached × cached rate + five-minute writes × their rate + one-hour writes × their rate + output × output rate, divided by one million, plus web searches × search price.
- The context tier is chosen from `inputTokens` and only when `grain` is `request`. A `turn` or `session-total` always uses the base price.
- `speed: 'fast'` on the record chooses the fast price; without a value, the execution's configuration decides, as today.
- A record without input or output has no value, and counts as unpriced.
- Web searches without a search price do not make the record unpriced. Add `web-search` to the group's `missingRates`.
- Reasoning has no price of its own. Do not use `reasoningPerMillion`: output already includes it.
- Keep `Prisma.Decimal` to the end. Round only for display.

The route rules of `pricingRowsFor` stay: a gateway route has only its own prices, everything else uses the developer's direct price. For a gateway route the API-price value uses the developer's direct price, and the gateway's price is used for estimated cash.

### 3. Account and funding

When a batch is stored, set `accountId` from `accountRef`, else from the execution's launch (`ExecutionLaunchProvenance.resolvedAccount`) or its account instance on that machine. Then set `funding` by the six steps in D06. A reading can only claim `credits` or `local`. `billedCost` is accepted only with `funding` `gateway`, `api` or `credits`, and only from `harness-output` or `telemetry`.

The readers and the capture send `accountRef` from the launch entry, as `usage-capture.ts` does today for limits.

### 4. Stored totals

`ExecutionUsage` loses `reportedCost`, `reportedCurrency`, `calculatedCost`, `calculatedCurrency`, `pricingId`, `cacheWrites` and `cacheReads`, keeps `cachedInputTokens`, and gets:

`cacheWrite5mTokens`, `cacheWrite1hTokens`, `webSearchRequests`, `apiValue Decimal?`, `apiValueCurrency`, `cash Decimal?`, `cashCurrency`, `cashState` (`none`, `billed`, `estimated`, `mixed`, `unknown`), `cacheSavings Decimal?` and `unpricedRequests Int`.

- `cash` is the sum of known cash. `cashState` is `unknown` only when no record has a known state; when some are unknown, `unknownFundingRequests Int` says how many.
- Amounts in more than one currency are not added: the amount is null and the state `mixed`.
- `apiValue` is the sum of the priced records. `unpricedRequests` says what is missing.
- `recomputeExecutionUsage` stays the only writer. `usage:recompute` keeps working and fills the new columns.
- The migration copies no old cost. The runbook runs the recompute after the release; until then the amounts are null and `completeness` keeps its value.

### 5. Every reader

| Place | Change |
| --- | --- |
| Usage summary | Returns `apiValue`, `cash`, `cashState`, `currency`, `unpricedRequests`, `unknownFundingRequests`, `cacheSavings` |
| `buildAiUsageQuery` and `usage-rows.ts` | Sum `u.api_value` and, separately, `u.cash`. Remove every `COALESCE(u.reported_cost, u.calculated_cost)` |
| `ai-metric-runners.ts`, `platform-statistics.repository.ts` | The same; `ai-api-equivalent-cost` sums `api_value` |
| `runtime.rollup.service.ts` | A model call without a cost no longer adds 0. The task roll-up returns tokens, and money only from `ExecutionUsage` when the task has whole executions; otherwise null |
| `timeline-model.ts`, `ai-usage-summary.tsx`, reports | Show API-price value. Remove `costBasisLabel` and `combineGroupCostBasis` |
| `usage.summary` in MCP | Text and fields below |

`git grep -nE 'reportedCost|calculatedCost|costBasis|reported_cost|calculated_cost'` finds nothing outside old migrations when you are done.

The label on screens is "API-price value", with the existing tooltip: "List price on the developer's API for these tokens. Not your subscription bill." Where cash is above 0, show it on its own line as "Paid", or "Paid (estimated)".

MCP line:

```text
- <key>: <input> in (<cached> cached) / <output> out tokens, API-price value 2.78 USD, paid 0.00 USD, partial: 1 of 4 sessions
```

Leave out "paid" when it is unknown or restricted, and "partial" when complete. The tool description says: "API-price value is what the tokens would cost at public API prices. Paid is money charged beyond a subscription. Neither is an invoice."

### 6. Subscription share

`subscriptionShareOf({ account, from, to, apiValue })` in `delivery.usage-money.ts` uses `Subscription` and `SubscriptionHistory` for the price that applied. Periods start on the day of `startedAt` and repeat by `period`; a month that is shorter uses its last day.

- Share = price × work value ÷ account value, per period, then added over periods.
- No subscription, no price, or an account value of 0: null.
- Currencies differ: return the share in the subscription's currency. Dividing the two values needs only that both are in the same currency.
- Return `{ amount, currency, accountApiValue, accountIncompleteExecutions }`.

Only `GET /delivery/executions/:executionId/usage` returns it, and the run filter of the summary when the caller asks with `include=share`.

### 7. Who sees money

Apply D10 in the service. Find how the API recognises an organization administrator today and use that; `canSee` alone treats organization accounts as visible to all, which is right for the name but not for cash. When a group holds records of accounts whose cash the viewer may not see, `cash` is null, `cashState` is `unknown` and `restricted` is true. Do not return a partial sum, because a difference would reveal the hidden part.

## Worked example

Prices per million: input 2, cached 0.10, five-minute write 2.50, one-hour write 4, output 10.

| Part | Tokens | Amount |
| --- | --- | --- |
| Uncached input | 100 | 0.000200 |
| Cached | 10,000 | 0.001000 |
| Five-minute write | 1,000 | 0.002500 |
| One-hour write | 2,000 | 0.008000 |
| Output, with 100 reasoning | 500 | 0.005000 |
| API-price value | | 0.016700 |

Savings: 10,000 × 1.90 − 1,000 × 0.50 − 2,000 × 2.00 = 14,500, so 0.0145.

| Funding | Cash |
| --- | --- |
| `subscription` | 0, state `none` |
| `api` without a bill | 0.0167, `estimated` |
| `gateway` with a bill of 0.0171 | 0.0171, `billed` |
| `unknown` | null, `unknown` |

For the main file of the `claude-subagents` fixture, with the prices in `expected.json`, the value is 2.7825046 USD. The sub-agent files have their own expected values there.

## Constraints

- Amounts are never added across the three kinds, in no sum, sort or chart.
- No compatibility fields. Replace the old ones everywhere.

## Out of scope

Budgets and daily totals (Phase 8), and new screens (Phases 10 and 11).

## Verification

- `delivery.usage-money.ts`: the worked examples; a tier at, below and above its limit for `request` and for `session-total`; fast speed; web searches; an unpriced record; a price change between two requests.
- The fixture values from `expected.json`.
- Prices: a file with another input price is ignored; the first fill; a second refresh changes nothing.
- One database test that stores one execution and reads it through the summary, the AI report, the statistics and the execution endpoint. All four show the same tokens and value.
- Share: two periods, a changed price, no subscription.
- Access: owner, administrator, another member, and a group with a hidden account.
- Typecheck of every package.

## Deliverables

The code, the migration, the tests, a changeset that explains why totals change, and `plans/ai-usage-accounting/reports/06-prices-and-one-cost-calculation.md`.
