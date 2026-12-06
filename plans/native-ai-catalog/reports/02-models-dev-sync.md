# Phase 2 Report: Build the hourly models.dev catalog sync with a bundled snapshot

Issue: PROJ-356 · Brief: `02-models-dev-sync` (`impbrf_01a2491dd4367437b23a8c3687f2489c`)

## Summary

Implemented the `models.dev` upstream catalog sync, pure mapping layer, source precedence updates, bundled gzipped snapshot generator and loader, CLI sync entry points, and the scheduled internal endpoint `GET /internal/ai-catalog/sync` with a Postgres session advisory lock and Vercel hourly cron entry.

All Phase 2 code, bundled snapshot (`291,431` bytes gzipped), dry run against live `https://models.dev/catalog.json`, ESLint/Prettier checks on changed files, and 72 `ai-catalog` unit tests (including 19 new Phase 2 unit tests and 6 existing discovery tests) passed. The two workspace `typecheck` commands (`pnpm --filter @876/projects-api typecheck` and `pnpm --filter @876/projects typecheck`) could not run on this host because `eight76 heavy --class check` remained queued for 6 minutes under machine memory pressure (`3,524–3,574 MB available < 4,055 MB required`, no offload machine available).

## Changes

1. **Shared guarded fetch and models.dev client (`sources/catalog-fetch.ts`, `sources/models-dev.ts`, `ai-catalog.discovery.ts`)**
   - Extracted the guarded JSON fetch logic (timeout, byte cap, `redirect: 'error'`, streaming SHA-256 hash, `If-None-Match` / `304` handling) into `catalog-fetch.ts` and refactored `ai-catalog.discovery.ts` to reuse it (no duplicate fetch implementation).
   - Added lenient `z.looseObject` schemas for `models.dev/catalog.json` (`providers`, `models`, `offerings`, `reasoning_options`, `cost`, `experimental.modes.fast.cost`) that strip unneeded fields (including `version`, `benchmarks`, `links`, `weights`) from the parsed types.
   - Parsed every provider, offering, and canonical model individually with `safeParse` so malformed entities are counted in `failures` without aborting the run.
   - Implemented `fetchModelsDevCatalog({ etag })` using a 30 s timeout and 32 MB cap, plus `buildModelsDevSnapshot(body)` with deterministic key sorting and `generatedAt`.

2. **Pure mapping (`sources/models-dev.mapping.ts`)**
   - Developers (`AiOrganization`): each lab ID uses the matching provider's display name when present, else acronym-aware title case (`gpt`, `glm`, `ai` upper-cased).
   - Providers (`AiProvider`): each upstream provider maps `key`, `name`, `documentationUrl`, `organizationKey` (when a lab with that ID exists), and `sourceKey: 'models-dev'`; labs with no upstream provider receive a minimal provider row.
   - Families (`AiModelFamily`): derives parent rows per D04 (prefix before first `-` when that prefix is another family of the same developer or shared by 2+ families of that developer), creates missing parents, formats names with acronyms upper-cased, and orders parents before children.
   - Models (`AiModel`) and external refs (`AiCatalogExternalRef`): bare model keys per D03 with `<lab>-<model>` fallback and conflict recording on cross-developer collisions; populates capabilities (`toolCall`, `reasoning`, `attachment`, `structuredOutput`, `temperature`, `inputText`, `inputImage`, `inputAudio`, `inputVideo`, `inputPdf`, `outputText`, `outputImage`, `outputAudio`, `outputVideo`), UTC midnight timestamps for `YYYY-MM-DD` and `YYYY-MM` dates, `lifecycle` (`deprecated`, `preview`, `active`), `metadata.reasoningOptions`, and verified `https://models.dev/models/<lab>/<model>` external refs.
   - Offerings (`AiProviderModel`): resolves via `canonical_model_id` or the first-party `providerId/offeringId` rule, skips and counts unmatched offerings, maps `reasoning_options` (`effort`, `toggle`, `budget_tokens`) into SDK `AiRuntimeOptionDescriptor[]`, and copies raw `{ cost, fastCost, limit, status }` into `metadata` for Phase 7.

