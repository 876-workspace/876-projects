# Report: Write the Core, Invoice, CRM and Work references

Issue: PROJ-970 · Phase 15 · Branch `docs/core-invoice-crm-work-references` (from `docs/projects-storage-billing-references`) · Pull request into `feature/documentation-publications` · Worker: Claude Duet (Opus 5.5)

## Summary

876 Core, Invoice, CRM and Work have API, SDK and error reference pages as `docs.write` unit batch files under `plans/documentation-publications/docs-units/` (CORE, INV, CRM, WORK): 555 files and 2,851 units. With Phase 14's files, the validator reads 1,276 files and 7,215 units with no failures. Pages come from `scripts/docs/build-platform-reference-units.ts`, which reuses Phase 14's page builders. Fields the source does not state are left empty and counted below. Nothing was published.

Source read: `876-workspace/876` `main` at `e846551a`, attached read-only.

## Changes

- `scripts/docs/api-router-static-openapi.ts` (new): Core and Work declare routes through a `createApiRouter` helper that discovery's Express adapter does not read (it found 1 Core and 2 Work routes). This reads those declarations with the TypeScript compiler API, without installing or importing the apps, and writes an OpenAPI document with path, method, operation id, summary, description, security tier, scope, session permissions, request schema names and declared responses. Paths take the router's own prefix and the prefix `http/routes.ts` mounts it under.
- `scripts/docs/build-platform-reference-units.ts` (new): builds the batches for one of `core`, `work`, `crm`, `invoice`:
  - Core and Work endpoints from those route documents, with credentials and permissions from each route's security tier, scope and session permissions.
  - CRM endpoints from discovery of `apps/crm-api`, with credentials and scopes from the auth middleware each route uses.
  - Invoice endpoints from `apps/invoice/src/lib/api/resource-operations.json`: every listed operation with a method and path becomes an endpoint page, with its permissions, owning service, pagination, query fields and SDK method.
  - SDK resource and method pages for each SDK package discovery found: `@876/core` and `@876/account` for Core, `@876/work`, `@876/crm`, `@876/invoice`.
  - Error pages: Core, CRM and Work from the `@876/core` error registry by domain; Invoice from the `invoice/*` codes its server routes return.
  - One introduction page per API (a `concept` page, "How the … API works").
  - For CRM, the pages written earlier in `plans/crm-requests-completion/reports/06-docs-units.json` whose sources still exist.
- `scripts/docs/build-reference-units.ts`: its builders are exported for reuse, endpoint pages carry a `permissions` field when the source states one, and an empty parameter type renders as an empty cell. Phase 14's output does not change (regenerated and compared).
- `plans/documentation-publications/discovery/`: `core-api.json`, `core-sdk.json`, `core-account-sdk.json`, `work-api.json`, `work-sdk.json`, `crm-api.json`, `crm-sdk.json`, `invoice-app.json`, `invoice-sdk.json` from `pnpm docs:discover`, the route documents `core-api-routes.json` and `work-api-routes.json`, and a units summary per service.

## Changed files

- `scripts/docs/api-router-static-openapi.ts`, `scripts/docs/build-platform-reference-units.ts` (new); `scripts/docs/build-reference-units.ts`
- `plans/documentation-publications/discovery/` (15 files, new)
- `plans/documentation-publications/docs-units/CORE/` (188 files), `WORK/` (41), `CRM/` (97), `INV/` (229), all new

## Counts per project and kind

| Project | Kind | Discovered | Written |
| --- | --- | --- | --- |
| Core | Endpoints (`createApiRouter` routes) | 541 | 541 |
| Core | SDK resources (`@876/core` 13, `@876/account` 32) | 45 | 45 |
| Core | SDK methods (`@876/core` 37, `@876/account` 129) | 166 | 166 |
| Core | Error codes | 260 | 260 |
| Core | Introduction | | 1 |
| Work | Endpoints (`createApiRouter` routes) | 85 | 85 |
| Work | SDK resources | 17 | 17 |
| Work | SDK methods | 70 | 70 |
| Work | Error codes (`work`) | 35 | 35 |
| Work | Introduction | | 1 |
| CRM | Endpoints | 206 | 206 |
| CRM | SDK resources | 38 | 38 |
| CRM | SDK methods | 163 | 163 |
| CRM | Error codes (`crm`) | 86 | 86 |
| CRM | Introduction | | 1 |
| CRM | Earlier request pages reused | 17 | 7 |
| Invoice | Endpoints (resource operations) | 552 | 548 |
| Invoice | SDK resources | 80 | 80 |
| Invoice | SDK methods | 490 | 490 |
| Invoice | Error codes (`invoice/*` in server routes) | 10 | 10 |
| Invoice | Introduction | | 1 |

