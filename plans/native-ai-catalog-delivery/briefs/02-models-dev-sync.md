# Build the hourly models.dev catalog sync with a bundled snapshot

Issue: PROJ-356 · Plan: Native AI catalog, Phase 2 · Worker: Codex `gpt-6.1-terra` high

## Objective

The API syncs developers, model families, canonical models, providers and provider offerings from `https://models.dev/catalog.json`. It runs hourly through an internal scheduled route, by hand through a script, and from a bundled snapshot when it has never synced and the network fails. Every run is recorded. Prices are Phase 7: this phase stores the raw offering cost in `AiProviderModel.metadata` so Phase 7 can read it without another download.

## Where you work

Only in `/root/wt/native-ai-catalog` (branch `feat/native-ai-catalog`, with Phase 1 committed). Read these decisions first: `D01`, `D02`, `D03`, `D04`, `D05`, `D06`, `D07` and `D15` in `plans/native-ai-catalog/decisions/`. Background on the upstream data: `research/ai-catalog-data-sources.md`, section "models.dev".

## Facts you need (verified 2026-12-06)

**Upstream: `https://models.dev/catalog.json`**

- It's about 7.3 MB and needs no key. It returns `ETag` with `cache-control: max-age=0, must-revalidate`, and a `304` when `If-None-Match` matches. There's no `Last-Modified`. By default it leaves out `type = "decision"` models, which is what we want.
- Shape: `{ providers: Record<providerId, Provider>, models: Record<"lab/model", CanonicalModel> }`. There are 327 providers, 684 canonical models, 91 labs and 288 families. No two canonical models share a bare name.
- `Provider` fields:
  - `id`, `name`, `env` (string[]) and `npm`;
  - `api` (optional) and `doc`;
  - `models`: a `Record<offeringId, Offering>`.
- `CanonicalModel` fields:
  - identity: `id` (`anthropic/claude-opus-5-5`), `name`, `description?` and `family?` (a slug such as `claude-opus`, `gpt-sol` or `gemini`; brand-level for Gemini);
  - capabilities: `attachment`, `reasoning`, `reasoning_options?` (`[{ type: 'effort', values: string[] } | { type: 'toggle' } | { type: 'budget_tokens', min?, max? }]`), `tool_call`, `structured_output?` and `temperature?`;
  - dates: `knowledge?` (`YYYY-MM`), `release_date` (`YYYY-MM-DD`) and `last_updated`;
  - `modalities: { input: string[], output: string[] }`, `open_weights` and `limit: { context, output, input? }`;
  - `status?`, which is `deprecated` or `beta` when set.
- `Offering`: the same fields as a canonical model, plus:
  - `cost?: { input, output, cache_read?, cache_write?, reasoning?, context_over_200k?: {...}, tiers?: [{ tier: { type: 'context', size }, input, output, ... }] }`, in USD per 1M tokens;
  - `experimental?.modes?.fast?.cost`;
  - `canonical_model_id?`, set when the offering points at a lab model (8,793 of 9,979 offerings in `api.json`).
- The first-party provider offering usually has no `canonical_model_id`. Its offering ID equals the bare model name, and its provider ID equals the lab, so `anthropic.models['claude-opus-5-5']` is the canonical `anthropic/claude-opus-5-5`.
- Lab display names aren't in the API. Use the provider with the same ID as the lab (`anthropic` → "Anthropic") when it exists, otherwise title case of the lab ID.
- Logos are `https://models.dev/logos/{provider}.svg` and `https://models.dev/logos/labs/{lab}.svg` (Phase 11; not used here).

**Existing code**

- `apps/api/src/modules/ai-catalog/ai-catalog.seed.ts` (`syncBootstrapAiCatalog`) is the pattern to copy:
  - It ensures the source rows and creates a run (`createSyncRun`, `generateId('aiCatalogSyncRun')`).
  - It merges each entity with `mergeCatalogEntity` (`ai-catalog.merge.ts`) against the existing row and the existing row's source priority.
  - It writes with the `upsert*ByKey` functions in `ai-catalog.repository.ts`, counts the results into a summary, and finishes the run (`finishSyncRun`).
  - It ends with `reconcileExactObservations` (`ai-catalog.reconciliation.ts`).
  - It wraps its writes in `withCatalogTransaction` (`ai-catalog.transaction-repository.ts`).