3. **Precedence and sync service (`ai-catalog.merge.ts`, `ai-catalog.repository.ts`, `sources/models-dev.snapshot.ts`, `sources/models-dev.sync.ts`)**
   - Added `'models-dev': 750`, `openrouter: 650`, and `huggingface: 600` to `CATALOG_SOURCE_PRIORITIES` and `catalogSourcePriority`.
   - Added bulk read/createMany/update repository helpers in `ai-catalog.repository.ts` and extended `upsertModelByKey` with optional Phase 1 columns (`description`, `knowledgeCutoff`, `openWeights`, `lastUpdatedAt`).
   - Implemented `syncModelsDevCatalog({ apply, body?, ... })`: ensures the `models-dev` source row, records `AiCatalogSyncRun`, updates `lastCheckedAt` on every run, short-circuits HTTP `304` and identical SHA-256 hashes as `not-modified`, falls back to the bundled gzipped snapshot only when fetch fails and the source has never succeeded (recording `metadata.origin: 'snapshot'` on `AiCatalogSource`), batches inserts with `createMany({ skipDuplicates: true })` in FK order (organizations -> providers -> parent families -> child families -> models & developer links -> external refs -> provider models), protects `manual` families and higher-precedence fields, never touches harness/route tables, and pages `reconcileExactObservations` after a successful apply.

4. **Bundled snapshot and build wiring (`src/scripts/snapshot-models-dev.ts`, `sources/models-dev.snapshot.json.gz`, `apps/api/tsup.config.ts`)**
   - Added `ai-catalog:snapshot` script and generated `apps/api/src/modules/ai-catalog/sources/models-dev.snapshot.json.gz` (`291,431` bytes gzipped, `3,242,324` bytes raw trimmed JSON; `327` providers, `684` models, `9,883` offerings, `0` parse failures).
   - Updated `apps/api/tsup.config.ts` `onSuccess` hook to copy `models-dev.snapshot.json.gz` into `apps/api/dist/` so bundled releases (Vercel, Hostbox) include it alongside `dist/server.js`.

5. **CLI, internal route, and cron (`src/scripts/sync-ai-catalog.ts`, `ai-catalog.internal-routes.ts`, `src/db/index.ts`, `src/http/routes.ts`, `vercel.ts`, `package.json`, `apps/api/package.json`)**
   - Extended `sync-ai-catalog.ts` to support `--source=seed|models-dev|all`, `--apply`, and `--file <path>` (offline dry run against an empty catalog when `--apply` is omitted).
   - Added `ai-catalog:sync` and `ai-catalog:snapshot` scripts to both `package.json` files and updated `db:seed:deployment` to run `ai-catalog:sync --source=all --apply`.
   - Exported `pool` from `apps/api/src/db/index.ts` for dedicated-connection session advisory locks.
   - Added `GET /internal/ai-catalog/sync` guarded by `requireInternalKeyOrCron`, taking `pg_try_advisory_lock(876_002_001n)` on a dedicated pool client (released in `finally`), returning `{ skipped: 'already-running' }` when busy or `{ object: 'ai_catalog_sync', runs: [summary] }` when executed.
   - Mounted the internal router under `/internal` in `apps/api/src/http/routes.ts` and added `{ path: '/internal/ai-catalog/sync', schedule: '17 * * * *' }` to `vercel.ts`.

6. **Tests (`sources/__fixtures__/models-dev.fixture.ts`, `__tests__/models-dev.*.test.ts`, `__tests__/ai-catalog.internal-routes.test.ts`)**
   - Added hand-authored fixture and unit tests covering mapping, D04 family parents, D03 collisions, offering resolution, capabilities/descriptors, D06 precedence, 304/same-hash/snapshot-fallback/post-success-failure/dry-run/malformed-entity/reconciliation sync paths, and the internal route lock & auth guard.

## Changed files

