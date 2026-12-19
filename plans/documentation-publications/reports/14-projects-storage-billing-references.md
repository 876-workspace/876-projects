# Report: Write the Projects, Storage and Billing references

Issue: PROJ-969 · Phase 14 · Branch `docs/projects-storage-billing-references` (from `feat/docs-reference-commands`) · Pull request into `feature/documentation-publications` · Worker: Claude Duet (Opus 5.5)

## Summary

876 Projects, 876 Storage and 876 Billing each have API, SDK and error reference pages written as `docs.write` unit batch files under `plans/documentation-publications/docs-units/` (PROJ, STO, BILL): 721 files and 4,364 units, every one parsed by `docsWriteUnitsInputSchema` and passed through the same Markdoc validation and write-time checks `docs.write` runs, with no failures. Pages are generated from discovery and source by `scripts/docs/build-reference-units.ts`, so the orchestrator can rerun it after source changes. Fields the source does not state are left empty and counted below. Nothing was published.

Source read: this repository at `487e1742` (the branch point) and `876-workspace/876` `main` at `e846551a`.

## Changes

- `scripts/docs/build-reference-units.ts` (new): builds the batches for one service from its discovery file and source. Endpoint pages take method, path, credentials, parameters, request body fields, responses and raised codes; SDK method pages take signature, parameters, return type, result delivery, the endpoint the method calls and its codes; SDK resource pages list their methods; error pages take code, status, message, retryability and the endpoints that return the code (at most 40 named). Titles come from OpenAPI summaries, or from the method and path or method name where there is none.
- `scripts/docs/reference-intro-units.ts` (new): the introduction and set-up pages for each service, and Projects' own Docs module as four `feature` pages (publications, documentation policy, source discovery, documentation check). Every fact names its file in `sources`.
- `scripts/docs/validate-unit-files.ts` (new): parses every `.json` file under the unit folder with `docsWriteUnitsInputSchema`, runs `validateDocsUnitMarkdoc` and `lintDocsUnit` (write-time check errors fail, warnings are counted), and refuses duplicate batch ids, duplicate unit keys and an `executionId`.
- `scripts/docs/fastapi-static-openapi.py` (new): reads a FastAPI app's routers, `docs.py` constants and Pydantic schemas with Python's `ast` and writes an OpenAPI document, for when the app's dependencies cannot be installed.
- `plans/documentation-publications/scripts/storage-export-openapi.py` (new): the step 1 export script, for `apps/storage-api/scripts/export_openapi.py` in the monorepo (see Deviations).
- `plans/documentation-publications/discovery/`: `projects.json`, `storage.json`, `billing.json` from `pnpm docs:discover`, the Storage OpenAPI read from source (`storage-openapi.json`), the slim Billing OpenAPI given to discovery (`billing-openapi.slim.json`), and one units summary per service with counts and gaps.

## Changed files

- `scripts/docs/build-reference-units.ts`, `scripts/docs/reference-intro-units.ts`, `scripts/docs/validate-unit-files.ts`, `scripts/docs/fastapi-static-openapi.py` (new)
- `plans/documentation-publications/scripts/storage-export-openapi.py` (new)
- `plans/documentation-publications/discovery/` (7 files, new)
- `plans/documentation-publications/docs-units/PROJ/` (441 files), `STO/` (18), `BILL/` (262), all new

## Counts per project and kind

| Project | Kind | Discovered | Written |
| --- | --- | --- | --- |
| Projects | Endpoints (`apps/api`) | 1,308 | 1,305 |
| Projects | SDK resources | 104 | 104 |
| Projects | SDK methods | 749 | 749 |
| Projects | Error codes (`apps/api` 545, `cli` 1) | 546 | 546 |
| Projects | Introduction and set-up | | 2 |
| Projects | Docs module features | | 4 |
| Storage | Endpoints | 24 | 24 |
| Storage | SDK resources | 7 | 7 |
| Storage | SDK methods | 15 | 15 |
| Storage | Error codes | 23 | 23 |
| Storage | Introduction and set-up | | 2 |
| Billing | Endpoints | 886 | 886 |
| Billing | SDK resources | 82 | 82 |
| Billing | SDK methods | 473 | 473 |
| Billing | Error codes | 140 | 140 |
| Billing | Introduction and set-up | | 2 |

