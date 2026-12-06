# Add catalog search to the API, SDK, MCP and CLI

Issue: PROJ-362 · Plan: Native AI catalog, Phase 9 · Worker: Gemini `gemini-4-neon` high on agy2

## Objective

People and agents find a model the way they think about it: developer, then family, then model, and often with an effort ("sonnet high", "gpt sol xhigh", "opus 5.5"). This phase adds:

- one search endpoint that parses such queries and filters by capability, ordered by the organization's own use (D05);
- family and developer list endpoints with the family tree;
- SDK methods, MCP tools and CLI commands for all of them.

## Where you work

Only in `/root/wt/native-ai-catalog` (branch `feat/native-ai-catalog`, Phases 1–3 committed). Read `D04`, `D05` and `D08` in `plans/native-ai-catalog/decisions/`. Work in this order. After each step, run that step's check and add a line to your report, so a partial report is useful if your quota runs out.

## Facts you need (verified 2026-12-06)

**API module `apps/api/src/modules/ai-catalog/`**

- `ai-catalog.routes.ts`: GET routes under `/v1/organizations/:organizationId/ai-catalog/…` for `providers`, `harnesses`, `models`, `routes`, `organizations`, `harness-models`, `observations`, `provider-models`, `runtime-options` and `usage/:kind/:key`, with `…/:key` details and `POST resolve`. Read the file for the exact paths and the middleware order.
- `ai-catalog.schemas.ts`: `catalogListQuerySchema` (`q`, `provider`, `organization`, `family`, `lifecycle`, `status`, `kind`, `capability`, `harness`, `route`, `model`, `supportsReasoning`, `limit` max 200, `starting_after`).
- `ai-catalog.repository.ts`: `listModelsFiltered` (line 218) uses Prisma `contains` on `key`, `name` and family, with `capabilities` JSON-path filters and cursor pagination by `id`.
- Controller and service: `ai-catalog.controller.ts` and `ai-catalog.service.ts`. Serializers: `ai-catalog.serializers.ts` (`AiModelRow`).
- `AiModel.capabilities` holds flat booleans from Phase 2: `toolCall`, `reasoning`, `attachment`, `structuredOutput`, `temperature`, `inputText`, `inputImage`, `inputAudio`, `inputVideo`, `inputPdf`, `outputText`, `outputImage` and `outputAudio`. Check the exact key names in `apps/api/src/modules/ai-catalog/sources/models-dev.mapping.ts`.
- `AiModel.metadata.reasoningOptions` holds the upstream effort list. `AiModelAlias` rows hold aliases. `AiModelFamily` has `key`, `name`, `developerOrgKey` and `parentKey`.
- Efforts: `resolveCanonicalReasoningEffort` in `sdk/src/ai-execution-runtime.ts`.

**Organization usage, for ordering**

- `Execution` (`tenantId`, `canonicalModelKey`, `createdAt`) has an index `[tenantId, canonicalModelKey]`.
- Installed harnesses per organization: `AccountInstance` (`machineId`, `harnessKey`, `configLocation`) in `apps/api/prisma/schema/delivery.prisma` (around line 890). Check its tenant column.

**SDK, MCP and CLI**

- SDK: `sdk/src/resources/delivery.ts`, around lines 2550–2810, holds the `catalog` methods. `toAiCatalogQueryString` builds queries. Schemas are in `sdk/src/types.ts` (around line 4786) and `sdk/src/ai-runtime.ts`.
- MCP: `mcp/src/tool-definitions.ts` has `ai_catalog_model.list` (line 1659), `ai_catalog_model.get`, `ai_catalog_harness.list`, `ai_catalog_harness.get`, `ai_catalog_runtime_options.get` and `ai_catalog_attribution.resolve`. Handlers are in `mcp/src/handlers.ts`, schemas in `mcp/src/schemas.ts`, and tests in `mcp/src/handlers.delivery.test.ts`.
- CLI: `cli/src/operator/catalog.ts` has `CATALOG_USAGE` (lines 15–21: `models`, `model`, `harnesses`, `harness`, `runtime-options` and `attribution`) and `commandCatalog` (line 81).
- Internal sync: `GET /internal/ai-catalog/sync` from Phase 2, guarded by `requireInternalKeyOrCron`. Check how the CLI's other internal calls find the internal key (grep `INTERNAL` in `cli/src`).

