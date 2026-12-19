# Report: SDK and HTTP route discovery from source

Issue: PROJ-963 · Phase 5 · Branch `feat/docs-discovery` (from `feat/docs-contract-entities`) · Pull request into `feature/documentation-publications` · Worker: Claude Duet (Opus 5.5)

## Summary

Discovery adapters now read SDK packages and HTTP APIs from source on the agent's machine, with no model calls. A TypeScript SDK adapter on the compiler API finds a package's client, resources, methods (full signatures, parameters, return types unwrapped from `Promise`) and the public types those signatures use. Express and Next.js adapters find routes with full paths; OpenAPI files become endpoints too. SDK methods that send a literal method and path are linked to their endpoint with `implements`. `docs.init` posts what it finds for the whole repository and `docs.check` for the packages its changed paths touch, through a new `POST /projects/:projectId/docs/contracts` route that calls Phase 4's `upsertContractEntities`. `pnpm docs:discover` runs the same adapters offline and writes JSON. The SDK reference collector reads package source instead of TypeDoc JSON; the TypeDoc path is gone.

## Changes

- `mcp/src/discovery/` (new):
  - `typescript-sdk.ts`: resolves `package.json` `exports` (the `projects-source` and `types` conditions first, then `import`, `default`; falls back to `types` and `main`, and maps `dist/*.d.ts` to `src/*.ts`). A client is an exported class or factory whose properties are resources; a resource is an object or class instance declared in the package with methods (primitives, functions and library types never count). Emits `sdk`, `sdk-resource`, `sdk-method` (`resource.method`, signature, parameters with type, optionality and default, return type, source, the request it sends) and `type` for every interface, alias, enum or class reachable from a signature, with properties and enum members, two levels deep. `sdkReferenceSnapshot` turns the same result into the `typedoc` reference payload.
  - Classification: policy `discovery.sdkOverrides` wins, then `"876": { "kind": "sdk" }`, then a client with at least one resource. A utility package without a client is not an SDK.
  - `express-routes.ts`: parses `express()`, `express.Router()`, `Router()`, `router.<method>`, `router.route(...).get(...).post(...)`, `app.use` and `router.use`; follows imported routers, router factories (`createXRouter()`), `export *` and `export { x } from` across files; joins mount prefixes; records the middleware chain, the schema passed to a validator (`validate*`, `*schema*`, `parse*` callees) and the handler.
  - `nextjs-routes.ts`: `app/**/route.ts` handlers exported as functions, constants or `export { handler as GET }`; route groups and parallel slots dropped; dynamic and catch-all segments kept; `appProxy` when the handler calls `fetch` or a proxy helper.
  - `openapi.ts`: OpenAPI operations as endpoints (reuses `collectOpenApi`).
  - Endpoints are grouped into one `api-resource` per first resource segment (tenant scope pairs such as `organizations/:organizationId` are skipped).
  - `link.ts`: `implements` by exact method and path, else one endpoint whose path ends with the request path; everything else is listed as unmatched.
  - `index.ts` (`runDiscovery`): finds packages, honours policy adapters, `sourceRoots`, `excludedPaths`, `openapiFiles` and `sdkOverrides`, limits a run to changed paths' packages, and returns entities, packages, containers, counts, unmatched lists and warnings.
  - `post.ts`: runs discovery and posts the batch with the git commit; a partial run passes its containers. It never fails the calling tool.
