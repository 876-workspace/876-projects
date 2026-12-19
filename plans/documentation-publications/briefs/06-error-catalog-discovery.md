# Error catalog discovery

Issue: PROJ-964 · Plan: Developer documentation publications and source discovery, Phase 6 · Worker: Codex Sol medium
Decisions: D05, D11

## Objective

Each error code becomes one `error` entity owned by one project, linked with `raises` to the endpoints and SDK methods that return or throw it.

## Where you work

Worktree `/root/wt/docs-publications`, branch `feat/docs-error-catalog` from the integration branch `feat/documentation-publications`. Do not commit; the orchestrator commits after review and opens the PR into the integration branch. Edit `mcp/src/docs-collectors.ts` (`collectErrorRegistry`), the discovery adapters from Phase 5, `apps/api/src/modules/docs/docs.collectors*.ts`, `DocsErrorAnnotation` handling, `apps/api/src/modules/software/`, and tests.

## Current code

- `collectErrorRegistry(text, owner)` (`mcp/src/docs-collectors.ts` line 77) parses an 876 error registry file into codes with status and message. Snapshots are stored per source and path.
- `DocsErrorAnnotation` (`docs.prisma`) holds per-code prose (`annotation` JSON, `provenance`), written by `docs.annotate_error` (orchestrator only, `documentation.manage`).
- Projects' own errors: `apps/api/src/http/errors.ts` `getError('projects/...')`.
- `src/features/docs/components/docs-error-catalog.tsx` renders a catalog from the snapshot.

## Target shape

1. The registry collector emits `error` entities keyed `error:<container>/<code>` with HTTP status, category (`authentication`, `authorization`, `validation`, `not-found`, `conflict`, `rate-limit`, `business-rule`, `payment`, `provider`, `network`, `timeout`, `service-unavailable`, `internal`, `unknown`, from status and code prefix), retryable when known, and the source reference.
2. Further sources: exported error classes with a literal `code` property (TypeScript adapter), OpenAPI error responses with an error code enum or example, and `getError('<code>')` call sites inside a discovered endpoint handler to produce `raises` relations.
3. Ownership: the code's prefix (`projects/`, `crm/`, `storage/`) maps to the owning project through the policy or the registry owner field; a code used but owned elsewhere is a reference, never a second entity.
4. `DocsErrorAnnotation` attaches to the entity by code; `docs.annotate_error` also accepts `documentation.propose` as a draft annotation (same draft rule as D09).
5. Public rendering never includes stack traces, database details or raw provider responses; `redactContract` already strips secrets, extend it for these fields.

## Tests

Registry fixture to entities, an error class fixture, an OpenAPI error response fixture, `raises` from a handler calling `getError`, cross-project reference without duplication, redaction. Run only the test files you changed or added (`pnpm vitest run <files>`). No full suite, no repository-wide `tsc`; the orchestrator runs one typecheck at the end of the delivery.

## Out of scope

The error reference reader (Phase 10).

## Report

Write `plans/documentation-publications/reports/06-error-catalog-discovery.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations.
