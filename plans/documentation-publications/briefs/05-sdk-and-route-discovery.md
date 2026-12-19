# SDK and HTTP route discovery from source

Issue: PROJ-963 · Plan: Developer documentation publications and source discovery, Phase 5 · Worker: Claude Duet (Opus 5.5)
Decisions: D05, D06, D07

## Objective

Discovery adapters read SDK packages and HTTP APIs from source on the agent's machine and post contract entities. Storage, Billing and Projects stop showing zero entities.

## Where you work

Repository `raheemja/876-projects`. Create branch `feat/docs-discovery` from `origin/feat/docs-contract-entities` (the previous phase's branch, so you build on its code). Commit, push and open one pull request from `feat/docs-discovery` into `feature/documentation-publications`. Follow the Duet working rules in `plans/documentation-publications/runbook.md`. Edit `mcp/src/docs-collectors.ts` (or new files beside it under `mcp/src/discovery/`), `sdk/src/types/docs-collectors.ts`, `sdk/src/software-catalog.ts`, `apps/api/src/modules/docs/docs.collectors*.ts`, `apps/api/src/modules/software/` for the entity upsert call, MCP and CLI wiring for `docs.init` and `docs.check`, and tests with fixtures under `mcp/src/discovery/__fixtures__/`.

## Current code

- Collectors (`mcp/src/docs-collectors.ts`): `collectOpenApi` (line 248), `collectTypedoc` (line 810, needs a prebuilt TypeDoc JSON), `collectErrorRegistry` (77), `collectSchema` (1162), `collectStatistics`, `collectMcpTools`. `collectDocsSnapshot` (1378) reads one file, runs one collector, redacts with `redactContract` and bounds to `MAX_DOCS_SNAPSHOT_BYTES`. Snapshot shapes are a discriminated union on `collectorKey` in `sdk/src/types/docs-collectors.ts`.
- `collectSoftwareCatalogDirectory` walks the repository (skips `node_modules`, `dist`, `generated`, max 2000 files) and calls `collectSoftwareCatalog` (`sdk/src/software-catalog.ts` line 616), which classifies roots as `app`, `service` (`http-api`), `sdk` or `package` (`sdk-library`) and seeds one `api-resource` entity per route file.
- Server: `collectReference` in `apps/api/src/modules/docs/docs.collectors.ts` validates and stores snapshots, then refreshes generated sections.
- Projects mounts routers in `apps/api/src/http/routes.ts` (`router.use('/v1/organizations/:organizationId/runs', runsRouter)` and others); module routers in `apps/api/src/modules/*/*.routes.ts`.
- Projects SDK: `sdk/package.json` `exports` map, resources in `sdk/src/resources/`.

## Target shape

1. **TypeScript SDK adapter** (`ts-sdk`) using the TypeScript compiler API (`typescript` is already a dependency). Input: a package directory. Resolve `package.json` `exports` (honour the `projects-source` and `types` conditions, fall back to `main` and `types`). From each entry, follow exported symbols. A client is an exported class or a factory returning an object whose properties are resource instances. A resource is a class or object whose methods perform requests. Emit `sdk`, `sdk-resource`, `sdk-method` (qualified name `resource.method`, full signature text, parameters with types and optionality, resolved return type unwrapped from `Promise`), and `type` for every exported interface, alias or enum reachable from a method signature, with properties. Bound output; truncate deep types to a reference. Replace `collectTypedoc`; delete the TypeDoc path.
2. **SDK classification.** A package is an SDK when policy marks it, or its `package.json` has `"876": { "kind": "sdk" }`, or it exports a client factory or class with at least one resource. Utility packages without a client are not SDKs. The project policy override (Phase 3 `discovery`) wins.
3. **Express adapter** (`express-routes`). Parse `app.use`, `router.use`, `router.<method>` and `express.Router()` with the compiler API; follow imported routers across files; join mount prefixes into the full path; record middleware names on the chain (auth, permission, validation) and the Zod schema identifier passed to a validator when present. Emit `api-endpoint` with method, full path, source reference and middleware list, and group by first resource segment into `api-resource`.
4. **Next.js adapter** (`next-routes`): `app/**/route.ts` exported `GET`, `POST`, `PUT`, `PATCH`, `DELETE`; dynamic and catch-all segments; mark `app-proxy` when the handler forwards to another service.
5. **OpenAPI** stays the `openapi` collector and now also emits `api-endpoint` entities. FastAPI services are read through an exported spec file (D07); support a `discovery.openapiFiles` list in policy.
6. **Trigger.** `docs.init` runs every enabled adapter over the repository; `docs.check` runs them over the containers its changed paths touch; finalize runs them on the merge commit. Each run posts snapshots and then calls Phase 4's `upsertContractEntities`. No model calls.
7. **Local runner.** Add `pnpm docs:discover <repository-dir> [--adapters ts-sdk,express-routes,next-routes,openapi] [--openapi <file>…] --out <file>` (a script in `package.json` that runs the adapters through `tsx` without a server or credentials) and writes the entity batch, relations and unmatched lists as JSON. Phase 14 uses it to inventory repositories offline.
8. `implements` relations: an SDK method whose body calls a request helper with a literal method and path is linked to the matching endpoint. Unmatched methods and endpoints are listed in the result.

## Tests

Fixture packages: a small SDK with a client, two resources and exported types; a utility package (not an SDK); an Express app with nested routers and a mount prefix; a Next.js route tree with a dynamic segment; an OpenAPI file. Assert entities, full paths, signatures, classification and `implements` links. Run `pnpm docs:discover` once against this repository and record counts per kind in the report (not as a test). Run only the test files you changed or added (`pnpm vitest run <files>`). No full suite, no repository-wide `tsc`; the orchestrator runs one typecheck at the end of the delivery. A test that needs a database you do not have is reported as not run, with the reason.

## Out of scope

Error discovery (Phase 6), readers, a native Python analyzer.

## Report

Write `plans/documentation-publications/reports/05-sdk-and-route-discovery.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations. Commit the report on your branch with the code, in its own `docs(plans):` commit.