## Steps

### Step 1. Query parsing

- Add `sdk/src/ai-catalog/search-query.ts`, exporting `parseCatalogQuery(q: string): { terms: string[]; effort: string | null; normalized: string }`.
  - Lower-case the query and split it on whitespace.
  - If the last token is a canonical effort (by `resolveCanonicalReasoningEffort`), it becomes `effort`.
  - In each remaining token, turn `.` and `_` into `-`. `normalized` is the remaining tokens joined with `-` (`opus 5.5` → `opus-5-5`).
- Export it as `@876/projects/ai-catalog/search-query`. Mirror how other subpaths are listed in `sdk/package.json` exports and `sdk/public-exports.json`.
- Tests:
  - `sonnet high` gives terms `['sonnet']` and effort `high`;
  - `gpt-6.2-sol xhigh` gives normalized `gpt-6-2-sol` and effort `xhigh`;
  - `max` alone gives effort `max` and no terms.
- Check: `npx vitest run sdk/src/ai-catalog/search-query.test.ts --maxWorkers=1`.

### Step 2. Search endpoint

`GET /v1/organizations/:organizationId/ai-catalog/search`, with query parameters:

- `q`;
- `developer` (organization key);
- `family` (family key, including descendants);
- `capability`, repeatable, from `tools`, `reasoning`, `image-input`, `open-weights` and `text-output`, which map to `toolCall`, `reasoning`, `inputImage`, `openWeights` (the column) and `outputText`;
- `lifecycle`;
- `harness` (models with a harness binding on that harness);
- `limit` (max 50, default 20);
- `starting_after`.

It returns `{ object: 'list', data: SearchResult[], has_more, effort }`. `SearchResult` contains:

