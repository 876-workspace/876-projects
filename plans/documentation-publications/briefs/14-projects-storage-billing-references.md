# Write the Projects, Storage and Billing references

Issue: PROJ-969 · Plan: Developer documentation publications and source discovery, Phase 14 · Worker: Claude Duet (Opus 5.5)
Decisions: D07, D10, D11

## Objective

876 Projects, 876 Storage and 876 Billing each get an API reference, an SDK reference and an error reference, written from source as `docs.write` unit files that the orchestrator publishes into 876 Projects.

## Where you work

Repository `raheemja/876-projects`. Create branch `docs/projects-storage-billing-references` from `origin/feat/docs-reference-commands` (the previous phase's branch). Commit, push and open one pull request into `feature/documentation-publications`. Follow the Duet working rules in `plans/documentation-publications/runbook.md`.

Read Storage and Billing source from the public 876 monorepo: `git clone --depth 1 https://github.com/876-workspace/876.git /tmp/876`. If you can push to `876-workspace/876`, put the OpenAPI export script (step 1) on branch `chore/storage-openapi-export` there and open a pull request into `main`. If you cannot, include the script in your report and the orchestrator adds it.

You have no 876 Projects access. Do not try to publish; write files.

## Current state

- Projects: Express API in `apps/api`, SDK in `sdk/` (this repository). Error codes come from `getError('projects/...')` in `apps/api/src/http/errors.ts`.
- Storage (876 monorepo): FastAPI in `apps/storage-api` (`core/openapi.py`), TypeScript SDK in `packages/storage` (`client.ts`, `resources/`, `request.ts`, `runtime.ts`).
- Billing (876 monorepo): `apps/billing-api` with `contracts/v1/openapi.json`, SDK in `packages/billing` (`client.ts`, `resources/`).
- Page unit format: `docsUnitInputSchema` and `docsWriteUnitsInputSchema` in `sdk/src/types/docs-units.ts` (at most 8 units per batch). Templates and required fields per kind: `DOCS_TEMPLATES` in `sdk/src/docs-templates.ts`; page shapes in `sdk/src/docs-page-shapes.ts`.

## Steps

1. Storage OpenAPI: write a script `apps/storage-api/scripts/export_openapi.py` that imports the FastAPI app and writes `apps/storage-api/contracts/openapi.json` with `app.openapi()`. Generate the file if you can install the Storage Python dependencies; otherwise write the script only and say so.
2. Inventory with Phase 5's runner: `pnpm docs:discover . --out plans/documentation-publications/discovery/projects.json`, then the same for `/tmp/876/packages/storage` plus the Storage OpenAPI file, and `/tmp/876/packages/billing` plus `/tmp/876/apps/billing-api/contracts/v1/openapi.json`. Commit the three JSON files.
3. For each service, in the order Projects, Storage, Billing, write unit batch files under `plans/documentation-publications/docs-units/<PROJ|STO|BILL>/NN-<topic>.json`, each a valid `docsWriteUnitsInputSchema` object with a unique `batchId` (`docs-<project>-<topic>`) and no `executionId`:
   - the publication introduction pages (base URL, authentication, errors envelope, pagination, idempotency, request IDs, versioning, SDKs for the API reference; installation, client set-up, configuration, error handling, TypeScript support for the SDK reference),
   - one `endpoint` unit per discovered endpoint, one `sdk-resource` per resource, one `sdk-method` per public method, one `error` unit per error code.
   Every unit's `sources` point at real files and symbols at the commit you read. Fill fields from source only; a field you cannot support from source stays empty and is listed in the report.
4. Projects also documents its own Docs module (publications, settings, discovery, docs check) as `feature` and `endpoint` units.
5. Add a small script `scripts/docs/validate-unit-files.ts` that parses every file under `plans/documentation-publications/docs-units/` with `docsWriteUnitsInputSchema`, and run it.

## Verification

The validator passes on every file. The report gives counts per project and kind (discovered versus written) and lists every gap. The orchestrator publishes the batches with `docs.write` and spot-checks ten endpoint and ten method pages against source.

## Out of scope

Core, Invoice, CRM and Work (Phase 15). Changing any service's code beyond the OpenAPI export script.

## Report

Write `plans/documentation-publications/reports/14-projects-storage-billing-references.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations. Commit the report on your branch in its own `docs(plans):` commit.
