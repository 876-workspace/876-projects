# Phase 3 report: Match observations, add OpenRouter and split efforts out of model names

Issue: PROJ-357 · Plan: Native AI catalog, Phase 3 · Brief: `03-matching-openrouter-and-effort-names` (`impbrf_01a2491dd4977497aa08c06b497a71cd`) · Date: 2026-12-06

## Summary

Implemented all seven requirements for Phase 3:

1. **Effort inside model names (D08):** `resolveCatalogModel` extracts `impliedEffort` from `AiHarnessModel.impliedOptions.effort` on direct bindings and splits canonical `-<effort>` suffixes (via `resolveCanonicalReasoningEffort`) on harnesses with `AiHarness.effortInModelId === true` after external-ref lookup and before observation recording. Observations are only recorded (under the full raw identifier) when the base identifier also fails to resolve.
2. **Attribution with implied effort:** `attributeExecutionRuntime` applies `resolved.impliedEffort` as `reasoningEffort` and `reasoningCanonical` when both `reasoningEffort` and `rawReasoningEffort` are empty, recording `{ semanticKey: 'reasoning.effort', source: 'model-identifier', reportedBy: 'projects' }` in `runtimeConfiguration.options` (`'model-identifier'` added to `OPTION_SOURCES` in `sdk/src/ai-runtime.ts`). Reported efforts always win.
3. **Backfill completeness (D07):** `reconcileObservation` backfills `reasoningCanonical` (and `reasoningEffort` when null) from the implied effort on `effortInModelId` harnesses (or implied bindings) without overwriting existing reported reasoning values, preserves all tenant/harness/route/`canonicalModelKey: null` guards, and returns `{ observation, executionsUpdated }`.
4. **Paginated reconciliation after every sync:** Added `reconcileAllExactObservations()` in `ai-catalog.reconciliation.ts` returning `{ examined, resolved, executionsUpdated }` and wired it at the end of `syncModelsDevCatalog`, `syncOpenRouterCatalog`, and `syncBootstrapAiCatalog`. `GET /internal/ai-catalog/sync` now runs OpenRouter after models.dev and returns combined `reconciliation` totals alongside `runs`.
5. **OpenRouter source:** Added `sources/openrouter.ts`, `sources/openrouter.mapping.ts`, and `sources/openrouter.sync.ts` (source row `{ key: 'openrouter', name: 'OpenRouter', type: 'aggregator', priority: 650 }`), unauthenticated 30 s guarded fetch with `contentHash` change detection, skipping `~` and `:batch`, aliasing `:free` as provider-scoped `AiProviderModel` bindings, 4-step resolution (`AiProviderModel` -> `openrouter` external ref by `id`/`canonical_slug` -> `huggingface` external ref -> normalized bare key with mapped developer), new-model creation with raw `pricing` in `AiProviderModel.metadata.pricing`, and CLI `--source=openrouter|all` + `--file` support in `sync-ai-catalog.ts`.
6. **Hugging Face source key:** Standardized `ai-catalog.discovery.ts` and `ai-catalog.enrichment.ts` on `sourceKey: 'huggingface'` (priority 600), ensuring the `AiCatalogSource` row and upserting `AiCatalogExternalRef` rows on matched models during `--enrich` (lookup-only; never on the hourly sync route).
7. **Reviewer family rule:** Added single-query `findModelFamilyAncestors` (walking `AiModelFamily.parentKey` up to 5 levels) in `ai-catalog.repository.ts`, exported it from `ai-catalog/index.ts`, and updated `familyMatches` / `reviewerSatisfies` + added `reviewerSatisfiesWithCatalog` in `delivery.execution-policy.ts` with prefix fallback when a family row is missing.

## Changes