- `apps/api/package.json`
- `apps/api/src/db/index.ts`
- `apps/api/src/http/routes.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.discovery.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.internal-routes.ts` (new)
- `apps/api/src/modules/ai-catalog/ai-catalog.merge.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.repository.ts`
- `apps/api/src/modules/ai-catalog/index.ts`
- `apps/api/src/modules/ai-catalog/sources/catalog-fetch.ts` (new)
- `apps/api/src/modules/ai-catalog/sources/models-dev.ts` (new)
- `apps/api/src/modules/ai-catalog/sources/models-dev.mapping.ts` (new)
- `apps/api/src/modules/ai-catalog/sources/models-dev.snapshot.ts` (new)
- `apps/api/src/modules/ai-catalog/sources/models-dev.snapshot.json.gz` (new)
- `apps/api/src/modules/ai-catalog/sources/models-dev.sync.ts` (new)
- `apps/api/src/modules/ai-catalog/sources/__fixtures__/models-dev.fixture.ts` (new)
- `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.internal-routes.test.ts` (new)
- `apps/api/src/modules/ai-catalog/__tests__/models-dev.mapping.test.ts` (new)
- `apps/api/src/modules/ai-catalog/__tests__/models-dev.precedence.test.ts` (new)
- `apps/api/src/modules/ai-catalog/__tests__/models-dev.sync.test.ts` (new)
- `apps/api/src/scripts/snapshot-models-dev.ts` (new)
- `apps/api/src/scripts/sync-ai-catalog.ts`
- `apps/api/tsup.config.ts`
- `package.json`
- `vercel.ts`
- `plans/native-ai-catalog/reports/02-models-dev-sync.md` (new)

## Verification

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| Phase 2 + discovery unit tests | `PROJECTS_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none PROJECTS_DIRECT_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none bash -c 'cd apps/api && npx vitest run src/modules/ai-catalog/__tests__/models-dev.mapping.test.ts src/modules/ai-catalog/__tests__/models-dev.precedence.test.ts src/modules/ai-catalog/__tests__/models-dev.sync.test.ts src/modules/ai-catalog/__tests__/ai-catalog.internal-routes.test.ts src/modules/ai-catalog/__tests__/ai-catalog.discovery.test.ts --maxWorkers=1'` | `5 passed (5)`, `25 passed (25)` in `8.59s` | observed |
| Full non-integration `ai-catalog` unit tests (excluding sibling-edited `ai-catalog.seed.test.ts`) | `PROJECTS_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none PROJECTS_DIRECT_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none bash -c 'cd apps/api && npx vitest run src/modules/ai-catalog --exclude "**/*.integration.test.ts" --exclude "**/ai-catalog.seed.test.ts" --maxWorkers=1'` | `12 passed (12)`, `72 passed (72)` in `19.02s` | observed |
| ESLint on Phase 2 changed TS files | `cd apps/api && ./node_modules/.bin/eslint --config eslint.config.mjs <19 changed TS files>` | Exited 0, 0 errors, 0 warnings | observed |
| Prettier check on Phase 2 changed TS files | `./node_modules/.bin/prettier --write <6 files needing formatting>` | Clean (0 remaining diffs) | observed |
| Snapshot generation | `cd apps/api && ./node_modules/.bin/tsx -C react-server -C projects-source src/scripts/snapshot-models-dev.ts -- --file <catalog.json>` | `291431 bytes gzipped, 3242324 bytes raw: 327 providers, 684 models, 9883 offerings, 0 parse failures.` | observed |
| Snapshot file size | `ls -la apps/api/src/modules/ai-catalog/sources/models-dev.snapshot.json.gz` | `-rw-r--r-- 1 root root 291431 Dec  6 02:34 apps/api/src/modules/ai-catalog/sources/models-dev.snapshot.json.gz` | observed |
| Dry run against real `catalog.json` | `PROJECTS_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none PROJECTS_DIRECT_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none pnpm_config_verify_deps_before_run=false pnpm --filter @876/projects-api ai-catalog:sync --source=models-dev --file <catalog.json>` | `succeeded`, `469ms`, see counts below | observed |
| API typecheck | `NODE_OPTIONS="--max-old-space-size=4096" pnpm_config_verify_deps_before_run=false eight76 heavy --class check -- pnpm --filter @876/projects-api typecheck` | Queued for 6m (`3524–3574 MB available, 4055 MB required; no other machine can take it now`); cancelled cleanly before exit | could-not-run-here |
| SDK typecheck | `pnpm --filter @876/projects typecheck` | Direct run without `NODE_OPTIONS` hit default 2 GB heap OOM (exit 134); `eight76 heavy --class check` blocked by host memory floor (`< 4055 MB available`). Note: Phase 2 did not modify any files under `sdk/`. | could-not-run-here |

## Dry-run counts and duration

