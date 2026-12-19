# Write the Projects, Storage and Billing references

Issue: PROJ-969 · Plan: Developer documentation publications and source discovery, Phase 14 · Worker: Gemini Neon xhigh (one Run per service)
Decisions: D07, D10

## Objective

876 Projects, 876 Storage and 876 Billing each have an API reference, an SDK reference and an error reference in 876 Projects, written from merged source, with coverage shown.

## Where you work

Read-only in the repositories, except the OpenAPI export scripts below, which go on branch `chore/openapi-exports` in the 876 monorepo. Write documentation through `docs.write` into the owning projects (`PROJ`, `STO`, `BILL`). Do not commit; the orchestrator does.

## Current state

- Projects: Express API in `apps/api`, SDK in `sdk/` (this repository). Seeded entities exist; endpoint and method pages are sparse.
- Storage (876 monorepo): FastAPI in `apps/storage-api` (`core/openapi.py`), TypeScript SDK in `packages/storage` (`client.ts`, `resources/`). Zero entities on 2026-12-19.
- Billing (876 monorepo): `apps/billing-api` with `contracts/v1/openapi.json`, SDK in `packages/billing`. Zero entities on 2026-12-19.

## Steps

1. Storage: add a script that writes the FastAPI OpenAPI document to `apps/storage-api/contracts/openapi.json` (D07), and list it in the Storage project's discovery policy. Billing: point discovery at `contracts/v1/openapi.json`.
2. Run `docs.init` on each repository with the Phase 5 adapters and record entity counts per kind.
3. For each service, in order Projects, Storage, Billing: provision the three publications, fill the introduction pages from source (base URL, authentication, errors envelope, pagination), then every endpoint, SDK method, public type and error code, following `docs.check` templates.
4. Projects also documents its own Docs module (publications, settings, discovery, docs check) by the same standard.
5. Leave no section invented; record unknowns as gaps.

## Verification

Coverage per publication after writing, with counts in the report. Ten endpoint pages and ten method pages spot-checked against source by the orchestrator.

## Report

Write `plans/documentation-publications/reports/14-projects-storage-billing-references.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations.