Not written: 3 Projects endpoints of `issue-drafts.routes.ts`, a router that `apps/api/src/http/routes.ts` imports but never mounts, so no request reaches them; 522 Next.js routes of the Projects web app (container `.`), which are the app's own server routes and not the Projects API; 530 error codes under `sdk/src/shared/core`, which are Core's registry copied into the SDK (Core's error reference is Phase 15); types (Projects 258, Storage 1, Billing 212), which the Brief does not list.

## Gaps (fields the source does not state)

| Field | Projects | Storage | Billing |
| --- | --- | --- | --- |
| Endpoint credentials (`auth`) | 497 | 0 | 0 |
| Endpoint permissions | 1,305 | 24 | 886 |
| Endpoint data scope | 1,305 | 24 | 886 |
| Endpoint request body (write routes) | 605 | 6 | 43 |
| Endpoint responses | 1,305 | 0 | 0 |
| Endpoint error codes | 161 | 13 | 886 |
| Endpoint side effects and example | 1,305 | 24 | 886 |
| SDK method endpoint | 724 | 2 | 473 |
| SDK method error codes | 729 | 15 | 473 |
| SDK method examples and since | 749 | 15 | 473 |
| SDK resource description and object | 104 | 7 | 82 |
| Error resolution | 546 | 23 | 140 |
| Error retryability | 4 | 23 | 14 |
| Error status and message | 1 | 0 | 14 |

Why: Projects routes validate bodies and build responses inside handlers that discovery does not read, and many routes take their guard from a shared middleware array whose credentials discovery cannot see. Billing's OpenAPI lists error statuses but not codes per operation, and discovery matched no Billing SDK method to an endpoint. Storage's registry has no retryability. The write-time checks report these as warnings (DW-03 3,124, DW-09 6,506 parameters without a sentence, DW-06 286, DW-05 33, DW-14 30, DW-08 28, DW-13 19).

## Verification

- `pnpm tsx -C react-server -C projects-source scripts/docs/build-reference-units.ts --service <projects|storage|billing> --monorepo /home/claude/876` for each service.
- `pnpm tsx -C react-server -C projects-source scripts/docs/validate-unit-files.ts`: 721 files, 4,364 units (endpoint 2,215, sdk-method 1,237, error 709, sdk-resource 193, feature 4, concept 3, how-to 3); 0 failures.
- Discovery: `pnpm docs:discover . --out …/projects.json` (4,199 contracts), `pnpm docs:discover <monorepo>/packages/storage --openapi …/storage-openapi.json --out …/storage.json` (54), `pnpm docs:discover <monorepo>/packages/billing --openapi …/billing-openapi.slim.json --out …/billing.json` (1,732).
- `python3 -I scripts/docs/fastapi-static-openapi.py <monorepo>/apps/storage-api --out …/storage-openapi.json`: 24 operations on 22 paths, 26 schemas (the health, readiness and maintenance routes are hidden from the schema in source, and stay out).
- Prettier and ESLint on the new scripts: clean.

Not run:

- Publishing with `docs.write` and the spot-check of ten endpoint and ten method pages: they need 876 Projects, which this delivery may not reach; the orchestrator does both.
- The Storage export script: it needs the Storage Python dependencies, which this session may not install; `create_app()` also reads Storage settings from the environment, so it may need those variables set.

## Deviations

- Repository: `876-workspace/876-projects`, as in earlier phases. The monorepo was read as `876-workspace/876` attached read-only; nothing was pushed there, so the export script is in this branch at `plans/documentation-publications/scripts/storage-export-openapi.py` for the orchestrator to add as `apps/storage-api/scripts/export_openapi.py`.
- Storage OpenAPI: without the Python dependencies the app cannot be imported, so discovery read an OpenAPI document built from the source by `scripts/docs/fastapi-static-openapi.py`. It records only what the source states; it is not byte-equal to `app.openapi()`.
- Billing OpenAPI: the contract file is 10.5 MB and discovery reads files up to 512 KB, so discovery read a slim copy (paths, methods, operation ids, summaries). The unit generator read the full contract for parameters, bodies, responses and credentials.
- Unit keys follow a discovery run from the monorepo root: Storage and Billing endpoint keys use `apps/storage-api` and `apps/billing-api` (the containers that own the OpenAPI files), SDK keys use `packages/storage` and `packages/billing`, Storage error keys `apps/storage-api`, Billing error keys `apps/billing-api`. Package-rooted discovery wrote `.` there, and the generator rewrote it.
- Billing error codes: Billing has no error registry of its own. The generator took every code `apps/billing-api/src` raises with `appError` outside tests, left out the shared `auth`, `validation`, `request` and `error` codes (Core's), and filled status, message and retryability from the `@876/core` registry where the code is registered there.
- Introduction and set-up pages: only `endpoint`, `event` and `data-model` pages join an API reference and only SDK kinds join an SDK reference, so these are a `concept` page ("How the … API works", Knowledge base) and a `how-to` page ("Set up the … SDK", Guides) per service. The API and SDK reference landings still show the computed introduction and set-up from Phases 8 and 9. The topics sit as third-level headings under the kinds' own headings, which the write-time checks require.
- The teamspaces router is read by discovery as unmounted; the generator applied its mount, `/v1/organizations/:organizationId/docs/teamspaces`, from `apps/api/src/http/routes.ts`.
- Batch files are named `NNN-<topic>.json` with three digits (more than 99 files per service), and batch ids `docs-<proj|sto|bill>-<topic>`.

## Known limitations

- Titles built from method and path or method name (all Projects endpoints and every SDK method) are marked `confidence: inferred`; they read plainly but can name a resource loosely, such as "Run sync".
- Parameter descriptions exist only where OpenAPI states them; Projects path parameters have none.
- The generator writes what discovery found at the commits above; after source changes, rerun it and the validator before publishing.
