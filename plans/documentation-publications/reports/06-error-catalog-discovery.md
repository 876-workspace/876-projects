# Report: Error catalog discovery

Issue: PROJ-964 · Phase 6 · Branch `feat/docs-error-catalog` (from `feat/docs-discovery`) · Pull request into `feature/documentation-publications` · Worker: Claude Duet (Opus 5.5)

## Summary

Each error code a project owns is now one `error` entity, keyed `error:<container>/<code>`, with HTTP status, a category, retryability, its message and its source line. Codes come from 876 error registries, exported error classes with a literal `code`, and OpenAPI error responses. An endpoint `raises` the codes its handler returns or throws, followed through the services it calls (three levels); an SDK method raises what the endpoint it implements raises; an OpenAPI operation raises the codes in its error responses. A code whose prefix another project owns is listed as a reference and never becomes a second entity. Error annotations attach to the code's entity, and a worker holding only `documentation.propose` saves an annotation as a draft. Stack traces, database details and raw provider responses are redacted before anything leaves the machine.

## Changes

- `mcp/src/discovery/errors.ts` (new), adapter `errors` (the Phase 3 policy name):
  - `registryErrors` reuses `collectErrorRegistry` on files that declare a registry of namespaced codes, and records each code's line.
  - `classErrors`: exported classes with a literal `code` property; status from `status`, `statusCode` or `httpStatus`; message from `message` or the `super(...)` call.
  - `openApiErrors`: 4xx and 5xx responses, through `$ref` to component schemas, reading a `code` enum or example at the top level or under `error`, and `example` or `examples` values.
  - `ErrorCallIndex` finds `getError('<code>')` (also `projectsError`, `createError`, `apiError`) and `new <ErrorClass>()` under a handler, resolving inline handlers, named handlers, `controller.name` namespace imports, named imports, `export { a as b }` and re-exports, then the functions those call, up to three levels.
  - Ownership: policy `discovery.errorPrefixes` (new setting) or, when empty, the prefixes of the registries found in the repository. Codes without a prefix belong to the container that defines them.
  - `safeErrorDetails` keeps reader details free of stack, SQL, database, raw and internal fields.
- Categories and retryability: `errorCategory(status, code)` and `errorRetryable(status, explicit)` in `sdk/src/types/docs-contracts.ts`, using the fourteen categories of the Brief. Status decides first; the code's words decide when the status is missing or ambiguous (for example 422 with `invalid` is validation, otherwise business-rule).
- `runDiscovery` runs the errors adapter after linking. Registries are read across the whole repository so an endpoint in a touched package can raise a code defined elsewhere; only touched packages' error entities are posted. The result lists `references`.
- `redactContract` replaces the values of `stack`, `stackTrace`, `sql`, `sqlMessage`, `sqlState`, `dbError`, `databaseError`, `rawResponse` and `providerResponse` keys with `[redacted]`, except where a schema's `properties` only names such a field.
- Annotations: migration `20261219170000_docs_error_annotation_drafts` adds `draft_annotation`, `draft_provenance`, `drafted_at` and `draft_execution_id` to `projects_docs_error_annotations`. `annotateError` looks up the code's error entity (`findErrorEntityByCode`) and accepts a code that discovery stored even without a registry snapshot (then there is no registry reference to refresh). A propose-only caller writes the draft columns and gets `status: 'drafted'`; publishing clears a waiting draft. A draft-only row (version 0) is left out of the published catalog. The result carries `entityId`.
- Authorization: the worker route list allows `PUT /projects/:projectId/docs/errors/:code` with `documentation.propose` or `documentation.manage` on the granted project. The MCP `docs.annotate_error` tool is no longer orchestrator-only; a worker that proposes docs may call it, and its reply says the annotation was saved as a draft.

## Changed files

