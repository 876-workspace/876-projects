# Stripe-style API reference reader

Issue: PROJ-965 · Plan: Developer documentation publications and source discovery, Phase 8 · Worker: Claude Duet (Opus 5.5)
Decisions: D04

## Objective

An `api-reference` publication reads like Stripe's API reference: introduction pages, then resources object first, each endpoint on its own linkable page rendered from structured fields.

## Where you work

Repository `raheemja/876-projects`. Create branch `feat/docs-api-reader` from `origin/feat/docs-landing` (the previous phase's branch, so you build on its code). Commit, push and open one pull request from `feat/docs-api-reader` into `feature/documentation-publications`. Follow the Duet working rules in `plans/documentation-publications/runbook.md`. Edit `src/features/docs/components/docs-reference.tsx`, `docs-api-explorer.tsx`, `docs-code-panel.tsx`, new components beside them, `sdk/src/docs-templates.ts` (endpoint template and API introduction templates), `sdk/src/docs-page-shapes.ts`, and tests.

## Current code

- `DOCS_TEMPLATES.endpoint` in `sdk/src/docs-templates.ts` defines endpoint fields; `DOCS_SETS` marks `api-reference` as `reference: true`, grouped by `api-resource` (object first, D28 in the templates file).
- `docs-reference.tsx` renders reference sets and imports `DocsErrorCatalog`; `docs-api-explorer.tsx` renders OpenAPI operations; `docs-code-panel.tsx` renders code examples.

## Target shape

1. Introduction pages, provisioned with the publication and filled from policy and discovery: Introduction, Base URL, Authentication, Authorization and organization context, Requests and responses, Errors, Pagination, Idempotency, Rate limits, Request IDs, Versioning, Webhooks (when events exist), SDKs. A section with no evidence renders "Not supported" or "Not documented yet", never invented text.
2. Resource page: the object (fields table from the response schema or type entity), then operations in Create, Retrieve, Update, Delete, List, Search order, then others.
3. Endpoint page, two columns on desktop like Stripe: left — title ("Create a customer"), method and full path, description, authentication and permissions, path, query, header and body parameters (name, type, required, default, enum, constraints), returns, errors (from `raises`, linking to the error reference), side effects, idempotency; right — request and response examples and the SDK call for each linked `sdk-method`. One column on phones.
4. Every endpoint has its own URL, a search document and a "Copy link".

## Tests

Rendering tests for an endpoint with all fields, one with missing fields (renders gaps, not filler), resource ordering, and the SDK cross-link. Run only the test files you changed or added (`pnpm vitest run <files>`). No full suite, no repository-wide `tsc`; the orchestrator runs one typecheck at the end of the delivery. A test that needs a database you do not have is reported as not run, with the reason.

## Out of scope

SDK reader, error catalog page, coverage views.

## Report

Write `plans/documentation-publications/reports/08-api-reference-reader.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations. Commit the report on your branch with the code, in its own `docs(plans):` commit.