- `ai-catalog.merge.ts`: `CATALOG_SOURCE_PRIORITIES` is `{ manual 1000, 'provider-api' 900, harness 800, aggregator 700, seed 500, runtime 100 }`. `catalogSourcePriority(key)` maps unknown keys to aggregator.
- Repository writers that already exist:
  - `upsertOrganizationByKey`, `upsertProviderByKey` and `upsertModelByKey`;
  - `upsertProviderModelBinding` (line 341) and `upsertExternalRef` (776);
  - `upsertModelAliasRecord` (712) and `upsertModelOrganizationLink` (809);
  - `ensureCatalogSource` (849), `createSyncRun` (874) and `finishSyncRun` (884);
  - from Phase 1: `upsertModelFamilyByKey`.
- `AiProviderModel` is unique on `[providerKey, routeIdentity, rawModelIdentifier]`, with `optionDescriptors Json` and `metadata Json?`. `AiCatalogExternalRef` is unique on `[entityType, sourceKey, externalId]`.
- `apps/api/src/modules/ai-catalog/ai-catalog.discovery.ts` already downloads `https://models.dev/api.json` with an 8 s timeout, a 16 MB cap and no redirects. Reuse its fetch guard (extract it into a shared helper if needed). Don't keep two fetch implementations.
- `apps/api/src/scripts/sync-ai-catalog.ts` accepts only `--source=seed` ("Unknown catalogue source ... Only \"seed\" is implemented."). `apps/api/package.json` scripts: `ai-catalog:seed` runs it with `--source=seed --apply`. The root `package.json` proxies `ai-catalog:seed` and `ai-catalog:reconcile`.
- Scheduled-route pattern:
  - `apps/api/src/modules/work-structure/team-cycle-scheduler.internal-routes.ts` (`router.get('/cycles/schedule', requireInternalKeyOrCron, ...)`) is mounted under `router.use('/internal', ...)` in `apps/api/src/http/routes.ts` (around line 382).
  - The guard `requireInternalKeyOrCron` is in `apps/api/src/http/internal-auth.ts:240`.
  - Cron entries are in root `vercel.ts` under `crons` (for example `{ path: '/internal/cycles/schedule', schedule: '0 * * * *' }`).
- `db:seed:deployment` (root `package.json`) is `pnpm generate && pnpm ai-catalog:seed && pnpm guidance:seed`.

## Requirements

1. **Upstream schema and client.** Add `apps/api/src/modules/ai-catalog/sources/models-dev.ts`.
   - A lenient Zod schema for the fields above. Use `z.looseObject` so unknown keys pass, and keep every field we don't need out of the parsed type.
   - Parse each provider and each model separately with `safeParse`. A bad entity becomes a counted failure with its ID; it never fails the run.
   - `fetchModelsDevCatalog({ etag })` returns `{ status: 'not-modified' } | { status: 'ok', etag, contentHash, body }`, using the shared guarded fetch with a 30 s timeout and a 32 MB cap.