- `mcp/src/discovery/errors.ts` (new), `mcp/src/discovery/index.ts`, `mcp/src/docs-collectors.ts`, `mcp/src/docs-collector-tools.ts`, `mcp/src/tool-policy.ts`, `mcp/src/tool-authorization.ts`
- `sdk/src/types/docs-contracts.ts`, `sdk/src/types/docs-policy.ts`, `sdk/src/doc-generator-contracts.ts`
- `apps/api/prisma/schema/docs.prisma`, `apps/api/prisma/migrations/20261219170000_docs_error_annotation_drafts/migration.sql` (new); `apps/api/src/modules/docs/docs.collectors.ts`, `docs.collectors.repository.ts`, `docs.controller.ts`, `docs.policy.ts`; `apps/api/src/modules/software/software.repository.ts`, `software.service.ts`, `index.ts`; `apps/api/src/modules/delivery/delivery.worker-authorization.ts`
- Tests and fixtures: `mcp/src/discovery/errors.test.ts` (new), `discovery.test.ts`, `post.test.ts`, `mcp/src/tool-authorization.test.ts`, `mcp/src/docs-policy-tool.test.ts`; fixture repository additions (`services/api/src/errors.ts` registry, `routes/issues.service.ts`, a controller calling `getError`, `packages/sdk/src/errors.ts` error classes, OpenAPI error responses); `sdk/src/types/docs-contracts.test.ts` (new); `apps/api/src/modules/docs/__tests__/docs.error-annotations.test.ts` (new), `docs.policy.fixture.ts`; `apps/api/src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts`

## Verification

- `cd mcp && pnpm exec vitest run src/discovery/ src/docs-collectors.test.ts src/docs-collector-tools.test.ts`: 38 passed, 1 failed (`exports the six gateway tools…`, the same JSON-schema failure as on the base branch).
- `cd mcp && pnpm exec vitest run src/tool-authorization.test.ts -t "docs.write authority"`: 6 passed (the file's other 9 tests fail on the base branch while building the MCP server).
- `cd sdk && pnpm exec vitest run src/types/docs-contracts.test.ts src/types/docs-policy.test.ts`: 22 passed.
- `cd apps/api && pnpm exec vitest run --config vitest.config.ts src/modules/docs/__tests__/docs.error-annotations.test.ts src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts src/modules/docs/__tests__/docs.collectors.test.ts src/modules/docs/__tests__/docs.policy.test.ts src/modules/docs/__tests__/docs.contracts.test.ts`: 95 passed.
- `prisma validate` with a placeholder URL: schema valid.
- ESLint on the changed source files: clean.
- Tests cover: registry fixture to entities, error classes, OpenAPI error responses through `$ref` and examples, `raises` from a handler through a service, SDK methods inheriting `raises`, a cross-project code kept as a reference without a second entity, policy-owned prefixes, redaction of unsafe fields, draft annotations and their authorization.
- `pnpm docs:discover .` on this repository: 1076 error entities (1075 from registries, 1 error class; 545 in `apps/api`, 530 in `sdk`, 1 in `cli`), 5450 `raises` relations, 1138 endpoints raising at least one code, no cross-project references. Categories: not-found 263, conflict 222, validation 192, unknown 175, business-rule 60, authorization 57, provider 35, service-unavailable 24, authentication 24, rate-limit 9, payment 8, network 5, internal 2.

## Deviations

- Repository: `876-workspace/876-projects`, as Raheem asked.
- The adapter is named `errors`, as in the Phase 3 policy.
- Ownership by policy uses a new `discovery.errorPrefixes` list on the project policy; without it, owning a registry in the repository means owning its prefixes. The registry `owner` field is not read for ownership because registries in this repository do not set it.
- Draft annotations needed a migration (four nullable columns). Approving a draft is done by publishing the annotation with `documentation.manage` or as a person; there is no separate approve action in this phase.
- `src/features/docs/components/docs-error-catalog.tsx` is unchanged: it renders the published catalog, and the reader is Phase 10.

## Known limitations

- 175 codes in this repository have no status the parser can read (statuses built from expressions), so their category is `unknown` unless their name gives it away.
- Call following is syntactic and bounded: dynamic dispatch, codes built at runtime and helpers more than three calls deep are missed.
- Next.js handlers are followed from the exported method only.
- The migration has not been applied to any database, and the draft repository function has not run against Postgres (tests mock the repository).
- Not run: repository-wide typecheck and the full suite (left to the orchestrator, as the Brief says).
