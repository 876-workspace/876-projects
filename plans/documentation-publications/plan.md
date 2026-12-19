# Developer documentation publications and source discovery

Project: PROJ
Issue: PROJ-408
Goal: API and SDK documentation coverage

Owner, 2026-12-19: plan approved, including the `DocsPageRelease` rename; create the phase Issues, write every Brief and Decision, import, and start Phase 1.

## Summary

Docs in 876 Projects already have most of the plumbing: page revisions with branch and merge tracking, page templates for endpoints, SDK methods and errors, doc sets such as "API reference" and "SDK reference", collectors for OpenAPI, TypeDoc, Prisma and the 876 error registry, coverage and gaps. Three things are missing, and they explain what the owner sees:

1. **Nothing inventories the software.** Requirements fire only when a changed path matches a regex in `sdk/src/docs-rules.ts`. A service nobody has touched since the rules were added has no requirements, no entities, no gaps and no pages. On 2026-12-19, 876 Storage (`STO`) and 876 Billing (`BILL`) each had zero software entities and zero docs gaps.
2. **Endpoints, SDK methods and errors are not entities.** `SoftwareEntity.kind` has no `api-endpoint`, `sdk`, `sdk-method`, `type` or `error`. They exist only as page unit kinds, so coverage can never count "40 of 100 SDK methods documented".
3. **Docs are a final phase run by another worker, and implementation workers cannot save docs.** The charter tells every plan to end with a Gemini docs phase. PROJ-329 (`8fa6b4688`) let documentation Briefs write with `documentation.propose`, which fixed the CRM failure for docs workers. Implementation Briefs are still refused, by `documentationBriefWriteCapability` in `mcp/src/authorization.ts` and by the `POST /projects/:projectId/docs/units` rule in `apps/api/src/modules/delivery/delivery.worker-authorization.ts`, and a propose-only write publishes at once instead of staying a draft until merge.

This plan extends the existing Docs module. It adds no second documentation system. It stays on the current release line: Projects is pre-launch, so nothing here is versioned and old paths are replaced, not kept beside new ones.

## Current implementation

All paths are in this repository unless marked as the 876 monorepo. Observed on 2026-12-19 at `origin/main` (`4f2bf08d0`).

### Data model

| Model | File | What it does today |
| --- | --- | --- |
| `DocsPage` | `apps/api/prisma/schema/docs.prisma` | A page. Carries `unitKind`, `unitKey`, `entityId`, `sourceReferences`, `sourceAnchors`, `visibility`, `parentPageId`, `navigationOrder` |
| `DocsSection`, `DocsRevision`, `DocsRevisionSection` | same | Structured sections and revisions. A revision has `state`, `runId`, `executionId`, `branch`, `pullRequestUrl`, `baseRevision`, `headRevision`, `mergeRevision`, `awaitingApproval`, `publicationEvidence` |
| `DocsPublication` | same | **A publish event** for one page revision. Not a book of pages. The name collides with what the owner calls a publication |
| `DocsPublicationBatch` | same | Idempotency record for batch publishes |
| `DocsCollectorSnapshot` | same | One collector's output per source and path, with fingerprint and history |
| `DocsGeneratedSource` | same | A section generated from a snapshot (`generator`, `verifiedSha`) |
| `DocsErrorAnnotation` | same | Human prose added to an error code from the error registry |
| `DocsProjectConfig` | same | Per project: `archetypes`, `categoryGroups`, `profile` (JSON), `repoWrites`. The only docs setting today |
| `DocsRequirementResolution` | same | "No impact" answers to behaviour requirements, per Run |
| `DocsBaseline`, `DocsBaselineEntry` | same | Frozen page revisions for a release. Schema only |
| `SoftwareEntity`, `SoftwareEntityRelation`, `SoftwareEntityLink` | `apps/api/prisma/schema/software.prisma` | The software map. `kind` has no endpoint, SDK, SDK method, type or error |
| `SoftwareBinding` | same | Stable identity for a code symbol: `identityKey`, `symbolName`, `contractFingerprint`. The right anchor for discovered contracts |
| `SoftwareStatement`, `SoftwareExample`, `GlossaryTerm`, `Walkthrough` | `apps/api/prisma/schema/knowledge.prisma` | Business rules, examples, glossary, guided tours |