- **Effort extraction & resolver (`sdk/src/ai-runtime.ts`, `ai-catalog.effort.ts`, `ai-catalog.resolver.ts`, `ai-catalog.attribution.ts`):**
  - Added `'model-identifier'` to `OPTION_SOURCES` in `sdk/src/ai-runtime.ts`.
  - Added `splitEffortSuffix` and `extractImpliedEffort` in `ai-catalog.effort.ts` (using `resolveCanonicalReasoningEffort`).
  - Added `impliedEffort: string | null` to `ResolvedCatalogModel`; extracted steps 2–5 into `resolveCoreLookup`; added post-external-ref effort-splitting step gated on `harness?.effortInModelId`.
  - Wired `impliedEffort` fallback into `attributeExecutionRuntime` with `source: 'model-identifier'` in `runtimeConfiguration.options`.
- **Observation backfill & sync reconciliation (`ai-catalog.observation-repository.ts`, `ai-catalog.service.ts`, `ai-catalog.reconciliation.ts`, `ai-catalog.seed.ts`, `sources/models-dev.sync.ts`):**
  - Extended `reconcileObservation` to compute implied effort on `effortInModelId` harnesses (or implied bindings), backfill `reasoningCanonical` (and `reasoningEffort` when null) via disjoint `updateMany` calls inside the transaction without overwriting existing reported reasoning, and return `{ observation, executionsUpdated }`.
  - Updated `ai-catalog.service.ts` to read `result.observation`.
  - Added `ExactReconciliationTotals`, `ExactReconciliationPage`, and `reconcileAllExactObservations` in `ai-catalog.reconciliation.ts`.
  - Wired `reconcileAllExactObservations` into `ai-catalog.seed.ts`, `models-dev.sync.ts`, and `openrouter.sync.ts`, and added `reconciliation: ExactReconciliationTotals` to sync summaries.
- **OpenRouter source & sync (`sources/openrouter.ts`, `sources/openrouter.mapping.ts`, `sources/openrouter.sync.ts`, `ai-catalog.internal-routes.ts`, `scripts/sync-ai-catalog.ts`):**
  - Implemented guarded fetch (`30s` timeout, unauthenticated) and defensive Zod parsing in `sources/openrouter.ts`.
  - Implemented `OPENROUTER_AUTHOR_TO_LAB`, skipping (`~`, `:batch`), `:free` provider-scoped `AiProviderModel` aliasing, 4-step resolution, D03 collision prefixing, capabilities/reasoningOptions mapping, and raw `pricing` preservation in `sources/openrouter.mapping.ts`.
  - Implemented `syncOpenRouterCatalog` with `contentHash` not-modified handling, precedence-safe `AiProviderModel` merging (never mutating resolved `AiModel` rows or higher-priority `models-dev` rows), and `reconcileAllExactObservations()` in `sources/openrouter.sync.ts`.
  - Updated `GET /internal/ai-catalog/sync` to run OpenRouter after models.dev and return combined `reconciliation` totals.
  - Updated `sync-ai-catalog.ts` to support `--source=openrouter` (with `--file`) and run OpenRouter after models.dev on `--source=all`.
- **Hugging Face source key (`ai-catalog.discovery.ts`, `ai-catalog.enrichment.ts`):**
  - Exported `HUGGINGFACE_SOURCE_KEY = 'huggingface'`, `HUGGINGFACE_SOURCE` (`priority: 600`), and `huggingFaceExternalUrl`.
  - Added `ensureHuggingFaceCatalogSource` and `recordHuggingFaceExternalRef`, and wired `enrichModelObservations` to ensure the `huggingface` source row and upsert `AiCatalogExternalRef` rows with `sourceKey: 'huggingface'` when HF discovery matches a model.
- **Reviewer family rule (`ai-catalog.repository.ts`, `ai-catalog/index.ts`, `delivery.execution-policy.ts`):**
  - Added `findModelFamilyAncestors(familyKey)` performing one `aiModelFamily.findMany({ select: { key: true, parentKey: true } })` query and walking `parentKey` up to 5 levels with cycle protection; exported from `ai-catalog/index.ts`.
  - Exported `familyMatches(pattern, family, ancestors)` and `reviewerSatisfiesWithCatalog(...)`, updated `reviewerSatisfies` to accept optional `familyAncestors`, and kept prefix fallback when `ancestors` is `null`.
