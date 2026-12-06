# Match observations, add OpenRouter and split efforts out of model names

Issue: PROJ-357 · Plan: Native AI catalog, Phase 3 · Worker: Claude `claude-sonnet-5-5` high on claude2

## Objective

Three gaps, one per part:

- Unknown model identifiers stay unresolved until someone runs a script.
- Models that appear on OpenRouter before models.dev are invisible.
- Antigravity's effort-suffixed model names (`gemini-4-neon-high`) resolve to nothing.

After this phase, every sync ends with exact matching and a full backfill of past executions, and OpenRouter can create models models.dev doesn't have yet. On harnesses flagged for it, an effort suffix is split into model and effort, and reviewer family requirements match child families.

## Where you work

Only in `/root/wt/native-ai-catalog` (branch `feat/native-ai-catalog`, Phases 1 and 2 committed). Read `D06`, `D07`, `D08` and `D17` in `plans/native-ai-catalog/decisions/`, and `research/ai-catalog-data-sources.md` sections "OpenRouter" and "Hugging Face". Another worker may be running Phase 4 (`sdk/src/ai-catalog/seed/**`, `sdk/src/delivery-catalog.ts` and their readers) or Phase 7 (`apps/api/src/modules/delivery/delivery.usage.ts`, pricing). Don't touch those files.

## Facts you need (verified 2026-12-06)

**Resolver:** `apps/api/src/modules/ai-catalog/ai-catalog.resolver.ts`

- `resolveCatalogModel(input)` takes `{ tenantId, modelKey, rawModelIdentifier, harnessKey, routeKey, reportedProviderKey, catalogSourceKey, recordObservation }`. It returns `{ canonicalModelKey, modelFamily, modelDeveloperOrgKey, nativeModelProviderKey, observationId }` and never throws.
- Lookup order:
  1. resolved tenant observation;
  2. provider binding (when `reportedProviderKey`) or harness binding (`findHarnessModelRecord(harnessKey, routeKey, candidate)`);
  3. scoped alias;
  4. exact model key;
  5. global alias;
  6. source-qualified external ref (only when `catalogSourceKey`);
  7. otherwise it records an observation.
- `toResolved(row)` at line 147.

**Attribution:** `apps/api/src/modules/ai-catalog/ai-catalog.attribution.ts`

- `attributeExecutionRuntime(tenantId, input)` (line 64) calls the resolver, then `resolveExecutionReasoningCanonical({ reasoningEffort, rawReasoningEffort })` (`sdk/src/ai-execution-runtime.ts:290`), then `buildExecutionConfiguration(...)`.

**Reconciliation**

- `reconcileExactObservations(limit = 200, startingAfter?)` in `ai-catalog.reconciliation.ts` resolves candidates from `repository.listReconciliationCandidates`. It skips observations without a tenant, and for each match calls `repository.reconcileObservation({ action: 'resolve', modelKey, note: 'Exact catalogue reconciliation' })`. It returns `{ resolved, examined, nextCursor }`.
- `reconcileObservation` in `ai-catalog.observation-repository.ts` backfills on resolve: executions with `canonicalModelKey` null, the same tenant, harness and route, and a raw identifier matching the observation get `canonicalModelKey`, `modelFamily` (now `familyKey` after Phase 1), `modelDeveloperOrgKey` and `modelProviderKey`. It doesn't backfill when `reportedProviderKey` is set. Read the function fully before changing it.

**Harness keys**

- Executions store the catalog harness key (`antigravity`, `claude-code`, `codex-cli`), not the CLI launch ID (`agy`, `claude`, `codex`).
- The mapping is `CATALOG_LAUNCH_IDS` in `@876/projects/ai-catalog/seed`, used by `catalogHarnessKey` in `cli/src/harness.ts`.
- Phase 1 added `AiHarness.effortInModelId` and `AiHarnessModel.impliedOptions`. Phase 4 sets `effortInModelId: true` on `antigravity` and seeds the suffixed bindings; your code must work from the column, not from a hard-coded harness name.

**Efforts**

- The canonical effort list and normaliser are `resolveCanonicalReasoningEffort` in `sdk/src/ai-execution-runtime.ts`. Use them; don't write a new list. The suffix pattern used today in the CLI is `-(minimal|low|medium|high|xhigh|max)$` (`checkModelEffortPair`, `cli/src/daemon/profiles.ts`).

**Reviewer family rule**

- `apps/api/src/modules/delivery/delivery.execution-policy.ts` `familyMatches` (lines 238–264) compares a reviewer requirement's `modelFamily` with the execution's `modelFamily` by equality and prefix. With family records, `claude` must match an execution whose family is `claude-opus`.

**OpenRouter: `https://openrouter.ai/api/v1/models`**