2. **Mapping**, as pure functions in `sources/models-dev.mapping.ts`, unit-tested with small fixtures in `sources/__fixtures__/`:
   - **Developer:** each lab becomes an `AiOrganization` (`key` = lab ID, `name` per the rule above, `type: 'company'`, `sourceKey: 'models-dev'`).
   - **Provider:** each provider becomes an `AiProvider`:
     - `key` = provider ID; `name`; `documentationUrl` = `doc`;
     - `organizationKey` = the provider ID when a lab with that ID exists;
     - `metadata` with `npm`, `api` and `env`;
     - `sourceKey: 'models-dev'`.
   - **Family:** each `family` value becomes an `AiModelFamily`. Parents follow D04:
     - for a family key containing `-`, take the part before the first `-`;
     - when that part is another family key of the same developer, or is shared by two or more families of that developer, it becomes the parent, and the parent row is created if missing;
     - names are the parent's title case plus the remainder (`claude-opus` → "Claude Opus", `gpt-sol` → "GPT Sol"); keep a small acronym list (`gpt`, `glm`, `ai`) upper-cased;
     - never overwrite a row whose `sourceKey` is `manual`.
   - **Model:** each canonical model becomes an `AiModel`:
     - `key` per D03: bare name, or `<lab>-<model>` on a cross-developer collision, which is counted as a conflict with both IDs in `errorSummary`;
     - `name`, `description`, `familyKey`, `developerOrgKey` = lab, `providerKey` = lab when a provider with that ID exists, otherwise create a minimal provider row for the lab;
     - `contextWindow` = `limit.context`, `maxOutputTokens` = `limit.output`;
     - `releasedAt` and `lastUpdatedAt` from the dates (UTC midnight, Unix seconds); `knowledgeCutoff` = `knowledge`; `openWeights` = `open_weights`;
     - `lifecycle`: `deprecated` when `status === 'deprecated'`, `preview` when `beta`, otherwise `active`. Check the allowed values in `sdk/src/ai-runtime.ts` lifecycles and use the closest; never invent new ones;
     - `capabilities` (D05): booleans `toolCall`, `reasoning`, `attachment`, `structuredOutput`, `temperature`, plus `input.text`, `input.image`, `input.audio`, `input.video`, `input.pdf`, `output.text`, `output.image`, `output.audio` (flat keys such as `inputImage`, because `aiModelSchema.capabilities` is `z.record(string, boolean)`);
     - `metadata.reasoningOptions` = the upstream `reasoning_options`; `sourceKey: 'models-dev'`; `recordClass: 'canonical'`.
     - Plus an external ref `{ entityType: 'model', entityKey: key, sourceKey: 'models-dev', externalId: 'lab/model', externalUrl: 'https://models.dev/models/lab/model' }` (check the site's real URL form and drop `externalUrl` if there is none).
   - **Offering:** each offering whose canonical model resolves (via `canonical_model_id`, or via the first-party rule) becomes an `AiProviderModel`:
     - `providerKey`, `modelKey`, `routeKey` null, `routeIdentity` `''`, `rawModelIdentifier` = offering ID;
     - `optionDescriptors` from `reasoning_options` (an `effort` entry becomes `{ semanticKey: 'reasoning.effort', rawKey: 'reasoning_effort', label: 'Reasoning effort', type: 'select', options: values }`, matching the seed's descriptor shape in `sdk/src/ai-catalog/seed/harness-models.ts`);
     - `metadata` = `{ cost, fastCost, limit, status }` copied raw for Phase 7;
     - `sourceKey: 'models-dev'`.
   - Offerings that don't resolve are counted as `unmatchedOfferings` and skipped. No model is created from a non-canonical offering.
   - **Alias:** when the offering ID differs from the model key, add a global `AiModelAlias` scoped to the provider (check the `scope`/`providerKey` columns on `AiModelAlias`, and use the provider-scoped form the resolver reads). Never add a global unscoped alias that could collide.
3. **Precedence (D06).**
   - In `ai-catalog.merge.ts`, add `'models-dev': 750`, `openrouter: 650` and `huggingface: 600` to `CATALOG_SOURCE_PRIORITIES`, and map those keys in `catalogSourcePriority`.
   - The sync never writes harness rows, harness models, harness routes or routes.
   - A row with `sourceKey: 'manual'` keeps its non-empty fields.
   - Existing seed rows with the same key are adopted: updated in place, `sourceKey` becomes `models-dev`, and the external ref is added.
4. **Sync service:** `sources/models-dev.sync.ts`, `syncModelsDevCatalog({ apply, body? })`.
   - Ensure the source row `{ key: 'models-dev', name: 'models.dev', type: 'aggregator', priority: 750 }`.
   - Conditional fetch with the stored `etag`. Set `lastCheckedAt` on every run.
   - On `304`: finish the run as `succeeded` with zero counts and `errorSummary: 'not-modified'` (or a dedicated status if the run status `CHECK` allows; check it).
   - On `200`: if `contentHash` equals the stored one, treat it as not-modified. Otherwise map and apply everything in one `withCatalogTransaction` call. Write order: organizations, providers, families (parents first), models, external refs, aliases, provider models. Then store `etag`, `contentHash`, `lastSyncAt` and `lastSuccessfulSyncAt`.
   - On fetch failure, when the source has never succeeded: load the snapshot (requirement 6) and apply it the same way, recorded with `metadata.origin: 'snapshot'`. When it has succeeded before, finish the run `failed` with the error and change nothing.
   - The transaction may be long, so batch by entity type with `createMany`/`skipDuplicates` where the merge result is `created`, and use individual updates only for `updated`. Measure and report the run time against the real file (requirement 9).
   - Return a summary: entity counts per type, conflicts, failures (first 20 IDs with reasons), unmatched offerings and duration.
   - With `apply: false`, compute everything and write nothing.
5. **Reconciliation.** After a successful apply, call `reconcileExactObservations` in pages until no candidates remain, as the seed does. Phase 3 extends what it matches.
6. **Snapshot.**
   - `apps/api/src/scripts/snapshot-models-dev.ts` (script `ai-catalog:snapshot` in `apps/api/package.json` and proxied in the root `package.json`) downloads `catalog.json`, strips each entity to the fields the mapping reads, and writes `apps/api/src/modules/ai-catalog/sources/models-dev.snapshot.json.gz` (gzip, stable key order) with a top-level `generatedAt`.
   - Commit the generated file in this phase. Expect a few hundred KB; report the size.
   - Make sure the API build copies or bundles it: check `apps/api/tsup.config.*` or the build script, and the hostbox release packaging if it lists assets.
7. **Entry points.**
   - `apps/api/src/scripts/sync-ai-catalog.ts` accepts `--source=seed|models-dev|all` and `--apply`. `all` runs seed, then models-dev (Phase 3 adds OpenRouter to `all`). Add `ai-catalog:sync` to both `package.json` files.
   - `db:seed:deployment` becomes `pnpm generate && pnpm ai-catalog:seed && pnpm ai-catalog:sync --source=all --apply && pnpm guidance:seed`.
   - New `apps/api/src/modules/ai-catalog/ai-catalog.internal-routes.ts`: `GET /ai-catalog/sync`, guarded by `requireInternalKeyOrCron` and mounted under `/internal` in `routes.ts`.
     - It takes `pg_try_advisory_lock(<fixed bigint>)` on a dedicated connection or in a transaction. Define the constant with a comment, and release the lock in `finally`.
     - It runs the models.dev sync with `apply: true` and returns `{ object: 'ai_catalog_sync', runs: [summary] }`.
     - A second concurrent call returns `200 { skipped: 'already-running' }`.
   - Add `{ path: '/internal/ai-catalog/sync', schedule: '17 * * * *' }` to `crons` in `vercel.ts`.
8. **Tests:**
   - mapping: lab name rule, family parents (`claude-opus` and `claude-sonnet` under `claude`; `gemini` top-level; a single `deepseek-v4` stays top-level), collision key, first-party offering resolution, `canonical_model_id` resolution, unmatched offering, capabilities flags;
   - precedence: seed never overwrites models-dev, models-dev never overwrites manual, models-dev adopts a seed row;
   - sync: 304 path, same-hash path, failure with and without a previous success (snapshot used only in the first case), `apply: false` writes nothing, a malformed model is counted and the rest still apply;
   - route: lock taken and released, second call skipped, guard applied.
   - Mock the repository and fetch, following `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.seed.test.ts`.
9. **Dry run against the real file.** Run `pnpm --filter @876/projects-api ai-catalog:sync --source=models-dev` (no `--apply`) with the invalid database URL. If the dry run needs reads, add a `--file <path>` option that reads a local `catalog.json` and diffs against an empty catalog. Report the counts and the duration. Confirm that `claude-sonnet-5-5`, `gpt-6.2-sol`, `gemini-4-neon`, `gemini-4-hydrogen` and `gpt-6.1-terra` map with families `claude-sonnet`, `gpt-sol`, `gemini`, `gemini` and `gpt-terra`.

## Constraints

- Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`. Never connect to a real database. Don't run `*-db` or integration test configs.
- No Prisma schema changes and no migrations; Phase 1 did them. If you find a missing column, stop and say so in the report.
- Network access is allowed only to `models.dev`.
- Don't edit `sdk/src/ai-catalog/seed/**` (Phase 4), `cli/**`, `mcp/**`, `src/**` (web) or `apps/api/src/modules/delivery/**`.
- No new npm dependencies. Use `node:zlib` and `node:crypto`.
- Pre-launch: no compatibility aliases, re-exports or version fields. Don't store models.dev's own `version` field.
- Heavy commands only through `eight76 heavy --class check -- <command>`; vitest by path with `--maxWorkers=1`.
- Don't commit, push, switch branches, stash or reset.

## Out of scope

OpenRouter and Hugging Face sources, resolver changes and effort stripping (Phase 3). Prices into `AiModelRoutePricing` (Phase 7). Seed rewrite (Phase 4). UI (Phases 10, 13).

## Verification

Run and report each with its real output:

- `pnpm --filter @876/projects-api typecheck`
- `pnpm --filter @876/projects typecheck`
- `npx vitest run apps/api/src/modules/ai-catalog --maxWorkers=1` (from `apps/api` if needed)
- The dry run from requirement 9, with its summary
- `ls -la apps/api/src/modules/ai-catalog/sources/models-dev.snapshot.json.gz`

## Deliverables

Write `plans/native-ai-catalog/reports/02-models-dev-sync.md`: Summary, Changes, Changed files, Verification table, the dry-run counts and duration, the five sample models with their mapped rows, Deviations, Known limitations.
