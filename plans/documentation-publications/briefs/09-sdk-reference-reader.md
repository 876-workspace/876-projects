# Stripe-style SDK reference reader

Issue: PROJ-966 · Plan: Developer documentation publications and source discovery, Phase 9 · Worker: Claude Duet (Opus 5.5)
Decisions: D04, D05

## Objective

An `sdk-reference` publication documents one SDK: set-up pages, then resources and methods, with signatures, navigable parameter and return types, the endpoint each method calls, and TypeScript examples.

## Where you work

Repository `raheemja/876-projects`. Create branch `feat/docs-sdk-reader` from `origin/feat/docs-api-reader` (the previous phase's branch, so you build on its code). Commit, push and open one pull request from `feat/docs-sdk-reader` into `feature/documentation-publications`. Follow the Duet working rules in `plans/documentation-publications/runbook.md`. Edit `src/features/docs/components/` (new SDK reference components beside `docs-reference.tsx`), `sdk/src/docs-templates.ts` (`sdk-resource`, `sdk-method` and a new `type` template), `sdk/src/docs-page-shapes.ts`, and tests.

## Current code

- Templates `sdk-resource` and `sdk-method` exist; `symbol` covers types loosely. `DOCS_SETS` groups `sdk-reference` by `sdk-resource`.
- Phase 5 produces `sdk`, `sdk-resource`, `sdk-method` and `type` entities with signatures and `implements` relations.

## Target shape

1. Set-up pages provisioned with the publication: Introduction, Installation, Client set-up and authentication, Configuration (timeouts, retries, base URL, organization context), Error handling (what the client throws or returns, linking to the error reference), TypeScript support, Pagination, Compatibility.
2. Method page: qualified name (`client.issues.list`), signature block, parameters table expanded from the parameter type with links to type pages, return type with nested objects and how the result arrives (object, envelope, thrown error or discriminated result, as discovery recorded), errors, the linked endpoint, a TypeScript example.
3. Type pages for interfaces, aliases, enums and unions, with properties, optionality, nullability and links to nested types.
4. Endpoints without an SDK method show on the SDK reference index as "No SDK method" unless an exclusion reason is recorded.

## Tests

Method page rendering with linked types, a discriminated union type page, the "No SDK method" list. Run only the test files you changed or added (`pnpm vitest run <files>`). No full suite, no repository-wide `tsc`; the orchestrator runs one typecheck at the end of the delivery. A test that needs a database you do not have is reported as not run, with the reason.

## Out of scope

API reader, coverage views.

## Report

Write `plans/documentation-publications/reports/09-sdk-reference-reader.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations. Commit the report on your branch with the code, in its own `docs(plans):` commit.
