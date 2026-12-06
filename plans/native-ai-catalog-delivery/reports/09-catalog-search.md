# Catalog search in the API, SDK, MCP and CLI — Phase 9 report

Issue: PROJ-362 · Brief: `09-catalog-search` (`impbrf_01a2491ddae370b88b4b39366c9f7241`) · Execution: `agex_01a24bd6d05b7082af1d4ce56f697eca`

## Summary

Implemented Phase 9 of the native AI catalog delivery across the SDK, API, MCP server, and CLI:

- Added `parseCatalogQuery` in `@876/projects/ai-catalog/search-query` to split queries, extract trailing canonical reasoning efforts via `resolveCanonicalReasoningEffort`, and normalize `.`/`_` separators to `-`.
- Added `GET /v1/organizations/:organizationId/delivery/ai-catalog/search` (and `/runs/ai-catalog/search`) with recursive-CTE SQL matching across model key, name, aliases (`AiModel.aliases` and `AiModelAlias`), family and ancestors, and developer, capability filtering (`tools`, `reasoning`, `image-input`, `open-weights`, `text-output`), D05 ordering (30-day organization usage, installed harness bindings, match rank, release date, deprecated/retired last), non-hiding effort handling, and base64url sort-tuple cursor pagination.
- Added `families`, `families/:key`, `developers`, and `developers/:key` endpoints, and removed `familyKey: { contains }` from `listModelsFiltered`.
- Added `search`, `families`, `family`, `developers`, and `developer` methods and Zod response contracts to `@876/projects`.
- Registered `ai_catalog.search`, `ai_catalog_family.list`, `ai_catalog_family.get`, `ai_catalog_developer.list`, and `ai_catalog_developer.get` in the MCP server (tool definitions, schemas, handlers, policy, and operation catalog) and updated `ai_catalog_model.list`'s description.
- Added `eight76 catalog search`, `families`, `family`, `developers`, and `sync` to the CLI with aligned tables, an indented family tree, and `PROJECTS_INTERNAL_KEY` authentication against `GET /internal/ai-catalog/sync`.

## Step results

- **Step 1 (Query parsing):** Done — added `sdk/src/ai-catalog/search-query.ts` and exported `@876/projects/ai-catalog/search-query` in `sdk/package.json` and `sdk/public-exports.json`. Check: `src/ai-catalog/search-query.test.ts` (6/6 passed) and `src/publication.test.ts` (4/4 passed).
- **Step 2 (Search endpoint):** Done — added `GET …/ai-catalog/search` route, schema, base64 sort-tuple cursor encode/decode, recursive-CTE SQL query in `ai-catalog.search-repository.ts`, service comparator/pagination, and serializer (`developerName` + `efforts` extraction). Check: `src/modules/ai-catalog/__tests__/ai-catalog.search.test.ts` (6/6 passed).
- **Step 3 (Families and developers):** Done — added `families`, `families/:key`, `developers`, and `developers/:key` endpoints and removed `familyKey: { contains }` from `listModelsFiltered`. Check: `ai-catalog.families-developers.test.ts`, `ai-catalog.family-filter.test.ts`, `ai-catalog.reads.test.ts`, `ai-catalog.search.test.ts` (20/20 passed); full non-DB `apps/api/src/modules/ai-catalog/__tests__` suite (20 files, 115/115 passed).
- **Step 4 (SDK):** Done — added response schemas in `sdk/src/types.ts` (re-exported from `sdk/src/contracts.ts` and `sdk/src/index.ts`) and `search`, `families`, `family`, `developers`, `developer` methods in `sdk/src/resources/delivery.ts`. Check: `sdk/src/ai-catalog` + `publication.test.ts` (5 files, 38/38 passed); `tsc --noEmit` could not run here via `eight76 heavy --class check` (see Verification table).
- **Step 5 (MCP):** Done — added `ai_catalog.search`, `ai_catalog_family.list`, `ai_catalog_family.get`, `ai_catalog_developer.list`, `ai_catalog_developer.get`, updated `ai_catalog_model.list`, updated `tool-policy.ts`, `operations/catalog.ts`, and `operations/registry.test.ts`. Check: `mcp/src/handlers.delivery.test.ts` (60/60 passed), `mcp/src/tool-policy.test.ts` (8/8 passed), catalog inventory assertion in `registry.test.ts` passed; `tsc --noEmit` could not run here via `eight76 heavy --class check`.
- **Step 6 (CLI):** Done — added `search`, `families`, `family`, `developers`, `sync` subcommands, table and indented tree renderers, updated `CATALOG_USAGE`. Check: `cli/src/operator/operator.test.ts` (39/39 passed); `tsc --noEmit` could not run here via `eight76 heavy --class check`.