### Templates, doc sets and rules

- `sdk/src/docs-templates.ts`: `DOCS_UNIT_KINDS` (includes `endpoint`, `sdk-resource`, `sdk-method`, `error`, `data-model`, `cli-command`, `config`, `event`, `quickstart`), `DOCS_TEMPLATES` with required fields per kind, `DOCS_PROJECT_TYPES` (`service-api`, `library-sdk`, `web-app` and others) and `DOCS_SETS`.
- `DOCS_SETS` is the closest thing to publications: `overview`, `get-started`, `guides`, `knowledge-base`, `api-reference`, `sdk-reference`, `cli-reference`, `mcp-tools`, `configuration`, `metrics`, `changelog`, `internals`. A page joins a set by its kind. Errors sit inside `api-reference`; there is no error set. A project gets one set of each key, so CRM cannot have a Support SDK reference and a Management SDK reference.
- `sdk/src/docs-page-shapes.ts` and the `stripe-style-documentation` guidance hold the Stripe page shapes.
- `sdk/src/docs-rules.ts`: `DOCS_RULES` maps changed paths to required page kinds with a tier (`contract`, `behaviour`, `informational`). `DOCS_GATES` is `off`, `contracts`, `all`. The SDK rule (`sdk-surface`) fires only for containers classified `library-sdk` and only on paths such as `src/index.ts` or `src/resources/`.
- `apps/api/src/modules/delivery/delivery.completion.ts`: `resolveEffectiveDocsGate` reads the gate from the Run's tracking policy or preferences and defaults to `off`.

### Collectors (discovery today)

`mcp/src/docs-collectors.ts` runs on the agent's machine and posts snapshots through `docs.collect_reference`:

| Collector | Input it needs | Gap |
| --- | --- | --- |
| `openapi` | An OpenAPI file | Only where a spec file exists |
| `typedoc` | A prebuilt TypeDoc JSON file | No repository produces one; SDKs are never read from source |
| `876-error-registry` | An error registry file | Works where the registry exists |
| `schema` | A `.prisma` file | Data models only |
| `statistics`, `mcp-tools` | Registry files | Projects-specific |

`sdk/src/software-catalog.ts` (`collectSoftwareCatalog`) seeds applications, services, packages, areas and data models from the directory tree. It classifies packages but does not list routes or methods; Projects' own routes appear as one `api-resource` entity per route file (`api-seed-service-apps-api-activity-routes`).

`docs.collect_reference` and `docs.annotate_error` are orchestrator-only and need `documentation.manage` (`mcp/src/tool-policy.ts`). Nothing runs them automatically.

### Workflows and permissions

| Workflow | Capability (`mcp/src/tool-policy.ts`) |
| --- | --- |
| `docs.check` | `documentation.read` |
| `docs.draft` | `run.read` (read-only draft help) |
| `docs.write`, `docs.init`, `docs.archive`, `docs.restore`, `docs.delete` | `documentation.manage` |
| `docs.collect_reference`, `docs.annotate_error` | `documentation.manage`, orchestrator only |

Workers hold `documentation.propose` by default (`WORKER_CAPABILITIES`, `sdk/src/agent-authority.ts`). Since PROJ-329, `docs.write` accepts it for documentation Briefs only, at the MCP layer (`documentationBriefWriteCapability`) and on the server (`delivery.worker-authorization.ts`). Implementation Briefs fall through to `documentation.manage` and are refused. Accepted writes publish immediately unless the `docs.approval` preference is on; `reconcilePostMerge` (`apps/api/src/modules/docs/docs.merge.ts`) already promotes Run drafts after merge.

### Reader and settings

