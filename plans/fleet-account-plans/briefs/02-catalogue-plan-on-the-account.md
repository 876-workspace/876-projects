# Link each fleet account to its catalogue plan

Issue: PROJ-699 · Plan: Fleet account plans, machines and installed tools, Phase 2 · Worker: Gemini Neon high

## Objective

The API resolves an account's `planLabel` to a shared catalogue `AiPlan` and returns plan name, prices and buckets with the account.

Where you work: main checkout `/root/projects/876-projects`, branch `fix/ai-catalogue-current-data`. The tree is shared with other workers: never run `git checkout/switch/stash/reset/clean/commit`, and change only the files this Brief names (plus their tests). Read `plans/fleet-account-plans/plan.md` and its decisions first.

## Current code

- `Account.planId`, `planLabel` (`apps/api/prisma/schema/delivery.prisma:889`); `AiPlan` (line 952), `AiPlanAlias` (999).
- `apps/api/src/modules/delivery/delivery.accounts-service.ts` and `delivery.accounts-repository.ts` upsert accounts; `delivery.quota-windows.ts` builds fleet accounts (`planLabel` passed through).
- Seeded plan keys (`sdk/src/ai-catalog/seed/plans.ts`): anthropic `claude-pro`, `claude-max`, `claude-ultra`, `claude-team-standard`; openai `chatgpt-go`, `chatgpt-plus`, `chatgpt-pro-100`, `chatgpt-pro-200`, `chatgpt-pro-500`; google `google-ai-pro`, `google-ai-ultra`.

## Target

- `resolveAccountPlan({ providerKey, planLabel })` in a new `delivery.account-plan.ts`: maps (provider, label) to a plan key with this table, then loads the shared `AiPlan` (`tenantId: null`) by `(providerKey, key)`, falling back to an `AiPlanAlias` match on the label.

| provider | label | plan key |
| --- | --- | --- |
| anthropic | pro / max / ultra / team | claude-pro / claude-max / claude-ultra / claude-team-standard |
| openai | go / plus / pro-100 / pro-200 / pro-500 / pro | chatgpt-go / chatgpt-plus / chatgpt-pro-100 / chatgpt-pro-200 / chatgpt-pro-500 / chatgpt-pro-200 |
| google | pro / ultra | google-ai-pro / google-ai-ultra |
| google | free | none (planId null, label kept) |

- On every account upsert with a `planLabel`, set `planId` from the resolver unless the owner set `planId` by hand (add `planSource: 'detected' | 'owner'`? No schema change: treat an explicit `planId` in the input as owner-set and skip resolution).
- Fleet account output (`delivery.quota-windows.ts` account shape, SDK `sdk/src/accounts.ts` / `machines.ts` types) gains `plan: { id, key, name, prices: [{amount, currency, period}], buckets: [{key, windowMinutes, notes}] } | null`.
- CLI `eight76 fleet status` account line shows the plan name, e.g. `Claude (claude) · Claude Pro` (find the formatter in `cli/src` by grepping `under 10%`).

## Tests

Resolver unit tests for each table row and an unknown label; accounts-service test that an upsert with `planLabel: 'pro'` for anthropic sets `planId` to the seeded Claude Pro plan; CLI formatter test.

## Done when

`pnpm vitest run apps/api/src/modules/delivery` and `cd cli && pnpm vitest run` for the touched tests pass.