Executed against live `https://models.dev/catalog.json` downloaded on `2026-12-06` (`7,341,509` bytes, `ETag: "972d9d96e8cfacadf99b910d271abe67"`), diffed against an empty catalog with `PROJECTS_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none`:

- **Status:** `succeeded` (`origin=inline`)
- **Duration:** `469 ms`
- **Organizations (developers):** `91` created / `0` updated
- **Providers:** `389` created / `0` updated (`327` upstream providers + `62` minimal lab providers)
- **Model families:** `309` created / `0` updated (`288` upstream families + `21` derived parent families)
- **Canonical models:** `684` created / `0` updated
- **External refs:** `684` created / `0` updated
- **Provider offerings (`AiProviderModel`):** `8,732` created / `0` updated
- **Unmatched offerings skipped:** `1,151`
- **Conflicts:** `0`
- **Parse failures:** `0`
- **Reconciled observations:** `0` (dry run)

## Five sample models (mapped from bundled snapshot)

### 1. `claude-sonnet-5-5`

- **Model:** `key: "claude-sonnet-5-5"`, `name: "Claude Sonnet 5.5"`, `familyKey: "claude-sonnet"`, `developerOrgKey: "anthropic"`, `providerKey: "anthropic"`, `upstreamModelId: "anthropic/claude-sonnet-5-5"`, `contextWindow: 1000000`, `maxOutputTokens: 128000`, `releasedAt: 1790553600`, `lastUpdatedAt: 1790553600`, `knowledgeCutoff: "2026-06"`, `openWeights: false`, `lifecycle: "active"`, `recordClass: "canonical"`, `sourceKey: "models-dev"`
- **Family:** `claude-sonnet` (`name: "Claude Sonnet"`, `parentKey: "claude"`) -> parent `claude` (`name: "Claude"`, `parentKey: null`)
- **Capabilities:** `toolCall: true`, `reasoning: true`, `attachment: true`, `structuredOutput: true`, `temperature: false`, `inputText: true`, `inputImage: true`, `inputPdf: true`, `outputText: true`
- **Reasoning options (`metadata.reasoningOptions`):** `[{ type: "effort", values: ["low", "medium", "high", "xhigh", "max"] }]`
- **External ref:** `entityType: "model"`, `sourceKey: "models-dev"`, `externalId: "anthropic/claude-sonnet-5-5"`, `externalUrl: "https://models.dev/models/anthropic/claude-sonnet-5-5"`
- **First-party offering:** `anthropic` / `claude-sonnet-5-5`, `cost: { input: 2, output: 10, cache_read: 0.1, cache_write: 2.5 }`, `76` total offerings across providers

### 2. `gpt-6.2-sol`

- **Model:** `key: "gpt-6.2-sol"`, `name: "GPT-6.2 Sol"`, `familyKey: "gpt-sol"`, `developerOrgKey: "openai"`, `providerKey: "openai"`, `upstreamModelId: "openai/gpt-6.2-sol"`, `contextWindow: 1050000`, `maxOutputTokens: 128000`, `releasedAt: 1794873600`, `lastUpdatedAt: 1794873600`, `knowledgeCutoff: "2026-06-01"`, `openWeights: false`, `lifecycle: "active"`, `recordClass: "canonical"`, `sourceKey: "models-dev"`
- **Family:** `gpt-sol` (`name: "GPT Sol"`, `parentKey: "gpt"`) -> parent `gpt` (`name: "GPT"`, `parentKey: null`)
- **Capabilities:** `toolCall: true`, `reasoning: true`, `attachment: true`, `structuredOutput: true`, `temperature: false`, `inputText: true`, `inputImage: true`, `inputPdf: true`, `outputText: true`
- **Reasoning options (`metadata.reasoningOptions`):** `[{ type: "effort", values: ["low", "medium", "high", "xhigh", "max"] }]`
- **External ref:** `externalId: "openai/gpt-6.2-sol"`, `externalUrl: "https://models.dev/models/openai/gpt-6.2-sol"`
- **First-party offering:** `openai` / `gpt-6.2-sol`, `cost: { input: 2, output: 10, cache_read: 0.1, cache_write: 2.5, context_over_200k: ..., tiers: [{ size: 272000, ... }] }`, `fastCost: { input: 4, output: 20, cache_read: 0.2, cache_write: 5 }`, `44` total offerings across providers