Not written: two Invoice operations (`refunds.update`, `refunds.delete`) have no HTTP method or path in the manifest, and two listed operations repeat a method and path already written. Of the earlier CRM pages, the 8 endpoint pages use keys that no longer match discovery (`endpoint:apps/crm-api/support-requests-list` rather than method and path); discovery's support endpoints are written with current keys instead. 2 more name source files that no longer exist. The 7 reused pages are the requests overview, three features and two data models, and the support SDK resource. Invoice's 574 Next.js routes outside the manifest and 8 `invoice/*` codes used only by pages, not server routes, are left out. Frozen applications (Shop, Events, Couriers, HR, Books, the standalone CRM frontend) are not documented, and the registry domains of HR are left out of Core.

## Gaps (fields the source does not state)

| Field | Core | Work | CRM | Invoice |
| --- | --- | --- | --- | --- |
| Endpoint credentials (`auth`) | 0 | 11 | 4 | 0 |
| Endpoint permissions | 46 | 14 | 6 | 72 |
| Endpoint request body (write routes) | 40 | 40 | 96 | 284 |
| Endpoint responses | 5 | 85 | 206 | 548 |
| Endpoint error codes | 541 | 85 | 206 | 548 |
| Endpoint data scope, side effects, example | 541 | 85 | 206 | 548 |
| SDK method endpoint, errors, examples, since | 166 | 70 | 163 | 490 |
| SDK resource description and object | 45 | 17 | 38 | 80 |
| Error resolution and causes | 260 | 35 | 86 | 10 |
| Error retryability | 16 | 1 | 2 | 10 |
| Error status | 1 | 0 | 0 | 5 |

Why: request bodies and responses are Zod schemas that only running the app turns into JSON Schema, so Core and Work pages name the schema rather than list its fields; CRM and Invoice routes declare neither. No discovery run matched an SDK method in these packages to an endpoint. Work routes without a session permission and CRM routes with a guard discovery cannot name have no credentials text. Write-time check warnings over all 1,276 files: DW-09 10,001, DW-03 5,076, DW-06 446, DW-08 129, DW-05 43, DW-14 32, DW-13 26, DW-07 2, DW-10 1.

## Verification

- `pnpm tsx scripts/docs/api-router-static-openapi.ts <monorepo>/apps/api --out …/core-api-routes.json`: 541 operations on 374 paths; the same for `apps/work-api`: 85 operations on 45 paths.
- `pnpm docs:discover <monorepo>/<dir> --out …` for `apps/api`, `packages/core`, `packages/account`, `apps/crm-api`, `packages/crm`, `apps/work-api`, `packages/work`, `apps/invoice`, `packages/invoice` (`packages/auth` has no contracts).
- `pnpm tsx -C react-server -C projects-source scripts/docs/build-platform-reference-units.ts --service <core|work|crm|invoice> --monorepo /home/claude/876` for each service.
- `pnpm tsx -C react-server -C projects-source scripts/docs/validate-unit-files.ts`: 1,276 files, 7,215 units (endpoint 3,595, sdk-method 2,126, error 1,100, sdk-resource 374, concept 7, feature 7, how-to 3, data-model 2, overview 1); 0 failures.
- Phase 14's generator rerun on this branch: no change to PROJ, STO or BILL.
- Prettier and ESLint on the scripts: clean.

Not run:

- Publishing with `docs.write` and any page spot-check: they need 876 Projects, which this delivery may not reach.
- The reused CRM pages were checked for existing sources and the write-time checks, not reread sentence by sentence against current code; they keep the confidence they were written with.

## Deviations

- Repository: `876-workspace/876-projects`, as in earlier phases.
- Core and Work: discovery cannot read `createApiRouter` routes, so endpoints come from the static route reader. The documents are committed beside the discovery files. Request and response shapes are named by their Zod schema, not expanded.
- Core error reference: Core owns no registry file of its own. Core's pages are the `@876/core` registry codes outside the domains of Billing, CRM, Work, Time, Storage, accounting, HR and the other services (the excluded list is `NOT_CORE` in the generator). Phase 14 already wrote Billing's.
- CRM SDK: discovery finds one package, `@876/crm`, so CRM has one SDK reference. Its support client (`createCrmSupportClient`) is in the same package but outside the resource map discovery reads; the reused earlier `support` SDK resource page covers it.
- Invoice endpoint keys use `apps/invoice` and the Invoice app's own `/api/...` paths from the manifest, the paths the Invoice frontend calls.
- Invoice error reference: Invoice has no error registry; the 10 pages are the `invoice/*` codes its server routes return, with the message and status written beside each.
- Introduction pages only, no separate SDK set-up pages: the SDK reference landing already shows the computed set-up (Phase 9), and each introduction names its SDK's client factory.
- Unit keys follow a discovery run from the monorepo root: endpoints under `apps/api`, `apps/work-api`, `apps/crm-api`, `apps/invoice`; SDK pages under each package path; registry errors under the API container that serves them.

## Known limitations

- Titles built from method and path or method name are marked `confidence: inferred`.
- Invoice query parameters have no types in the manifest, so their type cells are empty.
- After source changes, rerun the route reader, discovery, the generator and the validator before publishing.
