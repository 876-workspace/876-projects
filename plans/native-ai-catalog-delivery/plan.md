# Native AI catalog

Project: PROJ
Issue: PROJ-353
Goal: Native AI catalog

Owner, 2026-12-06: 876 Projects should know AI developers, model families, models, providers, harnesses and plans natively. Every execution and report is tied to a canonical model and an effort. Organizations see which models did their work and what it would have cost at API prices; the platform sees which models are used most. Search goes developer, then family, then model. Launch profiles go: a launch names a model and an effort, and unknown models never block work. Planned in full by one orchestrator; another orchestrator delegates and verifies it.

## Summary

The catalog tables exist (`apps/api/prisma/schema/ai-catalog.prisma`), and so do the resolver, attribution, observations, reconciliation, usage pricing and AI reports. What is missing, verified 2026-12-06 on `origin/main` `bd3dfa2ce`:

- **No upstream data.** Only hand-written seed files fill the catalog (`sdk/src/ai-catalog/seed/models/*.ts`), and `apps/api/src/scripts/sync-ai-catalog.ts` refuses every source except `seed`. The live catalog held 14 models. It did not have `claude-sonnet-5-5`, `gpt-6.2-sol` or `gemini-4-neon`, which the fleet runs daily.
- **Families are free text** (`AiModel.family`, copied to `Execution.modelFamily`), at mixed levels.
- **Antigravity model names carry the effort** (`gemini-4-neon-high`). They resolve to nothing, so those executions have no model and no effort.
- **Unknown models stay unknown** until someone runs `pnpm ai-catalog:reconcile`.
- **No prices.** `AiModelRoutePricing` is empty, so every cost is null.
- **Launch profiles** (`~/.876/profiles.json`, 31 entries) duplicate the install registry in `~/.876/accounts.json`, multiply with every model and effort, and refuse launches ("No launch profile named ...", `account-config-required`).
- **Plans are per organization** (`AiPlan.tenantId` required).
- **The catalog pages are thin** (`src/app/(app)/runs/ai-catalog/`). There is no picker and no hover card, and `sdk/src/delivery-catalog.ts` keeps a second, hard-coded catalog for the web app.

This plan makes models.dev the primary upstream (hourly server sync, our own Zod schema, a bundled snapshot for first start), with OpenRouter as a fast lane and Hugging Face for lookups. It turns families into a tree and splits efforts out of model names. Reconciliation runs after every sync. Launches move to account, model and effort, and profiles are deleted. List prices come in with history, labelled as API-equivalent cost. Shared plans arrive, and the catalog gets search, pages, a picker, brand icons, reports and administration.

Research: `research/ai-catalog-data-sources.md` and `research/ai-catalog-features.md` (Gemini Hydrogen, 2026-12-06), from `research/brief-features-and-sources.md`.

## Decisions

- D01 models.dev is the primary source for models, developers, providers and prices
- D02 Hourly server sync with a bundled first-start snapshot
- D03 Model keys are the upstream model ID without the developer prefix
- D04 Model families are records with parents
- D05 Models are filtered by capability, never split into chat and coding types
- D06 Source precedence for catalog fields
- D07 Unknown models never block work and are matched after every sync
- D08 Model names that carry an effort are split into model and effort
- D09 A launch names a model and effort; accounts replace launch profiles
- D10 The organization routing policy names models and harnesses, not profiles
- D11 List prices and API-equivalent cost labels
- D12 AI plans are shared reference data, with organization-private plans allowed
- D13 What this delivery builds, what waits, and what is not built
- D14 The platform AI view shows aggregates only
- D15 Catalog sync runs as an internal scheduled endpoint
- D16 Workers for this delivery
- D17 Requested and effective effort are both recorded
- D18 Each installation syncs directly from the upstream sources

## Phases