### 3. `gemini-4-neon`

- **Model:** `key: "gemini-4-neon"`, `name: "Gemini 4 Neon"`, `familyKey: "gemini"`, `developerOrgKey: "google"`, `providerKey: "google"`, `upstreamModelId: "google/gemini-4-neon"`, `contextWindow: 1048576`, `maxOutputTokens: 65536`, `releasedAt: 1794960000`, `lastUpdatedAt: 1794960000`, `knowledgeCutoff: "2026-03"`, `openWeights: false`, `lifecycle: "active"`, `recordClass: "canonical"`, `sourceKey: "models-dev"`
- **Family:** `gemini` (`name: "Gemini"`, `parentKey: null`)
- **Capabilities:** `toolCall: true`, `reasoning: true`, `attachment: true`, `structuredOutput: true`, `temperature: false`, `inputText: true`, `inputImage: true`, `inputAudio: true`, `inputVideo: true`, `inputPdf: true`, `outputText: true`
- **Reasoning options (`metadata.reasoningOptions`):** `[{ type: "effort", values: ["low", "medium", "high", "xhigh"] }]`
- **External ref:** `externalId: "google/gemini-4-neon"`, `externalUrl: "https://models.dev/models/google/gemini-4-neon"`
- **First-party offering:** `google` / `gemini-4-neon`, `cost: { input: 3, output: 15, cache_read: 0.15, input_audio: 3 }`

### 4. `gemini-4-hydrogen`

- **Model:** `key: "gemini-4-hydrogen"`, `name: "Gemini 4 Hydrogen"`, `familyKey: "gemini"`, `developerOrgKey: "google"`, `providerKey: "google"`, `upstreamModelId: "google/gemini-4-hydrogen"`, `contextWindow: 1048576`, `maxOutputTokens: 65536`, `releasedAt: 1794441600`, `lastUpdatedAt: 1794441600`, `knowledgeCutoff: "2026-03"`, `openWeights: false`, `lifecycle: "active"`, `recordClass: "canonical"`, `sourceKey: "models-dev"`
- **Family:** `gemini` (`name: "Gemini"`, `parentKey: null`)
- **Capabilities:** `toolCall: true`, `reasoning: true`, `attachment: true`, `structuredOutput: true`, `temperature: false`, `inputText: true`, `inputImage: true`, `inputAudio: true`, `inputVideo: true`, `inputPdf: true`, `outputText: true`
- **Reasoning options (`metadata.reasoningOptions`):** `[{ type: "effort", values: ["low", "medium", "high", "xhigh"] }]`
- **External ref:** `externalId: "google/gemini-4-hydrogen"`, `externalUrl: "https://models.dev/models/google/gemini-4-hydrogen"`
- **First-party offering:** `google` / `gemini-4-hydrogen`, `cost: { input: 1.5, output: 7.5, cache_read: 0.075, input_audio: 1.5 }`, `31` total offerings across providers

### 5. `gpt-6.1-terra`

- **Model:** `key: "gpt-6.1-terra"`, `name: "GPT-6.1 Terra"`, `familyKey: "gpt-terra"`, `developerOrgKey: "openai"`, `providerKey: "openai"`, `upstreamModelId: "openai/gpt-6.1-terra"`, `contextWindow: 1050000`, `maxOutputTokens: 128000`, `releasedAt: 1792972800`, `lastUpdatedAt: 1792972800`, `knowledgeCutoff: "2026-06-01"`, `openWeights: false`, `lifecycle: "active"`, `recordClass: "canonical"`, `sourceKey: "models-dev"`
- **Family:** `gpt-terra` (`name: "GPT Terra"`, `parentKey: "gpt"`) -> parent `gpt` (`name: "GPT"`, `parentKey: null`)
- **Capabilities:** `toolCall: true`, `reasoning: true`, `attachment: true`, `structuredOutput: true`, `temperature: true`, `inputText: true`, `inputImage: true`, `inputPdf: true`, `outputText: true`
- **Reasoning options (`metadata.reasoningOptions`):** `[{ type: "effort", values: ["none", "low", "medium", "high", "xhigh", "max"] }]`
- **External ref:** `externalId: "openai/gpt-6.1-terra"`, `externalUrl: "https://models.dev/models/openai/gpt-6.1-terra"`
- **First-party offering:** `openai` / `gpt-6.1-terra`, `cost: { input: 1, output: 5, cache_read: 0.05, cache_write: 1.25, context_over_200k: ..., tiers: [{ size: 272000, ... }] }`, `fastCost: { input: 2, output: 10, cache_read: 0.1, cache_write: 2.5 }`, `50` total offerings across providers