- `model` (the serialized model, with `familyKey`, `familyName` and the developer's `name`);
- `familyPath` (array of `{ key, name }`, root first);
- `efforts` (from `metadata.reasoningOptions`, or `[]`);
- `matchedOn` (`'key' | 'name' | 'alias' | 'family' | 'developer'`);
- `usage30d` (this organization's execution count in 30 days);
- `installed` (whether one of the organization's installed harnesses has a binding for it);
- `deprecated` (a boolean).

**Matching.** Every term must match one of:

- the model `key` or `name`, compared with `.`/`_`/space as `-`;
- one of the model's aliases;
- the family key or name of the model or any of its ancestors;
- the developer key or name.

Also try `normalized` as a whole against the key, so `opus-5-5` finds `claude-opus-5-5`. Do the matching in SQL. One `$queryRaw` with a recursive CTE over families is acceptable; loading the whole catalog into memory is not. The catalog is about 1,000 models, but keep it bounded anyway.

**Order (D05).**

1. `usage30d` descending.
2. Then `installed` first.
3. Then a match-quality rank: exact key, then key prefix, then other matches.
4. Then `releasedAt` descending.
5. Deprecated and retired models last.

Cursor pagination encodes the sort tuple as an opaque base64 string, not an ID.

**Effort.** When `effort` is parsed and a model doesn't list it, the model still appears. `efforts` shows what it supports, and the response-level `effort` echoes the parsed value. Never hide a model because of effort.

Check: service tests with mocked repository rows, covering parsing → filters → order; a route test for the validation errors.

### Step 3. Families and developers

- `GET …/ai-catalog/families?developer=&parent=` returns `{ object: 'list', data: [{ key, name, developerOrgKey, parentKey, modelCount, childCount }] }`.
- `GET …/ai-catalog/families/:key` returns the family, its ancestors (`path`), its children and its models (first 100, ordered as in search).
- `GET …/ai-catalog/developers` returns organizations that have at least one model as developer: `[{ key, name, logoKey, modelCount, familyCount }]`, ordered by this organization's 30-day usage, then name.
- `GET …/ai-catalog/developers/:key` returns the developer with its top-level families (the tree, two levels) and its providers.
- Remove `family: { contains }` from `listModelsFiltered` (search replaces it). Keep the list endpoint for exact filters.
- Check: service tests.

### Step 4. SDK

- In `sdk/src/resources/delivery.ts` under `catalog`, add `search(organizationId, query)`, `families(organizationId, query)`, `family(organizationId, key)`, `developers(organizationId, query)` and `developer(organizationId, key)`.
- Add the response schemas to `sdk/src/types.ts` next to `aiModelSchema`.
- Check: `pnpm --filter @876/projects typecheck`, plus SDK resource tests for the request paths.

### Step 5. MCP

- Add the tools `ai_catalog.search` (input `{ q?, developer?, family?, capabilities?, harness?, limit? }`), `ai_catalog_family.list`, `ai_catalog_family.get`, `ai_catalog_developer.list` and `ai_catalog_developer.get`.
- Descriptions say what each returns. For example, search: "Search AI models by developer, family, model name or alias, with an optional trailing effort (for example \"sonnet high\"). Returns models ordered by this organization's use, with their supported efforts."
- Update `ai_catalog_model.list`'s description so it doesn't promise family text search.
- Check: `pnpm --dir mcp typecheck`; add tests in `mcp/src/handlers.delivery.test.ts` following the existing catalog tool tests.

### Step 6. CLI

- In `cli/src/operator/catalog.ts`, add:
  - `eight76 catalog search <query…> [--developer <key>] [--family <key>] [--capability <c>…] [--harness <h>] [--limit <n>] [--json]`;
  - `eight76 catalog families [--developer <key>] [--json]` and `eight76 catalog family <key> [--json]`;
  - `eight76 catalog developers [--json]`;
  - `eight76 catalog sync [--json]`, which calls `GET /internal/ai-catalog/sync` with the internal key the CLI already uses for internal routes. If it has none, print "catalog sync needs the internal key (PROJECTS_INTERNAL_KEY)" and exit 1.
- Table output columns:
  - search: `Model`, `Developer`, `Family`, `Efforts`, `Used 30d`, `Installed`;
  - families: an indented tree.
- Update `CATALOG_USAGE` and the top-level usage line if it lists catalog subcommands.
- Check: `pnpm --dir cli typecheck`, plus CLI tests for argument parsing and table rendering, following the existing catalog command tests (grep `commandCatalog` in `cli/src/**/*.test.ts`).

## Constraints

- Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`. Never connect to a real database. Don't run `*-db` or integration test configs.
- No Prisma schema changes and no migrations.
- Don't edit `apps/api/src/modules/ai-catalog/sources/**`, `ai-catalog.{resolver,attribution,reconciliation,seed}.ts`, `apps/api/src/modules/delivery/**`, `cli/src/daemon/**` or `src/**` (web).
- Pre-launch: no compatibility aliases, re-exports or version fields.
- Heavy commands only through `eight76 heavy --class check -- <command>`; vitest by path with `--maxWorkers=1`.
- Don't commit, push, switch branches, stash or reset.

## Out of scope

Web pages, picker and hover card (Phase 10). Admin endpoints (Phase 13). Fuzzy "did you mean" suggestions.

## Verification

Run and report each with its real output:

- `pnpm --filter @876/projects typecheck`, `pnpm --filter @876/projects-api typecheck`, `pnpm --dir mcp typecheck`, `pnpm --dir cli typecheck`
- `npx vitest run sdk/src/ai-catalog apps/api/src/modules/ai-catalog mcp/src/handlers.delivery cli/src/operator --maxWorkers=1` (by package, with matching paths)

## Deliverables

Write `plans/native-ai-catalog/reports/09-catalog-search.md`: Summary, one line per step with its check result, Changed files, an example search request and response for `sonnet high`, Verification table, Deviations, Known limitations.