- Project Docs routes: `src/app/(app)/projects/[projectId]/docs/` with `sets/[setKey]`, `products/[productKey]/[setKey]`, `maintain`, `changes`, `undecided`, `revisions`, `new`. Features in `src/features/docs` and `src/features/projects/docs`.
- Organization settings have Docs teamspaces only (`src/app/(app)/settings/docs-teamspaces`). There is no organization or project Documentation settings page.

### Canonical guidance

The final-phase docs rule lives in `sdk/src/guidance/charter.ts` and reaches every repository through `eight76 guidance sync`. It must be changed there.

### The services that need references first (876 monorepo)

| Service | API | SDK | What a collector can read today |
| --- | --- | --- | --- |
| Storage | `apps/storage-api`, Python FastAPI (`core/openapi.py`) | `packages/storage` (TypeScript: `client.ts`, `resources/`) | Nothing until a spec file is exported |
| Billing | `apps/billing-api`, TypeScript and Python (`src/`, `core/`), contract at `contracts/v1/openapi.json` | `packages/billing` | The OpenAPI contract file |
| Projects | `apps/api` (Express) | `sdk/` | Prisma schema, error registry, MCP tools |

Storage, the owner's first target, is FastAPI. The draft plan ranked FastAPI as future work; this plan covers it in the first discovery phase through its generated OpenAPI document.

## Design

### Publications

A publication is a named, typed book of pages inside a project: "Storage API reference", "Storage SDK reference", "Storage error reference". Doc sets become publication kinds instead of fixed per-project buckets, so a project can hold several publications of one kind (one per SDK package).

| Kind | Discovered from | Default title |
| --- | --- | --- |
| `api-reference` | Express and Next.js routes, OpenAPI, FastAPI OpenAPI | `<Product> API reference` |
| `sdk-reference` | A TypeScript package classified as an SDK | `<Product> SDK reference`, or `<Product> <Package> SDK reference` when there are several |
| `error-reference` | Error registries, error classes, OpenAPI error responses | `<Product> error reference` |
| `guides`, `get-started`, `knowledge-base`, `overview` | Existing doc sets | as today |
| `cli-reference`, `mcp-tools`, `configuration`, `metrics`, `changelog`, `internals` | Existing doc sets and generators | as today |

Existing pages move into the publication of their current set; nothing is discarded. Each publication has its own sidebar, search scope, coverage and settings.

### Entities for every contract

Add `api-endpoint`, `sdk`, `sdk-resource`, `sdk-method`, `type` and `error` to the software entity kinds. Each discovered contract is an entity whether or not a page exists, anchored by a `SoftwareBinding` so a moved file keeps its identity. Canonical keys follow the existing `docsUnitKey` form, for example `endpoint:apps/storage-api/POST /v1/uploads` and `sdk-method:packages/storage/uploads.create` (illustrative, not observed). Relations use `SoftwareEntityRelation`: `implements` (SDK method to endpoint), `raises` (endpoint or method to error), `uses-type`.

### Discovery from source

Discovery runs on the agent's machine like the collectors do today (the server never runs repository code), against a named commit, and is triggered by repository linking, `docs.check` and finalize, not only by an orchestrator.

| Adapter | Reads | Replaces or extends |
| --- | --- | --- |
| TypeScript SDK | Package `exports`, client factory, resource classes and methods, parameter and return types, through the TypeScript compiler API | Replaces the TypeDoc-JSON prerequisite of `typedoc` |
| Express routes | `app.use` and router mounts resolved to the full path, method, middleware for auth and permissions, Zod validators | New |
| Next.js route handlers | `app/**/route.ts` exported methods and dynamic segments, marked as app proxy or service endpoint | Extends the catalog's route detection |
| OpenAPI | Spec files, including one generated from FastAPI | Existing `openapi` collector |
| Errors | The 876 error registry, error classes, OpenAPI error responses | Extends `876-error-registry` |

Prisma, events and configuration keep their current collectors; they join coverage once they produce entities.

### Error reference

