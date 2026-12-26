# Prices and one cost calculation

## Summary

One module, `delivery.usage-money.ts`, decides what a request is worth and what was paid for it. The usage summary, the AI reports, the statistics, the run timeline, the task roll-ups and `usage.summary` in MCP show its result. The API-price value, the cash and the subscription share are three separate amounts. None of the three is added to another.

## Changes

- **Prices.** A daily step reads LiteLLM's public price file and adds only what models.dev lacks: the rate of one-hour cache writes and of a web search. It never changes a models.dev rate. An Anthropic model without such a rate gets twice its input rate, and `derived_rates` says so.
- **Value.** Each request has the price of its own time, model and speed. The price for a long prompt applies only to one request above the limit. Missing rates and requests without a price are named, not counted as 0.
- **Account and payment.** Every stored record gets its account and its funding by the order in D06. A tool may claim only `credits` or `local`, and its bill counts only from output or telemetry.
- **Stored totals.** `ExecutionUsage` holds the value, the cash, its state, the cache savings and what each leaves out. Token totals are 64-bit.
- **Subscription share.** The execution endpoint returns it, and the summary of one Run does with `include=share`.
- **Access.** The owner of an account and organization administrators see payments and shares. A total that holds a hidden payment shows no payment at all.
- **Screens and MCP.** The label is "API-price value". What was paid has a line of its own when it is above 0.

## Changed files

- `apps/api/prisma/schema/{ai-catalog,delivery,runtime}.prisma`, migration `20261226090000_usage_prices_and_money`
- `apps/api/src/modules/ai-catalog/sources/{litellm,extra-rates}.ts` (new), `pricing.ts`, and the callers of the catalog sync
- `apps/api/src/modules/delivery/delivery.usage-{money,figures,funding,share,selection}.ts` (new), `delivery.usage.ts`, `delivery.usage-records.ts`, `delivery.fleet-access.ts`, `delivery.controller.ts`, `delivery.machine-service.ts`, `delivery.quality-source.ts`, `run-view.ts`
- `apps/api/src/modules/{reports,reviews,runtime,statistics,software}`, `apps/api/src/scripts/{recompute-usage,sync-ai-catalog}.ts`
- `sdk/src`: the usage contracts, report and metric definitions, `usage-math.ts`
- `cli/src/daemon/usage-capture.ts`, `mcp/src/usage-tools.ts`
- `src/features/usage/usage-amounts.ts` (new), `src/features/{delivery,reports,lists}`, the model page of the AI catalog
- `.changeset/usage-prices-and-money.md`

## Verification

| Command | Result |
| --- | --- |
| `vitest run src/modules/{reports,reviews,statistics,runtime,ai-catalog,delivery,software}` in `apps/api` | All passed after two tests of `runtime.rollup.service.test.ts` got a stub for the usage read; database suites skipped here |
| `vitest run -c vitest.delivery-db.config.ts` for usage, catalog integrity and reports, on a throwaway Postgres 16 | 55 passed |
| `vitest run` in `sdk` | 2,118 passed after `accounts.test.ts` got the new `total` |
| `vitest run` in `mcp` | 1,180 passed, 3 expected failures |
| `vitest run src/daemon/usage-` in `cli` | 167 passed, 1 skipped |
| `vitest run` for delivery, lists, reports, runs and usage in the web app | 345 passed |
| `tsc --noEmit` in `apps/api`, `sdk`, `cli`, `mcp` and the web app | No errors |
| ESLint on the changed files | No errors |
| `scripts/check-database-schema.mjs` | Passed |
| The migration on tables with old rows, in a schema that was rolled back | Token counts kept, amounts null, every request counted as unpriced |
| `git grep` for the old cost names | Only the test of an older migration and the plan |

The worked example gives 0.0167, and 0.0145 of cache savings. The recorded Claude session gives 2.7825046 for the main session, and each sub-agent file gives its value in `expected.json`. One database test reads the same execution through the summary, the report, the statistics and the execution endpoint.

Existing expectations that changed:

| Test | Change | Why |
| --- | --- | --- |
| `delivery.usage.test.ts` | Removed the sections on pricing, tiers and groups; the unpriced case now holds the priced part | The functions are gone. `delivery.usage-money.test.ts` and the database test cover the same rules |
| `reports-ai-repository.test.ts`, the SQL text of cost columns | Removed | It repeated the query. The database test reads the result |
| `report-executors.test.ts`, `reviews.quality.test.ts`, `ai-metric-runners.test.ts` | New field names | Contract change |
| `runtime.rollup.service.test.ts` | The cost of a task no longer comes from its model calls | Value comes from stored usage |
| `ai-catalog.integrity.integration.test.ts` | Counts are 64-bit; the old cost columns are gone | Schema change |
| `delivery.usage-records.integration.test.ts` | Converts 64-bit counts; the self-report field is `costEstimate` | Schema and contract change |
| `accounts.test.ts`, `ai-execution-runtime.test.ts` in the SDK | `total` added; `reportedCurrency` removed; a count has a maximum | Contract change |
| `usage-tools.test.ts` in MCP | The new line and description | Section 5 of the Brief |
| `ai-usage-summary`, `timeline-usage-card`, `agent-timeline`, `ai-delivery-data`, `ai-delivery-cost-data`, `ai-delivery-drilldown`, `dashboard-metrics` and the model page | New labels and amounts; removed the tests of the "Reported" and "Mixed" labels and of two removed formatters | The labels are gone |

Not run: a live read of the LiteLLM file, and screenshots, because the app cannot sign in here.

## Deviations

- The extra rates are a separate step after the models.dev step, so a failure of one does not stop the other, and they are not part of the comparison that closes a price row.
- The unchanged-file marker of LiteLLM is used only when every price row has been looked at. A new model would otherwise wait for LiteLLM's next change.
- Amounts are `Decimal(24, 12)`, so a sum of requests is exact and equals the total of its execution.
- The figures also have `cashCurrency` and `missingRates`, and a summary has `total`. A total over groups cannot be made on the client without adding a hidden or unknown amount.
- The share is in its own file. It counts only records that a subscription paid for, because dividing a plan's price by work that was billed otherwise makes no sense. It also returns the plan's name.
- A charge whose account is not known is shown only to administrators, because it has no owner.
- An execution that ran earlier in the same session keeps its own launch's account when a later one uploads its records.
- `usage:recompute` also fills the funding of records that were stored before this phase.
- The self-report field is `costEstimate`. An agent cannot know what was billed.
- Budgets measure the API-price value until Phase 8.
- The column of the run list keeps the key `cost`, because saved views store it. Its label changed.

## Known limitations

- An execution above 2,147,483,647 tokens made every upload for it fail, because the stored totals were 32-bit. They are 64-bit now. One request can still hold no more than that number, and the contract says so.
- OpenRouter prices are not in the catalog, because its sync never stores list prices (`openrouter.sync.ts`). Cash on that gateway is unknown unless the gateway's bill is in the usage.
- Amounts are unknown until `usage:recompute` has run. It is step 2 of the machine steps in the runbook.
- A share is too large when usage of the account was not captured. The answer says how many executions are incomplete.