- **Tests:** Added/updated unit tests covering resolver effort splitting, implied bindings, attribution precedence, backfill reasoning columns, paginated reconciliation, OpenRouter mapping & sync, Hugging Face enrichment source/ref writes, internal sync route ordering/totals, `findModelFamilyAncestors`, and `familyMatches` / `reviewerSatisfiesWithCatalog`.

## Changed files

- `sdk/src/ai-runtime.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.effort.ts` (new)
- `apps/api/src/modules/ai-catalog/ai-catalog.resolver.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.attribution.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.observation-repository.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.reconciliation.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.repository.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.service.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.seed.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.discovery.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.enrichment.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.internal-routes.ts`
- `apps/api/src/modules/ai-catalog/index.ts`
- `apps/api/src/modules/ai-catalog/sources/models-dev.sync.ts`
- `apps/api/src/modules/ai-catalog/sources/models-dev.mapping.ts` (1-line import fix for sibling worker's `@876/projects/shared/ai-branding` -> `@876/projects/shared/ai-branding/index`; see Deviations)
- `apps/api/src/modules/ai-catalog/sources/openrouter.ts` (new)
- `apps/api/src/modules/ai-catalog/sources/openrouter.mapping.ts` (new)
- `apps/api/src/modules/ai-catalog/sources/openrouter.sync.ts` (new)
- `apps/api/src/modules/delivery/delivery.execution-policy.ts`
- `apps/api/src/scripts/sync-ai-catalog.ts`
- `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.resolver.test.ts`
- `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.reconciliation.test.ts` (new)
- `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.enrichment.test.ts`
- `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.internal-routes.test.ts`
- `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.family-ancestors.test.ts` (new)
- `apps/api/src/modules/ai-catalog/__tests__/models-dev.sync.test.ts`
- `apps/api/src/modules/ai-catalog/__tests__/openrouter.mapping.test.ts` (new)
- `apps/api/src/modules/ai-catalog/__tests__/openrouter.sync.test.ts` (new)
- `apps/api/src/modules/delivery/__tests__/delivery.execution-policy.test.ts`

## Verification

All commands ran with `PROJECTS_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none` and `PROJECTS_DIRECT_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none`.

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| SDK typecheck | `NODE_OPTIONS="--max-old-space-size=4096" eight76 heavy --class check -- pnpm --config.verify-deps-before-run=false --filter @876/projects typecheck` | Exited 0 (`tsc --noEmit` clean) | observed |
| API typecheck | `NODE_OPTIONS="--max-old-space-size=3584" eight76 heavy --class check -- pnpm --config.verify-deps-before-run=false --filter @876/projects-api typecheck` (also attempted at 3072 MB and 4096 MB) | V8 heap OOM at 3072 MB (exit 134); Linux OOM-killed at 3584 MB and 4096 MB (exit 137) on this 7.7 GB RAM host (~3.5 GB available RAM, 0 MB free swap) | could-not-run-here |
| Unit tests (`ai-catalog` + `delivery.execution-policy` + `delivery.execution-policy-service`) | `eight76 heavy --class check -- pnpm --config.verify-deps-before-run=false --dir apps/api exec vitest run src/modules/ai-catalog src/modules/delivery/__tests__/delivery.execution-policy.test.ts src/modules/delivery/__tests__/delivery.execution-policy-service.test.ts --maxWorkers=1` | Exited 0: `20 passed \| 1 skipped (21)` files (`165 passed \| 16 skipped (181)` tests; the 1 skipped file is `ai-catalog.integrity.integration.test.ts`, gated on `PROJECTS_DELIVERY_DB_TESTS=1`), `44.57s` | observed |
| ESLint on Phase 3 changed API files | `cd apps/api && ./node_modules/.bin/eslint --config eslint.config.mjs <27 Phase 3 changed/added TS files>` | Exited 0, 0 errors, 0 warnings | observed |
| Prettier on Phase 3 changed files | `./node_modules/.bin/prettier --write <28 Phase 3 changed/added TS files>` | Exited 0, formatted cleanly before final test run | observed |
| OpenRouter dry run (empty catalog) | `pnpm --config.verify-deps-before-run=false --filter @876/projects-api ai-catalog:sync --source=openrouter --file <downloaded openrouter-models.json>` | Exited 0 (`succeeded`, `origin=inline`, `44ms`), 0 conflicts, 0 failures; see counts below | observed |
| OpenRouter in-memory mapping vs bundled `models.dev` snapshot | `tsx -C react-server -C projects-source` mapping `openrouter-models.json` against `loadModelsDevSnapshot()` | Exited 0: 300 resolved (288 providerModel + 12 normalizedKey), 37 created, 0 conflicts; see counts below | observed |

## OpenRouter dry-run counts

Downloaded live from `https://openrouter.ai/api/v1/models` on `2026-12-06` (`464` total entries).

### Against empty catalog (`ai-catalog:sync --source=openrouter --file ...`)

- **Status:** `succeeded` (`origin=inline`, `44ms`)
- **Resolved by step:**
  - `byProviderModel`: `0`
  - `byExternalRef`: `0`
  - `byHuggingFace`: `0`
  - `byNormalizedKey`: `0`
- **Created (`AiModel`):** `337`
- **Skipped:**
  - `~` rolling aliases (`rollingAlias`): `26` (includes `~recursive/flint-latest:free`)
  - `:batch` variants (`batchVariant`): `90`
  - `:free` variants aliased onto base model (`freeVariantAliased`): `7`
  - `:free` variants without base model (`freeVariantUnmatched`): `4`
- **Accounted total:** `337 + 26 + 90 + 7 + 4 = 464`
- **Entity counts:** `53` organizations created, `53` providers created, `337` models created, `337` external refs created, `344` provider models created (`337` regular + `7` `:free` aliases), `0` conflicts, `0` failures.

### Against bundled `models.dev` snapshot (in-memory verification, no DB)

- **Resolved by step:**
  - `byProviderModel`: `288`
  - `byExternalRef`: `0`
  - `byHuggingFace`: `0`
  - `byNormalizedKey`: `12`
- **Created (`AiModel`):** `37` (models present on OpenRouter before `models.dev`)
- **Skipped:** `26` rolling aliases, `90` `:batch` variants, `8` `:free` aliased, `3` `:free` unmatched
- **New organizations created:** `5` (`kt`, `openrouter`, `scaledown`, `stealth`, `typesafe`) — zero duplicate lab organizations
- **Conflicts:** `0`

## Verified `OPENROUTER_AUTHOR_TO_LAB` table

Every non-identical author prefix in `https://openrouter.ai/api/v1/models` was cross-checked against the `canonical_model_id` prefixes of `models.dev`'s `openrouter` provider and the 91 lab keys in `apps/api/src/modules/ai-catalog/sources/models-dev.snapshot.json.gz`:

| OpenRouter author | `models.dev` lab key | Verification basis |
| --- | --- | --- |
| `bytedance` | `bytedance-seed` | `bytedance/ui-tars-1.5-7b` -> `bytedance-seed/...` |
| `elorian` | `elorian-labs` | `elorian/glimpse` -> `elorian-labs/...` |
| `ibm-granite` | `ibm` | `ibm-granite/granite-4.2-8b` -> `ibm/...` |
| `meta-llama` | `meta` | `meta-llama/llama-4-maverick`, `llama-4-scout`, `llama-guard-4-12b` -> `meta/...` |
| `mistralai` | `mistral` | `mistralai/mistral-large-4-0`, `mistral-medium-3-5`, `pixtral-large-2502` -> `mistral/...` |
| `qwen` | `alibaba` | `qwen/qwen4-35b-a3b`, `qwen/qwen4-max`, etc. -> `alibaba/...` |
| `x-ai` | `xai` | `x-ai/grok-4.7`, `x-ai/grok-4.6`, etc. -> `xai/...` |
| `z-ai` | `zhipuai` | `z-ai/glm-5.4`, `z-ai/glm-5.3-prime`, etc. -> `zhipuai/...` (`zai` is a provider key, not a lab key in `models.dev`) |

Remaining OpenRouter authors not in `models.dev` (`kt`, `openrouter`, `scaledown`, `stealth`, `typesafe`) create `AiOrganization` rows with `sourceKey: 'openrouter'` when they produce new models.

## Deviations

1. **`z-ai` mapped to `zhipuai` (not `zai`) and 4 additional verified author mappings:** The brief listed `z-ai -> zai` as an example and instructed verifying each mapping against the lab keys `models.dev` uses after Phase 2. Inspection of `models-dev.snapshot.json.gz` confirmed `models.dev` uses lab `zhipuai` (while `zai` is a provider key), and also verified `bytedance -> bytedance-seed`, `elorian -> elorian-labs`, `ibm-granite -> ibm`, and `qwen -> alibaba`.
2. **1-line import fix in sibling-modified `models-dev.mapping.ts`:** A concurrent worker (Brief 11a) had edited `apps/api/src/modules/ai-catalog/sources/models-dev.mapping.ts` to import `AI_BRAND_MANIFEST` from `'@876/projects/shared/ai-branding'`, which failed module resolution in Vitest/Node because `@876/projects`'s `"./shared/*"` export requires the `/index` subpath (`'@876/projects/shared/ai-branding/index'`). Fixed that single import line to unblock all `models-dev`, `openrouter`, and `execution-policy` tests.
3. **`delivery.execution-policy-service.ts` left untouched per file-scope constraint:** The brief constraint specifies editing only `delivery.execution-policy.ts` under `apps/api/src/modules/delivery/`. `reviewerSatisfies` keeps its synchronous signature with an optional `familyAncestors` parameter (and hyphen-delimited prefix fallback when `ancestors` is null), while `reviewerSatisfiesWithCatalog` loads ancestors in one query via `findModelFamilyAncestors` exported from `ai-catalog/index.ts`.

## Known limitations

- **Full `apps/api` typecheck OOM on this host:** `pnpm --filter @876/projects-api typecheck` could not complete on this 7.7 GB RAM machine (~3.5 GB available, 0 MB free swap), matching Phase 2's host memory observation; run on a machine with >= 6 GB available RAM (or CI) to verify full API typecheck. `@876/projects` typecheck passed cleanly, ESLint passed with 0 errors across all 27 API files, and all 165 unit tests passed.
- **Acceptance service wiring follow-up:** `apps/api/src/modules/delivery/delivery.execution-policy-service.ts` (`checkAcceptance`, line 420) still calls synchronous `reviewerSatisfies(evaluation.reviewers, execution, reviewer)` (which now gets the hyphen-delimited prefix fallback). Updating that line to `await reviewerSatisfiesWithCatalog(evaluation.reviewers, execution, reviewer)` (out of scope for Phase 3 due to the `apps/api/src/modules/delivery/` constraint) will enable DB-backed `AiModelFamily` ancestor lookups during live acceptance checks.
- **Docs check:** `projects_context` reported no predicted docs requirements for these scope paths; calling `docs.check` with `project: "PROJ"` was refused by the delegated credential (`project is outside the authorized scope`), and full Native AI Catalog documentation is scheduled in Phase 14 (`plans/native-ai-catalog/briefs/14-documentation.md`).