- Public, no key, about 464 models, no `ETag`.
- Each model has:
  - identity: `id` (`anthropic/claude-opus-4.7`, `~anthropic/claude-opus-latest` for rolling aliases, `:free` and `:batch` variants), `canonical_slug` and `hugging_face_id`;
  - description: `name` (`"Anthropic: Claude Opus 4.7"`), `created` (Unix seconds) and `description`;
  - limits: `context_length`, `architecture: { input_modalities, output_modalities }` and `top_provider: { context_length, max_completion_tokens }`;
  - `pricing`: per-token decimal strings `prompt`, `completion`, `input_cache_read` and `input_cache_write`, where `"-1"` means variable;
  - `supported_parameters`, `reasoning: { mandatory, supported_efforts, default_effort }`, `expiration_date` and `knowledge_cutoff`.
- Author prefixes don't always equal models.dev lab IDs (`x-ai`, `z-ai`, `mistralai`, `meta-llama`, `qwen`).
- models.dev already lists an `openrouter` provider whose offerings carry `canonical_model_id`. After Phase 2, those are `AiProviderModel` rows with `providerKey: 'openrouter'`.

**Hugging Face**

- `createModelDiscovery` in `ai-catalog.discovery.ts` already looks up `https://huggingface.co/api/models/{repo}`, and `enrichModelObservations` in `ai-catalog.enrichment.ts` uses it with `pnpm ai-catalog:reconcile --enrich`.

## Requirements

1. **Effort inside model names (D08).**
   - Add a step to `resolveCatalogModel`, after the external-ref step and before recording an observation. When `harnessKey` is set, the harness row has `effortInModelId`, and the candidate ends in `-<effort>` where `<effort>` is canonical by `resolveCanonicalReasoningEffort`, resolve the base identifier through steps 2–5 with `recordObservation: false`.
   - A harness binding whose `impliedOptions.effort` is set also counts: when the binding for the full suffixed identifier exists, return its model and its implied effort.
   - Return the effort as a new field `impliedEffort: string | null` on `ResolvedCatalogModel`; every other path returns `null`.
   - The observation is recorded under the full raw identifier only when the base doesn't resolve either.
2. **Attribution uses the implied effort.**
   - In `attributeExecutionRuntime`, when both `reasoningEffort` and `rawReasoningEffort` are empty and `resolved.impliedEffort` is set, use it as `reasoningEffort`. `reasoningCanonical` is then the canonical form.
   - Record `{ source: 'model-identifier' }` for it inside `runtimeConfiguration`. Read `buildExecutionConfiguration` and `executionConfigurationSchema` in `sdk/src/ai-runtime.ts` to find where an option's source is recorded, and follow that shape.
   - A reported effort always wins over an implied one.
3. **Backfill completeness (D07).**
   - Extend `reconcileObservation`'s resolve backfill to also set `reasoningCanonical` (and `reasoningEffort` when null) from the implied effort, when the observation's raw identifier carries one on an `effortInModelId` harness.
   - Return the number of executions updated.
   - Keep the existing guards: same tenant, same harness and route identities, `canonicalModelKey` null.