| Phase | Issue | Brief | Starts after |
| --- | --- | --- | --- |
| 1 Catalog schema for model families, harness options and price rules | PROJ-355 | 01 | none |
| 2 Hourly catalog sync from models.dev with a bundled snapshot | PROJ-356 | 02 | 1 |
| 3 Automatic observation matching, OpenRouter source and efforts inside model names | PROJ-357 | 03 | 2 |
| 4 Harness-only catalog seed and removal of the code catalog | PROJ-358 | 04 | 2 (parallel with 3 and 7) |
| 5 Launch targets resolved from accounts, model and effort | PROJ-359 | 05 | 3, 4 |
| 6 Launch profiles removed from the CLI, MCP and routing policy | PROJ-360 | 06 | 5 |
| 7 List prices from models.dev and API-equivalent cost | PROJ-361 | 07 | 2 |
| 8 Shared and organization-private AI plans | PROJ-368 | 08 | 1 (parallel with 2) |
| 9 Catalog search in the API, SDK, MCP and CLI | PROJ-362 | 09 | 3 |
| 10 Catalog pages, model picker and model hover card | PROJ-363 | 10 | 4, 7, 9, 11 |
| 11 Developer and provider brand icons from models.dev | PROJ-364 | 11 | 2 (any time after) |
| 12 AI reports by family tree, effort and API-equivalent cost | PROJ-365 | 12 | 7, 9 |
| 13 Catalog administration | PROJ-366 | 13 | 3, 9, 10 |
| 14 AI catalog documentation | PROJ-367 | 14 | all code phases |
| 15 Harness logos on live view cards | PROJ-373 | 15 | 14 (last, so it ships in the single deploy) |

Workers are in D16; the runbook holds current quota and the order to run them. At most two workers of this plan at once, on disjoint files. Phases 3, 4 and 7 each touch different modules and can pair. Phase 5 waits for 3 and 4, because it uses the `agy` effort-suffix data that Phase 4 seeds and Phase 3 resolves.

## Risks

- **Migrations run against shared databases.** Dev and prod share databases until launch (rule `.agents/rules/database-schema.md`). Workers write migration SQL offline. Only the orchestrator applies it with `pnpm --filter @876/projects-api db:deploy`, after review, at merge time. Phases 1, 6 and 8 add migrations, and their timestamps must sort after `20261204010000`.
- **Upstream schema drift.** models.dev may rename or add fields. The Zod schema is lenient: unknown keys pass and per-entity failures are counted. A failed run never deletes data (D02, D07).
- **Profile removal breaks running orchestrators** that call `--profile`. Phase 6 lands last among the CLI phases, and the runbook announces it to the other orchestrators (`ListAgents`, `SendMessage`) before merge. The installed eight76 build (`/root/wt/agent-tools-main`) is rebuilt after merge.
- **Overlap with other branches.** `cli/src/daemon/*`, `sdk/src/agent-configuration.ts` and `mcp/src/delegation-tools.ts` are often changed by fleet work. Before Phases 5 and 6, rebase the branch on `origin/main` and check open PRs touching those files (`gh pr list --search "profiles"`).
- **Quota.** On 2026-12-06 agy2 and agy3 were out until 2026-12-09/10, and Codex had 10% left in its 5-hour window. Fallbacks are in D16.
- **Prices are list prices, not invoices.** Every label says "API-equivalent" (D11), and the docs say so.

## Verification

Each phase runs its scoped Vitest files by path with `--maxWorkers=1`, plus the typecheck of every package it touches, through `eight76 heavy --class check`:

- `pnpm --filter @876/projects typecheck`
- `pnpm --filter @876/projects-api typecheck`
- `pnpm --dir cli typecheck`
- `pnpm --dir mcp typecheck`
- web: `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`

The orchestrator reviews every diff in full.

Before merge:

1. `pnpm typecheck:all` and `pnpm check:database`.
2. API tests for `ai-catalog`, `delivery` and `reports`, and the CLI tests for `daemon`.
3. Apply the migrations with `db:deploy`, then run `pnpm --filter @876/projects-api ai-catalog:sync --source=all --apply` once against the shared database. Confirm that `claude-sonnet-5-5`, `gpt-6.2-sol` and `gemini-4-neon` exist with prices and families.
4. Launch one real worker with `eight76 delegate --brief <id> --model gemini-4-neon --effort high --account agy3` (or any account with quota). Confirm the execution shows model `gemini-4-neon`, effort `high`, family `gemini` and an API-equivalent cost.
5. Take phone-width screenshots of the models list, a model page, the picker and the AI delivery report.