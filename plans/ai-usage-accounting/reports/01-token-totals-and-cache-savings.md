# Token totals and cache savings

## Summary

Every screen now takes token totals and token parts from one place, `sdk/src/usage-math.ts`. Input already holds the cache and output already holds reasoning, so a total is input plus output. Cache savings subtract what the cache writes cost above plain input, and a loss is shown as a cost.

## Changes

- `totalTokens` and `tokenParts` are exported from the SDK root and from `@876/projects/contracts`. The parts always add up to the total: cache writes are cut before cache reads when both exceed the input, and reasoning is cut to the output.
- The usage summary, the AI delivery table, the AI cost dashboard and the usage card use these functions. The local sums are gone.
- The usage card shows visible output and reasoning as separate parts. The headline for Output stays the full output.
- `observationCacheSavings` returns the read discount less the write premium and can be negative. The usage card, the AI delivery headline and the model page say cost instead of savings for a negative amount. `formatUsd` puts the minus sign before the currency.
- Both Claude taps report `tokensIn` with cache reads and writes included.

Other places that added these fields, found with the search in the Brief:

| Place | Before | Now |
| --- | --- | --- |
| `apps/api/src/modules/delivery/delivery.usage.ts`, `usageByRun` | Input + cached + writes + output + reasoning | Shared total. This is the run list; see Deviations |
| `timeline-model.ts`, `buildUsageBreakdown` | Uncached + cached + output for the live figures | Input + output |
| `timeline-model.ts`, `summarizeUsageTotals` | Input + output (correct) | Shared total |
| `timeline-usage-card.tsx`, "By model" rows | Input + output (correct) | Shared total |

Readers of `tokensIn` that were checked: `runtime.rollup.service.ts` adds `tokensIn` and `tokensOut` separately and never touches the cache count; `agent-session.mapper.ts` and `agent-session.tree-repository.ts` return the three counts side by side; `timeline-model.ts` was the only one that combined them.

## Changed files

- `sdk/src/usage-math.ts`, `sdk/src/usage-math.test.ts`, `sdk/src/index.ts`, `sdk/src/contracts.ts`
- `apps/api/src/modules/delivery/delivery.usage.ts` and its test
- `cli/src/daemon/taps/claude-usage.ts`, `claude-stream.ts`, `claude-transcript.ts` and their tests
- `src/features/delivery/components/ai-usage-summary.tsx`
- `src/features/delivery/components/timeline/timeline-model.ts`, `timeline-usage-card.tsx` and their tests
- `src/features/reports/ai-delivery-drilldown.ts`, `components/ai-delivery-data.tsx`, `components/ai-delivery-cost-data.tsx` and their tests
- `src/app/(app)/runs/ai-catalog/models/[key]/model-detail-page.tsx`
- `.changeset/token-totals-and-cache-savings.md`

## Verification

| Command | Result |
| --- | --- |
| `pnpm --filter @876/projects exec vitest run src/usage-math.test.ts` | 4 passed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.usage.test.ts` | 53 passed |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/taps` | 65 passed |
| `pnpm exec vitest run src/features/reports src/features/delivery/components/timeline src/features/delivery/components/ai-usage-summary.test.tsx "src/app/(app)/runs/ai-catalog"` | 105 passed |
| `tsc --noEmit` in `sdk`, `cli`, `apps/api` and the web app | No errors |
| ESLint on the changed files | No errors |

Existing expectations that changed:

| Test | Change | Why |
| --- | --- | --- |
| `claude-stream.test.ts`, first `model.completed` | `tokensIn` 120 is now 520 | The line has 100 cached and 300 written tokens |
| `claude-transcript.test.ts`, first `model.completed` | `tokensIn` 150 is now 450 | The line has 100 cached and 200 written tokens |
| `ai-delivery-cost-data.test.tsx`, headline tokens | `3K` is now `13.6K` | The day in the fixture now holds the worked example |
| `ai-delivery-drilldown.test.ts` | The expectation of `totalRowTokens`, 125,000, is removed | The function is gone; it added reasoning twice |
| `agent-timeline.test.tsx` | `plainInputTokens` 1,400 is now `inputTokens` 2,400 | The field is gone; the card works out the parts |

Not run: screenshots. The app needs Core, Billing and a signed-in organization, which this environment does not have.

## Deviations

- `runs-grid-model.ts` and `buildRunUsageByRunId` no longer exist. The run list gets its totals from `usageByRun` in the API, which had the same double count. The correction and the test are there.
- `plainInputTokens` is removed from `UsageBreakdown`, because `tokenParts` gives the same figure.
- The AI delivery headline and the model page also showed cache savings. They now show a cost for a negative amount too.

## Known limitations

- Live events that were stored before this change hold `tokensIn` without the cache for Claude. The live view of such an execution shows a smaller input than the usage records do.
- The live view of OpenCode still shows input without the cache. It is display only and is not stored as usage.