One canonical record per error code (the `error` entity, with `DocsErrorAnnotation` as its prose). Four views read it: the API reference "Errors" page (status codes and envelope), the SDK reference "Error handling" page (what the client throws or returns), the error reference catalog (by code, filter by service, status, category, retryable), and each endpoint or method page (the codes it raises). Shared errors stay owned by the shared package and are referenced, not copied. Public pages never show stack traces, database details or raw provider responses.

### Documentation settings

Organization: Settings, Documentation (defaults and floors). Project: Settings, Documentation (inherits, may only tighten floors). Stored by extending `DocsProjectConfig` and adding an organization default, resolved on the server and returned by `docs.check` so agents fetch the effective policy instead of reading instruction prose.

| Setting | Values | Default for 876 projects |
| --- | --- | --- |
| Enforcement | `advisory` (report gaps), `required` (affected contracts must be drafted and validated before the Issue closes), `strict` (also checked on the pull request) | `required` |
| Scope | `contracts` or `all` (today's gate values) | `contracts` |
| Profile | `stripe`, `general` | `stripe` |
| Discovery adapters | per adapter on or off, source roots, excluded paths | all on |
| Required publications | kinds | derived from discovery |
| Agent rights | draft, publish | draft yes, publish no |
| Visibility default | internal, organization, public | internal |

`resolveEffectiveDocsGate` is replaced by the policy resolver; the gate stops defaulting to `off` silently.

### Progressive documentation

`docs.check` stops being only a path-regex check. Given changed paths, it maps them to discovered entities and returns what must change: the entity, create or update, the missing template fields, the publication (created if absent), and unrelated gaps listed separately so they never block. An agent adding one Storage SDK method documents that method, its types, the endpoint it calls and any new error code, and provisions the Storage SDK reference if it is missing. It does not document the other methods.

Drafts already carry `runId`, `branch`, `pullRequestUrl` and `mergeRevision` on `DocsRevision`. They stay drafts until finalize reconciles them against the merged commit and publishes. A docs outage keeps the draft on disk and in the execution report for retry.

### Permissions

Keep the three existing capabilities. Any worker holding `documentation.propose` writes docs for its project, whatever the Brief kind. Those writes stay Run drafts and are promoted by `reconcilePostMerge` after merge; `documentation.manage` publishes directly. The CRM case becomes a regression test.

## Phases

| Phase | Name | Issue | Brief | Depends on |
| --- | --- | --- | --- | --- |
| 1 | Implementation worker documentation drafts | PROJ-961 | 01 | none |
| 2 | Documentation publications | PROJ-971 | 02 | none |
| 3 | Organization and project documentation settings | PROJ-962 | 03 | 2 |
| 4 | Software entities for endpoints, SDK methods, types and errors | PROJ-972 | 04 | none |
| 5 | SDK and HTTP route discovery from source | PROJ-963 | 05 | 4 |
| 6 | Error catalog discovery | PROJ-964 | 06 | 4, 5 |
| 7 | Docs tab lists publications | PROJ-973 | 07 | 2, 3 |
| 8 | Stripe-style API reference reader | PROJ-965 | 08 | 5, 7 |
| 9 | Stripe-style SDK reference reader | PROJ-966 | 09 | 5, 7 |
| 10 | Error reference and documentation coverage views | PROJ-967 | 10 | 6, 7 |
| 11 | Docs check based on discovered entities | PROJ-974 | 11 | 3, 5, 6 |
| 12 | Documentation duties in implementation and Issue completion | PROJ-975 | 12 | 1, 11 |
| 13 | Documentation reference commands in the CLI and MCP | PROJ-968 | 13 | 8, 9, 10 |
| 14 | Write the Projects, Storage and Billing references | PROJ-969 | 14 | 12, 13 |
| 15 | Write the Core, Invoice, CRM and Work references | PROJ-970 | 15 | 14 |

Owner, 2026-12-19: Claude Duet implements every phase from git; the orchestrator reviews, merges, updates 876 Projects and deploys. Phase branches are stacked, each started from the previous phase's branch. Phase 1's pull request targets `main` so implementation workers can save drafts early; every other phase targets the integration branch `feature/documentation-publications`, which holds this plan, and the pull request to `main` opens when all phases are merged. Branches and working rules are in `runbook.md`. Phases 14 and 15 write `docs.write` unit files under `docs-units/`, because Duet has no 876 Projects access; the orchestrator publishes them. Full Briefs are in `briefs/`; the sections below summarise each phase.

### Phase 1: Implementation worker documentation drafts

Any worker with `documentation.propose` writes docs for its project, whatever the Brief kind. Writes without `documentation.manage` stay Run drafts with `draft` receipts until `reconcilePostMerge` promotes them.

Acceptance criteria:

- [ ] An implementation worker with the default worker capabilities saves draft revisions with `docs.write`.
- [ ] Its revisions are not published before merge, and post-merge reconcile promotes them.
- [ ] A regression test reproduces the CRM Requests case and gets `draft` receipts.

### Phase 2: Documentation publications

Add a publication model for the book of pages. Rename today's `DocsPublication` (a publish event) so the word means one thing; see the Decisions table. Migrate every page into a publication from its current set. Provisioning is idempotent on `(project, kind, subject entity)`.

Acceptance criteria:

- [ ] Every existing page belongs to exactly one publication after migration.
- [ ] A project can hold two `sdk-reference` publications.
- [ ] Provisioning the same publication twice creates one.

### Phase 3: Organization and project documentation settings

Organization default and project override, resolved on the server, shown in Settings with inherited values marked. Exposed in the API, SDK and `docs.check` result.

Acceptance criteria:

- [ ] A project cannot set enforcement below the organization floor.
- [ ] `docs.check` returns the effective policy.
- [ ] The Run gate reads the resolved policy, not `off` by default.

### Phase 4: Software entities for endpoints, SDK methods, types and errors

Add the six kinds, the canonical key format and the three relation types. Anchor each entity to a `SoftwareBinding`.

Acceptance criteria:

- [ ] Re-running discovery on the same commit creates no new entities.
- [ ] Moving a method to another file keeps its entity.
- [ ] A removed contract is marked `removed`, not deleted.

### Phase 5: SDK and HTTP route discovery from source

TypeScript compiler API adapter for SDK packages; Express mount resolver; Next.js route handlers; OpenAPI import, including FastAPI's generated spec. SDK classification by package metadata, client factory and resource exports, with a manual override in project settings.

Acceptance criteria:

- [ ] `packages/storage` yields its SDK, resources and public methods with signatures.
- [ ] `apps/api` routes are recorded with full mounted paths.
- [ ] Storage endpoints are recorded from its OpenAPI document.
- [ ] Utility packages are not classified as SDKs.

### Phase 6: Error catalog discovery

Error entities from the registry, error classes and OpenAPI error responses, linked to endpoints and methods with `raises`. `DocsErrorAnnotation` becomes the error's prose.

Acceptance criteria:

- [ ] Each error code is one entity, owned by one project.
- [ ] An endpoint page lists the codes it raises from relations, not hand-written text.

### Phase 7: Docs tab lists publications

The project Docs tab lists publications with kind, coverage and last update; missing required publications show as missing. Reuses the existing reader shell and design system.

Acceptance criteria:

- [ ] Opening Projects Docs lists the Projects API reference and Projects SDK reference.
- [ ] Every existing page is reachable from a publication.

### Phase 8: Stripe-style API reference reader

Introduction pages (base URL, authentication, errors, pagination, idempotency, request IDs, versioning, SDKs), then resources object-first with their operations. Endpoint pages render parameters, request body, responses, errors and examples from structured fields.

Acceptance criteria:

- [ ] Each endpoint has its own link and search hit.
- [ ] Sections that do not apply say so; none are invented.

### Phase 9: Stripe-style SDK reference reader

Installation, client set-up, configuration, errors, then resources and methods. Method pages show signature, parameter and return types with links to type pages, the endpoint each calls and a TypeScript example.

Acceptance criteria:

- [ ] Each public method from discovery has a page or a listed gap.
- [ ] Parameter and return types are navigable.
- [ ] Each method links to its endpoint, and endpoints without a method are flagged.

### Phase 10: Error reference and documentation coverage views

The error catalog with filters; coverage per publication, resource and entity with missing, partial, current, outdated, unverified and excluded counts; saved views reuse the existing resource list.

Acceptance criteria:

- [ ] Coverage counts come from entities, so an overview page does not mark methods documented.
- [ ] The same error shows in the catalog, the API errors page, the SDK error page and its endpoints.

### Phase 11: Docs check based on discovered entities

`docs.check` maps changed paths to entities and returns required changes, the template, the publication and unrelated gaps. `docs.write` provisions missing publications. Finalize reconciles drafts against the merge commit and publishes.

Acceptance criteria:

- [ ] Changing one Storage SDK method requires that method's page and nothing unrelated.
- [ ] A draft from an unmerged branch is never shown as published.

### Phase 12: Documentation duties in implementation and Issue completion

Replace the final-phase rule in `sdk/src/guidance/charter.ts` with the progressive rule, update the delegation and planning skills, add docs receipts to execution reports, and let `required` enforcement hold Issue completion. Then `eight76 guidance sync`.

Acceptance criteria:

- [ ] No synced instruction file asks for a final docs phase.
- [ ] An Issue under `required` that changed an endpoint cannot close without its page drafted and validated.

### Phase 13: Documentation reference commands in the CLI and MCP

`eight76 docs list`, `search`, `reference --kind api|sdk`, `errors`, `coverage`, `check --changed`; matching SDK methods and bounded MCP reads so an agent can read one method without the whole reference.

Acceptance criteria:

- [ ] From the Stormcloud project, an agent reads a Billing SDK method and a Storage endpoint without repository access.

### Phase 14: Write the Projects, Storage and Billing references

Run discovery and write the API, SDK and error references for Projects, Storage and Billing. Projects documents its own Docs module by the same standard.

Acceptance criteria:

- [ ] Each of the three has an API reference, SDK reference and error reference with coverage shown.

### Phase 15: Write the Core, Invoice, CRM and Work references

Same for Core, Invoice (seeded from `apps/invoice/src/lib/api/resource-operations.json` in the monorepo), CRM and Work. Frozen applications are not documented.

## Decisions

- D01: docs stay in 876 Projects.
- D02: a publication is a typed book of pages.
- D03: the publish-event table is renamed to `DocsPageRelease` (owner accepted 2026-12-19).
- D04: Stripe is a documentation profile, the default for 876 projects.
- D05: contracts are software entities.
- D06: discovery runs on the agent machine, statically, against a commit.
- D07: FastAPI services are read through their OpenAPI document.
- D08: enforcement modes `advisory`, `required`, `strict` and scope `contracts` or `all`; default `required`.
- D09: `documentation.propose` writes drafts, `documentation.manage` publishes.
- D10: implementation workers document what they change.
- D11: one canonical record per error code.

## Changes from the draft plan

- Reuses the existing revision model: branch, PR, merge and approval fields already exist, so branch-aware drafts are not a new phase.
- Reuses doc sets, templates, collectors, coverage and gaps instead of proposing them as new.
- Names the remaining permission gap (implementation workers refused, propose-only writes published before merge) instead of proposing eight new capabilities. The CRM failure for documentation Briefs was already fixed by PROJ-329.
- Moves FastAPI from future work into Phase 5.
- Cuts 20 phases to 15 by folding work that already exists.
- Drops "V2": this is the first release line.

## Not in this plan

- Stormcloud's own SDK and API. Its references will follow this standard when it is built.
- A separate docs site or docs folders in repositories.
- Rewriting any SDK or API to look like Stripe's.

## Checks

Scoped tests per phase, run by the worker and repeated by the orchestrator on the diff's test files. One typecheck of the repository at the end of the delivery. One deploy after the last code phase merges, by the Projects release owner.