- `pnpm docs:discover <repository-dir> [--adapters …] [--openapi <file>…] --out <file>` (`mcp/src/scripts/docs-discover.ts`, root `package.json`).
- MCP: `docs.init` adds a `contracts:` line after a real run; `docs.check` adds one when the session may write docs (`documentation.propose` worker or `documentation.manage`). `docs.collect_reference` with `typedoc` now takes the package directory or its `package.json`. `collectTypedoc` and the TypeDoc JSON reader are deleted.
- SDK: `types/docs-contracts.ts` (batch entity, input, result, discovery result), `docs.upsertContracts`, `discovery.openapiFiles` in the policy, `"876": { "kind" }` honoured by the software catalog.
- API: `docs.contracts.ts` and `POST /projects/:projectId/docs/contracts` (uses the project's only linked repository, or `repositoryId`); worker authorization lets a worker with `documentation.propose` or `documentation.manage` post for its granted project. `upsertContractEntities` gains `api-resource` as a grouping kind, `container`, `details` and `scopeContainers` (a partial run only removes contracts in its containers).

## Changed files

- `mcp/src/discovery/shared.ts`, `typescript-sdk.ts`, `express-routes.ts`, `nextjs-routes.ts`, `openapi.ts`, `link.ts`, `index.ts`, `post.ts` (new); `mcp/src/scripts/docs-discover.ts` (new); `mcp/src/docs-collectors.ts`, `docs-init-tool.ts`, `docs-unit-tools.ts`, `docs-tool-text.ts`; `mcp/tsconfig.json` (excludes the discovery fixtures); root `package.json`
- `sdk/src/types/docs-contracts.ts` (new), `sdk/src/contracts.ts`, `sdk/src/resources/docs.ts`, `sdk/src/types/docs-policy.ts`, `sdk/src/software-catalog.ts`
- `apps/api/src/modules/docs/docs.contracts.ts` (new), `docs.controller.ts`, `docs.routes.ts`, `docs.policy.ts`; `apps/api/src/modules/software/software.contract-entities.ts`; `apps/api/src/modules/delivery/delivery.worker-authorization.ts`
- Tests and fixtures: `mcp/src/discovery/discovery.test.ts`, `post.test.ts`, `mcp/src/discovery/__fixtures__/repo/` (new: an SDK with a client, two resources and exported types; a utility package; an Express app with nested routers, a router factory and a mount prefix; a Next.js route tree with a dynamic segment and a route group; an OpenAPI file); `mcp/src/docs-collectors.test.ts` (TypeDoc tests replaced by a compiler-API test; `__fixtures__/docs/docs-resource-typedoc.json` deleted); `mcp/src/docs-policy-tool.test.ts`; `sdk/src/software-catalog.test.ts`, `sdk/src/resources/docs.test.ts`; `apps/api/src/modules/docs/__tests__/docs.contracts.test.ts` (new), `docs.policy.fixture.ts`; `apps/api/src/modules/software/__tests__/software.contract-entities.test.ts`; `apps/api/src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts`

## Verification

- `cd mcp && pnpm exec vitest run src/discovery/discovery.test.ts src/discovery/post.test.ts src/docs-collectors.test.ts src/docs-unit-tools.test.ts src/docs-init-tool.test.ts src/docs-collector-tools.test.ts src/docs-policy-tool.test.ts`: 61 passed, 1 failed. The failure (`exports the six gateway tools…`, `Cannot read properties of undefined (reading 'push')` while building tool JSON schemas) fails the same way on `feat/docs-contract-entities`.
- `cd sdk && pnpm exec vitest run src/software-catalog.test.ts src/resources/docs.test.ts src/types/docs-policy.test.ts`: 32 passed.
- `cd apps/api && pnpm exec vitest run --config vitest.config.ts src/modules/docs/__tests__/docs.contracts.test.ts src/modules/software/__tests__/software.contract-entities.test.ts src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts src/modules/docs/__tests__/docs.policy.test.ts`: 74 passed.
- A `tsc --noEmit` limited to the new MCP discovery files and `docs-collectors.ts` showed no errors in them; it also printed errors in `docs-unit-tools.ts` (zod version mismatch, 7 lines) and `cli/src/daemon/queue.ts`, which appear the same on the base branch.
- ESLint on the changed source files: clean.
- `pnpm docs:discover . --out /tmp/repo-discovery.json` against this repository (34 seconds): 3116 contracts: `api-endpoint` 1824 (1302 in `apps/api`, 522 Next.js routes at the root app), `api-resource` 181, `sdk` 1 (`@876/projects`, client `createProjectsOperatorClient` with 104 resources), `sdk-resource` 104, `sdk-method` 748, `type` 258. 25 SDK methods linked to an endpoint; 723 SDK methods and 1799 endpoints unmatched. 2 warnings: two routers that no app mounts (`docs.teamspaces.routes.ts`, `issue-drafts.routes.ts`), whose paths are reported relative.

## Deviations

- Repository: `876-workspace/876-projects`, as Raheem asked.
- Adapter names follow the Phase 3 policy (`typescript-sdk`, `express-routes`, `nextjs-routes`, `openapi`), not `ts-sdk` and `next-routes` from the Brief.
- The SDK reference snapshot keeps the collector key `typedoc` and its payload shape, because stored generated pages and their owner (`generated-typedoc`) name that generator. Only how it is collected changed: from package source with the compiler API, `collectorVersion` 2.
- `api-resource` is accepted by `upsertContractEntities` as a grouping kind so endpoints can be grouped as the Brief asks; it is not one of Phase 4's contract kinds.
- The resource segment skips tenant scope pairs (`organizations`, `orgs`, `tenants`, `workspaces`, `accounts` followed by a parameter); taking the literal first segment would put every endpoint of this repository under `organizations`.
- Finalize (Run completion on the merge commit) runs on the server, which has no source checkout, so it does not run discovery; `docs.init` after the merge does.
- There is no CLI `docs init` or `docs check` command in `cli/`, so the wiring is in the MCP tools only.

## Known limitations

- Most SDK methods of this repository build paths with a helper (`${root(org, project)}/catalog`), so the literal path starts with an expression and cannot be matched; they are listed as unmatched. Resolving such helpers is not attempted.
- Express routers that are only mounted at runtime from data, or through non-relative imports (workspace packages), are reported unmounted with relative paths.
- Next.js `basePath` and middleware rewrites are not applied.
- Unmatched lists are not capped in the runner output; only entities are posted.
- Nothing was run against a database or a live 876 Projects server; the route was tested with mocked services only.
- Not run: repository-wide typecheck and the full test suite (left to the orchestrator, as the Brief says).