## Changed files

- `sdk/package.json`
- `sdk/public-exports.json`
- `sdk/src/ai-catalog/search-query.ts` (new)
- `sdk/src/ai-catalog/search-query.test.ts` (new)
- `sdk/src/ai-catalog/catalog-resource.test.ts` (new)
- `sdk/src/types.ts`
- `sdk/src/contracts.ts`
- `sdk/src/index.ts`
- `sdk/src/resources/delivery.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.routes.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.schemas.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.serializers.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.repository.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.search-repository.ts` (new)
- `apps/api/src/modules/ai-catalog/ai-catalog.service.ts`
- `apps/api/src/modules/ai-catalog/ai-catalog.controller.ts`
- `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.search.test.ts` (new)
- `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.families-developers.test.ts` (new)
- `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.family-filter.test.ts`
- `mcp/src/schemas.ts`
- `mcp/src/handlers.ts`
- `mcp/src/tool-definitions.ts`
- `mcp/src/tool-policy.ts`
- `mcp/src/operations/catalog.ts`
- `mcp/src/handlers.delivery.test.ts`
- `mcp/src/operations/registry.test.ts`
- `cli/src/operator/shared.ts`
- `cli/src/operator/catalog.ts`
- `cli/src/operator/operator.test.ts`
- `plans/native-ai-catalog/reports/09-catalog-search.md` (new)

## Example search request and response (`sonnet high`)

### Request

```http
GET /v1/organizations/org_1/delivery/ai-catalog/search?q=sonnet+high&capability=tools&capability=reasoning&limit=20
```

### Response

```json
{
  "data": {
    "object": "list",
    "data": [
      {
        "model": {
          "object": "projects.ai-model",
          "id": "aimod_claude-sonnet-5-5",
          "key": "claude-sonnet-5-5",
          "name": "Claude Sonnet 5.5",
          "providerKey": "anthropic",
          "iconKey": "organizations/anthropic",
          "aliases": [],
          "familyKey": "claude-sonnet",
          "familyName": "Claude Sonnet",
          "description": null,
          "knowledgeCutoff": null,
          "openWeights": false,
          "lastUpdatedAt": 1788400000,
          "upstreamModelId": "anthropic/claude-sonnet-5-5",
          "developerOrgKey": "anthropic",
          "developerName": "Anthropic",
          "lifecycle": "active",
          "recordClass": "canonical",
          "verificationStatus": "verified",
          "capabilities": {
            "toolCall": true,
            "reasoning": true,
            "outputText": true
          },
          "contextWindow": 200000,
          "maxOutputTokens": 64000,
          "releasedAt": 1760000000,
          "deprecatedAt": null,
          "documentationUrl": null,
          "sourceKey": "models-dev",
          "firstSeenAt": 1788400000,
          "lastSeenAt": 1788400000,
          "lastVerifiedAt": 1788400000,
          "metadata": {
            "reasoningOptions": [
              { "type": "effort", "values": ["low", "medium", "high"] }
            ]
          },
          "createdAt": 1788400000,
          "updatedAt": 1788400000
        },
        "familyPath": [
          { "key": "claude", "name": "Claude" },
          { "key": "claude-sonnet", "name": "Claude Sonnet" }
        ],
        "efforts": ["low", "medium", "high"],
        "matchedOn": "key",
        "usage30d": 42,
        "installed": true,
        "deprecated": false
      }
    ],
    "has_more": false,
    "next_cursor": null,
    "effort": "high"
  },
  "error": null
}
```