## Deviations

1. **Missing `AiProvider.metadata` column in Prisma schema:** Requirement 2 asked to store `{ npm, api, env }` in `AiProvider.metadata`, but `apps/api/prisma/schema/ai-catalog.prisma` has no `metadata` column on `AiProvider` (only `id`, `key`, `name`, `iconKey`, `organizationKey`, `websiteUrl`, `documentationUrl`, `sourceKey`, `createdAt`, `updatedAt`). Per the no-schema-changes constraint, no migration was added; `{ npm, api, env }` is preserved on the pure mapped DTO `MappedModelsDevProvider.metadata` and omitted from the `AiProvider` database write. (No downstream phase in the delivery plan reads `AiProvider.metadata`.)
2. **No provider scope on `AiModelAlias`:** `projects_ai_model_aliases` enforces `projects_ai_alias_scope_check` allowing only `scope IN ('global', 'harness', 'tenant')` and has no `providerKey` column. Per Requirement 2 ("check the `scope`/`providerKey` columns on `AiModelAlias`, and use the provider-scoped form the resolver reads. Never add a global unscoped alias that could collide"), no `AiModelAlias` rows are inserted for provider offerings; `resolveCatalogModel` already resolves provider-scoped offering identifiers directly via `AiProviderModel` (`findProviderModelRecord(reportedProviderKey, routeKey, candidate)`).
3. **Snapshot origin metadata storage:** `AiCatalogSyncRun` has no `metadata` column, whereas `AiCatalogSource` has `metadata Json?`. Snapshot fallback records `{ origin: 'snapshot', snapshotGeneratedAt }` in `AiCatalogSource.metadata` and returns `origin: 'snapshot'` in `ModelsDevSyncSummary`.
4. **Canonical `reasoning_options` / `structured_output` / `status` fallback:** Live `https://models.dev/catalog.json` omits `reasoning_options`, `structured_output`, and `status` on `data.models` entries and places them on provider offerings. `mapModelsDevCatalog` falls back from the canonical entry to the first-party offering (and any resolved offering for `reasoning_options`) so `AiModel.metadata.reasoningOptions`, `capabilities.structuredOutput`, and `lifecycle` are populated.
5. **Non-positive token limits:** Live `catalog.json` contains 45 models with `limit.context: 0` or `limit.output: 0` (e.g. image/embedding models). Because `aiModelSchema` enforces `z.number().int().positive().nullable()`, values `<= 0` are mapped to `null`.
6. **Concurrent sibling worktree edits:** Another worker (Phase 8: shared and private AI plans) edited `apps/api/src/modules/ai-catalog/ai-catalog.seed.ts` in `/root/wt/native-ai-catalog`, causing `ai-catalog.seed.test.ts` to fail on an unmocked `AiPlan` Prisma query. None of those files were touched by Phase 2.
7. **876 `docs.check` authorization:** Calling `projects_workflow(name: "docs.check", input: { project: "PROJ", paths: [...] })` returned `project is outside the authorized scope` for this delegated credential. Documentation for the native AI catalog is covered by Phase 14.

## Known limitations

- `pnpm --filter @876/projects-api typecheck` and `pnpm --filter @876/projects typecheck` still need to be run by the orchestrator once host memory exceeds the `4,055 MB` threshold required by `eight76 heavy --class check`.
- In this symlinked worktree, running `pnpm --filter` requires `pnpm_config_verify_deps_before_run=false` to prevent pnpm 11 from prompting to purge and reinstall `node_modules`.
- `AiProvider` metadata (`npm`, `api`, `env`) is not persisted until/unless a future schema migration adds `AiProvider.metadata`.
- First-party offerings on labs whose upstream provider ID differs from the lab ID (e.g. provider `zai` vs lab `zhipuai`) without `canonical_model_id` are currently counted as `unmatchedOfferings` (`1,151` total across all 327 providers, including `95` offerings whose `canonical_model_id` points to filtered `decision` models).