4. **Reconcile after every sync.**
   - Add `reconcileAllExactObservations()` in `ai-catalog.reconciliation.ts`, which pages `reconcileExactObservations` until `nextCursor` is null. It returns totals `{ examined, resolved, executionsUpdated }`.
   - Call it at the end of `syncModelsDevCatalog` (Phase 2's call becomes this one), at the end of the OpenRouter sync, and at the end of the seed sync.
   - The internal route `GET /internal/ai-catalog/sync` returns the reconciliation totals with the sync runs.
5. **OpenRouter source:** `apps/api/src/modules/ai-catalog/sources/openrouter.ts`, `openrouter.mapping.ts` and `openrouter.sync.ts`, following the Phase 2 file layout.
   - Source row `{ key: 'openrouter', name: 'OpenRouter', type: 'aggregator', priority: 650 }`.
   - Fetch through the shared guarded fetch, unauthenticated, with a 30 s timeout. Store `contentHash`; an unchanged hash ends the run as not-modified.
   - Skip IDs starting with `~` and ids ending in `:batch` or `:free`. The `:free` variant becomes a provider-scoped alias of the same model, `rawModelIdentifier` = the full ID.
   - Resolve each remaining model, in this order:
     1. an `AiProviderModel` with `providerKey: 'openrouter'` and `rawModelIdentifier` = `id`;
     2. an external ref (`sourceKey: 'openrouter'`) with `externalId` = `id` or `canonical_slug`;
     3. `hugging_face_id` against external refs with `sourceKey: 'huggingface'`;
     4. the bare part after `/`, normalised (lower case, `.` and `-` both compared as `-`), as an exact `AiModel.key`, but only when the author maps to that model's developer.
   - A resolved model gets an `AiProviderModel` for `openrouter`, if missing, with the raw `pricing` in `metadata`, plus the external ref. It never changes the model's own fields (models.dev has higher priority).
   - An unresolved model creates an `AiModel` with:
     - `key` = the bare part after `/` (D03 collision rule; prefix the lab on a collision), `name` = the part after `": "` in `name`, and `description`;
     - `developerOrgKey`: the author mapped through `OPENROUTER_AUTHOR_TO_LAB`, a small table in `openrouter.mapping.ts` (`x-ai` → `xai`, `z-ai` → `zai`, `mistralai` → `mistral`, `meta-llama` → `meta`; check each against the lab keys models.dev uses after Phase 2 and add the ones you verify). An unknown author creates an `AiOrganization` with `sourceKey: 'openrouter'`;
     - `contextWindow`, `maxOutputTokens` = `top_provider.max_completion_tokens`, and `releasedAt` = `created`;
     - `capabilities` from modalities and `supported_parameters` (`tools` → `toolCall`, `reasoning`/`include_reasoning` → `reasoning`, `structured_outputs` → `structuredOutput`);
     - `metadata.reasoningOptions` from `reasoning.supported_efforts` (as `[{ type: 'effort', values }]`) and `knowledgeCutoff`;
     - `lifecycle` `active`; `sourceKey: 'openrouter'`; no family (models.dev adds it later);
     - its `AiProviderModel` for `openrouter` and the external ref.
   - Prices: copy them raw into `AiProviderModel.metadata.pricing`, without converting. Phase 7 converts them (per-token × 1,000,000, ignoring `"-1"`).
   - `pnpm ai-catalog:sync --source=openrouter|all [--apply]` and the internal route both run OpenRouter after models.dev.
6. **Hugging Face source key.** Make `enrichModelObservations` and `createModelDiscovery` write their external refs and sources with `sourceKey: 'huggingface'` (priority 600). It stays lookup-only: run from `--enrich` and from the admin inbox (Phase 13), never on the hourly schedule.
7. **Reviewer family rule.**
   - Change `familyMatches` in `delivery.execution-policy.ts` to accept a requirement family when it equals the execution's family or any ancestor of it (walk `AiModelFamily.parentKey`, at most 5 levels).
   - The execution policy is evaluated in the API. Load the ancestors with one query per evaluation through a small repository function in the ai-catalog module, exported from its `index.ts`.
   - Keep the current prefix behaviour as the fallback when a family row is missing.
8. **Tests:**
   - resolver: suffix stripped only on an `effortInModelId` harness; `gemini-4-neon-high` resolves to `gemini-4-neon` with `impliedEffort: 'high'`; a model genuinely named `...-max` on another harness is untouched; the implied binding path; no observation when the base resolves;
   - attribution: reported effort beats implied, and implied fills `reasoningCanonical`;
   - backfill sets `reasoningCanonical`;
   - `reconcileAllExactObservations` pages;
   - OpenRouter mapping: `~` skipped, `:free` aliased, `:batch` skipped, each resolution step, new-model creation, author mapping, no overwrite of a models-dev row;
   - `familyMatches` with ancestor and fallback.

## Constraints

- Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`. Never connect to a real database. Don't run `*-db` or integration test configs.
- No Prisma schema changes and no migrations. If something is missing, stop and report it.
- Network access is allowed only to `openrouter.ai`, `models.dev` and `huggingface.co`.
- Don't edit `sdk/src/ai-catalog/seed/**`, `sdk/src/delivery-catalog.ts`, `apps/api/src/modules/delivery/delivery.usage.ts`, `cli/**`, `mcp/**` or `src/**` (web). In `apps/api/src/modules/delivery/`, edit only `delivery.execution-policy.ts`.
- Pre-launch: no compatibility aliases, re-exports or version fields.
- Heavy commands only through `eight76 heavy --class check -- <command>`; vitest by path with `--maxWorkers=1`.
- Don't commit, push, switch branches, stash or reset.

## Out of scope

Seed values for `antigravity` (Phase 4), CLI launch building of suffixed names (Phase 5), prices (Phase 7), the admin inbox UI (Phase 13), fuzzy suggestions (Phase 13).

## Verification

Run and report each with its real output:

- `pnpm --filter @876/projects-api typecheck`
- `pnpm --filter @876/projects typecheck`
- `npx vitest run apps/api/src/modules/ai-catalog apps/api/src/modules/delivery/delivery.execution-policy --maxWorkers=1` (from `apps/api` if needed)
- A dry run `pnpm --filter @876/projects-api ai-catalog:sync --source=openrouter --file <downloaded models json>` (add `--file` support like Phase 2) against an empty catalog, with counts: resolved by each step, created and skipped.

## Deliverables

Write `plans/native-ai-catalog/reports/03-matching-openrouter-and-effort-names.md`: Summary, Changes, Changed files, Verification table, OpenRouter dry-run counts, the author-to-lab table you verified, Deviations, Known limitations.
