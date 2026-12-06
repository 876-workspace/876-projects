# List prices and API-equivalent cost labels

## Context

The cost engine exists: `recomputeExecutionUsage` and `observationCost` in `apps/api/src/modules/delivery/delivery.usage.ts` price each `UsageObservation` with the `AiModelRoutePricing` row in force at `observedAt`, and report no total when any observation is unpriced. `AiModelRoutePricing` has no rows in practice, because nothing imports prices. models.dev provider offerings carry `cost` per million tokens (`input`, `output`, `cache_read`, `cache_write`, sometimes `reasoning`, `context_over_200k`, `tiers` with a context threshold) and, for some models, `experimental.modes.fast.cost`.

## Decision

- The models.dev sync writes `AiModelRoutePricing` rows for each provider offering whose `canonical_model_id` resolves: `modelKey`, `routeKey` = the provider's direct route (`direct:<providerKey>`, created on demand), `providerKey`, `serviceTier` null for standard and `fast` for the fast mode, rates as `Decimal(18,8)` per million, `currency: 'USD'`, `sourceKey: 'models-dev'`.
- Price history: when a rate differs from the open row, the open row gets `effectiveTo = now` and a new row starts at `effectiveFrom = now`. Unchanged rates write nothing. Rows are never edited in place.
- Context tiers and other upstream pricing detail are stored in a new `AiModelRoutePricing.pricingRules Json @default("[]")` column. Phase 7 applies context tiers; other rules are stored for later.
- **Which price prices a subscription execution:** the developer's own offering (`providerKey` = model's developer provider, for example `anthropic` for Claude, `openai` for GPT, `google` for Gemini). Gateway offerings are used only for executions whose route is that gateway.
- **Labels:** every cost a subscription execution shows is "API-equivalent". A cost reported by a metered API route (`UsageObservation.reportedCost`) is shown as "Reported". Missing tokens or prices show "Unknown", never `$0`.
- **Where cost appears:** execution detail, Run usage card, Issue and Goal AI usage (summed from their executions), the AI delivery report, and the model page.

- **Rollups include delegated work:** an Issue, Run or Goal total sums every execution under it, including child executions (`parentExecutionId`), so an orchestrator that delegated its work never looks cheap.
- **Partial pricing:** a total over several executions shows the priced sum with "excludes N unpriced executions" when some are unknown. A single execution with any unpriced observation shows "Unknown". Unresolved models are never priced from a family or a similar model.
- **Context tiers:** a tier with threshold `size` applies when the observation's input tokens (including cached input) are strictly greater than `size`, matching models.dev's `context_over_200k` meaning. The whole observation is priced at the tier rate.
- **Cache figures:** where usage records cached input, the Run usage card and execution detail show the cache hit rate (`cachedInputTokens / inputTokens`; `inputTokens` already includes cache reads and writes, see `observationCost` in `delivery.usage.ts`) and the saving at list price (`cachedInputTokens × (input rate − cache read rate)`).
- **Subscription offerings at zero:** models.dev v2 lists subscription offerings (`openai-codex`, `google-ai-plan`) at a price of 0. They are never used for API-equivalent cost; the stable `catalog.json` this delivery reads does not include them.

## Rationale

The engine and its rules already exist; the missing piece is data. Choosing the developer's price makes "what would this have cost on the API" one consistent number.

## Alternatives considered

- Average across providers: meaningless for budgeting.
- Allocating subscription fees to executions: needs subscription prices and an allocation policy; later, after plans (D12).

## Consequences

Phase 7. Batch, priority and flex multipliers wait for D13.
