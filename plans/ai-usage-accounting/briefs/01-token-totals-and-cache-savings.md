# Token totals and cache savings

## Objective

Every screen shows the same token total for the same work, and cache savings include what the cache writes cost.

## Scope

Read `../plan.md` and `../decisions/D01-meaning-of-token-counts.md` first.

| File | Today | Change |
| --- | --- | --- |
| `src/features/delivery/components/ai-usage-summary.tsx`, `groupTotalTokens` | input + output + reasoning | Shared total |
| `src/features/reports/ai-delivery-drilldown.ts`, `totalRowTokens` | input + output + reasoning | Shared total |
| `src/features/reports/components/ai-delivery-cost-data.tsx`, `groupTokens` and `summarizeGroups` | input + cached + writes + output + reasoning | Shared total; `input` is `inputTokens`; `output` is `outputTokens` |
| `src/features/delivery/components/runs-grid-model.ts`, `buildRunUsageByRunId` | input + cached + writes + output + reasoning | Shared total |
| `src/features/delivery/components/timeline/timeline-usage-card.tsx` | Bar has output and reasoning side by side | Output is split into visible output and reasoning |
| `apps/api/src/modules/delivery/delivery.usage.ts`, `observationCacheSavings` | Read discount only | Read discount minus write premium |
| `cli/src/daemon/taps/claude-stream.ts` and `claude-transcript.ts` | `tokensIn` is uncached input | `tokensIn` includes cache reads and writes, as in the Codex tap |

This phase has no migration and changes no API field.

## Requirements

### 1. One place for the arithmetic

Create `sdk/src/usage-math.ts` and export it from the package root in `sdk/src/index.ts`, and from `sdk/src/contracts.ts` if browser code imports from there.

```ts
export type TokenCounts = {
  inputTokens: number
  cachedInputTokens: number
  cacheWriteTokens: number
  outputTokens: number
  reasoningTokens: number
}

/** Input already holds the cache, and output already holds reasoning. */
export function totalTokens(c: Pick<TokenCounts, 'inputTokens' | 'outputTokens'>): number

/** Parts that add up to `totalTokens`. No part is negative. */
export function tokenParts(c: TokenCounts): {
  uncachedInput: number
  cachedInput: number
  cacheWrite: number
  visibleOutput: number
  reasoning: number
}
```

- `uncachedInput` is input − cached − writes, at least 0. `visibleOutput` is output − reasoning, at least 0.
- When reasoning is larger than output, `reasoning` is cut to output, so that the parts always add up.
- When cached plus writes are larger than input, cut writes first, then cached.

### 2. Screens

- Replace every local sum in the table above with these functions, and delete the local functions that become empty wrappers. Keep an exported name only when more than one file uses it.
- Search for any other place that adds these fields: `git grep -nE 'reasoningTokens|cachedInputTokens|cacheWriteTokens' -- src mcp cli sdk`. Correct each one, and list them in the report.
- In the usage card, the segments are Input (uncached), Cached, Cache write, Output (visible) and Reasoning. The labels and colours stay. The headline figure for Output stays the full output.
- The accessible table below the bar uses the same parts, so its shares add up to 100% apart from rounding.

### 3. Cache savings

`observationCacheSavings(row, price)` returns:

`cachedInput × (inputRate − cachedRate) − cacheWrite × (writeRate − inputRate)`, divided by one million.

The result can be negative. Its parameter type now needs `cacheWriteTokens`. `formatUsd` must show a negative amount with a minus sign. When savings are negative, the card says "Cache cost" with the positive amount instead of "Cache savings".

### 4. Live counts

In both Claude taps, `tokensIn` = `input_tokens` + `cache_read_input_tokens` + `cache_creation_input_tokens`. `tokensCached` stays the cache reads. If `input_tokens` is missing, leave `tokensIn` out. Check every reader of `tokensIn` that subtracts or adds `tokensCached`, among them `runtime.rollup.service.ts` and `timeline-model.ts`.

## Worked example

| Count | Value |
| --- | --- |
| Input | 13,100 (100 uncached, 10,000 cached, 3,000 written) |
| Output | 500, of which 100 reasoning |

- Total: 13,600. Today the usage summary shows 13,700 and the run list shows 26,700.
- Parts: 100, 10,000, 3,000, 400, 100.
- With prices per million of 2 for input, 0.10 for cache reads and 2.50 for writes: 10,000 × 1.90 − 3,000 × 0.50 = 17,500, so 0.0175. Today the figure is 0.0190.

## Constraints

- No version fields and no compatibility code.
- Keep the look of the screens.

## Out of scope

Separate rates for one-hour writes, the money fields and the database. They belong to Phases 2 and 6.

## Verification

- A table test of `tokenParts` with the worked example, reasoning larger than output, and cache larger than input.
- A test of `observationCacheSavings` with the worked example and with writes only, which gives a negative amount.
- One test per screen model is enough: `buildRunUsageByRunId` and `summarizeGroups` with the worked example. Correct existing expectations that held the double count, and name them in the report.
- Existing tests of every changed file. Typecheck of `sdk`, `cli`, the API and the web app.

## Deliverables

The code, the tests, a changeset, and `plans/ai-usage-accounting/reports/01-token-totals-and-cache-savings.md`.