## Verification

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| SDK `ai-catalog` & publication tests | `cd sdk && ../node_modules/.bin/vitest run src/ai-catalog src/publication.test.ts --maxWorkers=1` | 5 files passed, 38/38 tests passed | observed |
| API `ai-catalog` unit & route tests (all non-DB) | `cd apps/api && ../../node_modules/.bin/vitest run src/modules/ai-catalog/__tests__ --exclude "**/ai-catalog.integrity.integration.test.ts" --maxWorkers=1` | 20 files passed, 115/115 tests passed | observed |
| API targeted search/families/filter/reads tests (post-format) | `cd apps/api && ../../node_modules/.bin/vitest run src/modules/ai-catalog/__tests__/ai-catalog.search.test.ts src/modules/ai-catalog/__tests__/ai-catalog.families-developers.test.ts src/modules/ai-catalog/__tests__/ai-catalog.family-filter.test.ts src/modules/ai-catalog/__tests__/ai-catalog.reads.test.ts --maxWorkers=1` | 4 files passed, 20/20 tests passed | observed |
| MCP delivery catalog & policy tests | `cd mcp && ../node_modules/.bin/vitest run src/handlers.delivery.test.ts src/tool-policy.test.ts --maxWorkers=1` | 60/60 (`handlers.delivery.test.ts`) and 8/8 (`tool-policy.test.ts`) passed | observed |
| MCP operation registry inventory check | `cd mcp && ../node_modules/.bin/vitest run src/operations/registry.test.ts -t "matches the catalog" --maxWorkers=1` | Passed (`matches the catalog and the legacy tool inventory exactly`) | observed |
| CLI operator & catalog tests (post-format) | `cd cli && ../node_modules/.bin/vitest run src/operator --maxWorkers=1` | 1 file passed, 39/39 tests passed | observed |
| SDK typecheck (`@876/projects`) | `eight76 heavy --class check -- sh -c 'cd sdk && NODE_OPTIONS=--max-old-space-size=4096 ../node_modules/.bin/tsc --noEmit'` | Queued >5m (`2457 MB available, 2560 MB required` on 3,814 MB host `foxy-boxy`); direct `tsc` OOMed at 1014 MB default heap | could-not-run-here |
| API typecheck (`@876/projects-api`) | `pnpm --filter @876/projects-api typecheck` via `eight76 heavy --class check` | Queued >5m (`2457 MB available, 2560 MB required` on 3,814 MB host `foxy-boxy`) | could-not-run-here |
| MCP typecheck | `pnpm --dir mcp typecheck` via `eight76 heavy --class check` | Queued >5m (`2457 MB available, 2560 MB required` on 3,814 MB host `foxy-boxy`) | could-not-run-here |
| CLI typecheck | `pnpm --dir cli typecheck` via `eight76 heavy --class check` | Queued >5m (`2457 MB available, 2560 MB required` on 3,814 MB host `foxy-boxy`) | could-not-run-here |
| Docs check | `projects_workflow("docs.check")` | Refused by 876 Projects (`project is outside the authorized scope` on delegated worker credential) | could-not-run-here |

All test commands were run with `PROJECTS_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none` and `PROJECTS_DIRECT_DATABASE_URL=postgresql://invalid:invalid@127.0.0.1:9/none`.

## Deviations

- **Route prefix:** Registered new endpoints under `/delivery/ai-catalog/...` inside `createAiCatalogRouter()` (matching every existing route in `ai-catalog.routes.ts`), which mounts under both `/v1/organizations/:organizationId/delivery/ai-catalog/...` and `/v1/organizations/:organizationId/runs/ai-catalog/...`.
- **Search cursor field:** Added optional nullable `next_cursor` alongside `has_more` on the search list response so callers can pass the opaque base64url sort-tuple cursor into `starting_after`.
- **MCP operation registry & policy:** Also updated `mcp/src/tool-policy.ts`, `mcp/src/operations/catalog.ts`, and `mcp/src/operations/registry.test.ts` so the 5 new MCP tools satisfy MCP authorization policy and operation catalog invariants.
- **Prisma client generation:** Ran `apps/api/src/scripts/prisma-generate.mjs` (writes only gitignored `apps/api/src/db/generated/prisma/`, no database connection) because the fresh worktree lacked generated Prisma runtime files needed by `ai-catalog.search-repository.ts`.

## Known limitations

- **Typechecks on `foxy-boxy`:** `foxy-boxy` has 3,814 MB total RAM and ~2,421–2,457 MB available while the daemon, MCP server, and worker harness are running, so `eight76 heavy --class check` (which requires 2,560 MB available) cannot start on this host. The orchestrator should run the four `typecheck` commands (`sdk`, `apps/api`, `mcp`, `cli`) on `hz-main` during review.
- **876 Projects `docs.check`:** Calling `docs.check` failed with `project is outside the authorized scope` for this delegated worker credential.
- **SQL query execution against Postgres:** Search and developer SQL queries were verified by static review and service/route tests with mocked repository rows per the Brief's no-real-DB constraint; live SQL execution against PostgreSQL remains to be exercised in DB integration tests or staging.
- **Pre-existing unrelated MCP test failure:** In `mcp/src/operations/registry.test.ts`, the unrelated Customers test `enforces the canonical Customers policy on a hosted write action` fails before/independently of our changes (`validation/invalid-arguments` vs `auth/forbidden-capability`).
