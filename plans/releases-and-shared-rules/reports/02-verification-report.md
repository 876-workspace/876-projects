# Verification of report 02 (Projects, Software entities, repositories)

Read-only checks with the 876-projects MCP tools and grep. Nothing was written to 876 or the repository except this file.

## 1. Claim verification

| Claim | Observed | Result |
| --- | --- | --- |
| 13 new Projects with the listed keys and ids | `projects_list` (incl. archived) returns 18 Projects: the 13 new ones (CORE, BILL, DOC, WORK, TIME, CRM, COMM, STOR, WID, PERS, UI, ENT, ACCT), all active, with names, descriptions and ids exactly as in the report, plus CLOUD, CONS, INV, PROJ and TRI | matches |
| Reused Projects INV, CONS, CLOUD, PROJ | all four exist with the reported ids; TRI (Triage) also exists and is not mentioned in the report's reuse list (the checks section does mention it) | matches |
| Two repositories registered | `repositories_list` returns `876` = `repo_e90bfd2bed1643e48fb52884d4881b5e` and `876-projects` = `repo_bf1c77fa5ffa497c9db606618674a128`, github, branch main, URLs as in the brief | matches |
| 46 Software entities (the report's key tables) | per-Project lists of the report's keys: CORE 7, BILL 3, DOC 2, WORK 3, TIME 2, CRM 2, COMM 2, STOR 2, WID 2, PERS 2, UI 1, ENT 1, ACCT 1, INV 2, CLOUD 7, CONS 2 (`pkg-console`, `console-app`), PROJ 5 = 46. All keys and ids seen match the report | matches |
| 131 relations | not checked: the list tools return only id, key and name, and the report itself says `software_entity_get` returns only the id | not verified (could-not-run-here) |
| Bindings (paths, packages, deployment units) | not visible through the list tools | not verified |

Counts that differ: none among the 13 Projects, the 2 repositories and the 46 entities. Note that the 46 count only covers the report's keys; CONS and PROJ hold many more entities (section 3), so a plain per-Project total there is far higher (CONS about 190, PROJ about 80).

Not an exact difference but worth knowing: the report's finding that "CONS contains about 25+ stray entities" understates it. CONS holds about 190 entities, of which only 2 (`pkg-console`, `console-app`) come from this phase.

## 2. How a repository is linked to a Project

Cause of the rejection: `apps/api/src/http/errors.ts:325` ("That repository is not linked to this project.") is raised when a binding names a `repositoryId` that has no `ProjectRepository` row for that Project. The link record exists; there is just no MCP tool for it (`mcp/src` has no link-repository tool; `repositories_create/get/list/update` only manage the repository itself).

Existing owners of the link:

- Service: `linkProjectRepository(organizationId, repositoryId, projectId, rootPath?)` in `apps/api/src/modules/delivery/delivery.service.ts` (line 330). It resolves the repository and the Project (id or key), then creates the row, or updates `rootPath` if already linked (idempotent). `unlinkProjectRepository` is the inverse.
- API route: `POST /v1/organizations/:organizationId/delivery/repositories/:repositoryId/projects` (`apps/api/src/modules/delivery/delivery.routes.ts:217`). Guarded by `requireInternalKey` and `requireModules('delivery')`. Body (strict, `linkRepositoryBodySchema` in `delivery.schemas.ts:489`): `{ "projectId": "<project id or key>", "rootPath": "<optional repo-relative path>" }`. Returns 201 with a `projects.project-repository` object. Related: `DELETE .../repositories/:repositoryId/projects/:projectId` and `GET /v1/organizations/:organizationId/delivery/projects/:projectId/repositories`.
- SDK: `projects.delivery.repositories.linkProject(organizationId, repositoryId, projectId, { rootPath? })` in `sdk/src/resources/delivery.ts` (line 351); also `unlinkProject` and `listByProject`.
- Web adapter: `POST /api/projects/:projectId/repositories` in `src/app/api/projects/[projectId]/repositories/route.ts`, body `{ "repositoryId": "repo_..." }` (parsed by `githubRepositoryAssociationInputSchema`), calling the SDK method above. Needs a signed-in user with `projects.edit`.
- CLI: no command found (grep over `cli/` only hits the daemon `attach` tap, which is unrelated).

How to call it (not called). For each of the 13 new Projects plus INV, CONS, CLOUD, link `repo_e90bfd2bed1643e48fb52884d4881b5e` (`876`); for PROJ link `repo_bf1c77fa5ffa497c9db606618674a128` (`876-projects`):

```
POST /v1/organizations/<organizationId>/delivery/repositories/repo_e90bfd2bed1643e48fb52884d4881b5e/projects
{ "projectId": "CORE" }
```

or with the SDK: `projects.delivery.repositories.linkProject(orgId, 'repo_e90bfd2bed1643e48fb52884d4881b5e', 'CORE')`, or the web route with `{ "repositoryId": "repo_e90b..." }` on `/api/projects/CORE/repositories`. The API route needs the internal key (use the SDK client configured with it) and the `delivery` module enabled. After linking, re-run `software_entity_upsert` with `repositoryId` on each binding (relation-only updates preserved bindings, per the report, so the bindings must be re-sent with `repositoryId`). `rootPath` is optional and can stay empty because bindings carry full repository-root paths.

Suggested follow-up: add an MCP tool (for example `repositories_link_project`) over this service, since agents cannot link today.

## 3. Older overlapping `unit-*` entities

CONS (190 entities, 188 of them `unit-*`). Grouped; suggestions are keep or retire, by whether the entity duplicates a new package/app/service entity or belongs in another Project.

Retire (duplicates of the new entities; archive or merge):

| Old entity (key `unit-...`) | Overlaps with | Suggestion |
| --- | --- | --- |
| `@876/account` (7ef790f9...) | `pkg-account` in CORE | retire |
| `@876/api (Core API)` (d38ecb7e...) | `core-api` in CORE | retire |
| `@876/billing-api (Billing API)` (a15218c9...) | `billing-api` in BILL | retire |
| `@876/console-app (Console)` (ed554c3e...) | `console-app` in CONS | retire |
| `@876/core` (85618e76...) | `pkg-core` in CORE | retire |
| `@876/data-protection` (3ca4b861...) | `pkg-data-protection` in CORE | retire |
| `@876/enterprise (Enterprise)` (c9175a8b...) | `enterprise-app` in ENT | retire |
| `@876/invoice` (eb8e4e88...) | `pkg-invoice` in INV | retire |
| `@876/invoice-app (876 Invoice)` (fc360a43...) | `invoice-app` in INV | retire |
| `@876/platform` (2769a301...) | `pkg-platform` in CORE | retire |
| `@876/projects-hosted` (147f03d5...) | `pkg-projects-hosted` in CLOUD | retire |
| `@876/telemetry` (13798fb8...) | `pkg-telemetry` in CORE | retire |
| `@876/ui` (f6b771fe...) | `pkg-ui` in UI | retire |
| `@876/work-api (Work API)` (870416cc...) | `work-api` in WORK | retire |

Keep but move to the right Project, then treat as children of the new package entity (they are real sub-concepts of other products, not duplicates):

- Core and platform concepts: `@876/account root exports`, `@876/account source layout`, `@876/platform access request types`, `@876/telemetry source`, `@876/telemetry redaction helpers...`, `App permission catalogs (@876/core/access)`, `Data catalog (@876/data-protection)`, `Data catalog source modules`, `Import @876/data-protection`, `Core API platform`, `Core http/auth...`, `Core module: *`, `Core operator request context`, `Core route composition...`, `Core secure-field crypto`, `Core session-scoped account client`, `createCore*Client`, `$876.*` entries, `Access request*`, `AccessGrant`, `AccessRequest`, `Active access view`, `POST /oauth/introspect`, `OpenID`-like items, `*_RESOURCES` constants, `credential_rotations`, `CredentialRotation model`, `Onboarding module (apps/api)`, `Organizations module (apps/api)`, migrations on access requests and finance permissions: move to CORE (or keep in CONS if the code is in `apps/console`).
- Billing concepts (`Billing *`, `Billing enum PaymentCredentialType`, `Billing → Core identity gateway`, `Payment *`, `Sales receipt *`, `Credit note list export visibility`, `Expense list actions`, `Quote list export visibility`, `Work API environment: secure fields`, `Work platform: secure fields`, `Billing API environment/platform: secure fields`): move to BILL, or WORK for the Work items.
- Invoice app concepts (`Invoice *`, `Invoice shared panels`, `Saved report*`, `System report*`): move to INV.
- Enterprise concepts (`Enterprise *`): move to ENT.
- `Projects Cloud: Core organization resource`: move to CLOUD.
- Console UI/behaviour (`Console *`, break-glass items, credentials inventory/page/dialog, role/data-level items, step-up items, `User *` tabs, `Permission *`, `Module Data & Access section`, `Access requests navigation/Settings area`, `Request access and emergency access dialog`): keep in CONS as children of `console-app`.
- `Console ID prefixes`, `categoryForIdentifier`, `normalizeIdentifier`, `validateIdentifier`, `typesOfKind`, `maskValue`, `Masked protected value primitive`, `sensitiveFieldNames`, `Sensitivity level badge`, `taintRevealedValue`/`decideReveal`: shared helpers; move to CORE or UI by owning package, otherwise keep.

Retire as noise (single functions, constants, doc-level micro-entities with no stable ownership): `BILLING_RESOURCES`, `COMMUNICATIONS_RESOURCES`, `CORE_RESOURCES`, `CRM_RESOURCES`, `DOCUMENTS_RESOURCES`, `TIME_RESOURCES`, `WORK_RESOURCES`, `resourceDrift`, `moduleDataSummary`, `typesOfKind`: recommend retiring unless an Issue references them.

PROJ (about 80 entities, 3 the new keys plus these `unit-*`):

| Old entity (key `unit-...`) | Overlaps with | Suggestion |
| --- | --- | --- |
| `@876/agent-runtime CLI overview` (31bd61b9...) | `pkg-agent-runtime` | retire (or fold summary into `pkg-agent-runtime`) |
| `@876/projects SDK overview` (0ed9b1ef...) | `pkg-projects` | retire |
| `@876/projects package exports manifest` (3c2f0b35...) | `pkg-projects` | retire or keep as child of `pkg-projects` |
| `@876/projects root barrel exports` (830a6eac...) | `pkg-projects` | retire or keep as child |
| `@876/projects/contracts entrypoint` (fdf95003...) | `pkg-projects` | keep as child of `pkg-projects` |
| `Projects MCP server` (fc8f9de1...) | `pkg-projects-mcp` | retire |
| `Projects API error catalog (PROJECTS_ERRORS)` (149036885f...) | `projects-api` | keep as child of `projects-api` |
| `Delivery HTTP Router and Controller`, `Delivery Prisma Schema` | `projects-api` | keep as children of `projects-api` |
| `SDK ...` entries (Agent Sessions Resource, AI Plans and Subscriptions Resources, core delivery & usage schema contracts, fleet/machines/daemonCommands methods), `createDeliveryResource client methods`, `registerExtensionResources and client.extensions`, `Browser deliveryClient integration` | `pkg-projects` | keep as children of `pkg-projects` |
| `CLI ...` entries (Hook Event Runner, Hook HTTP Client Integration), `Antigravity (agy) harness integration`, `Claude Code orchestration permissions installer`, `Daemon safe-to-stop...`, `DaemonCommand Prisma model`, `Harness exit and startup-tail quota/auth parser` | `pkg-agent-runtime` | keep as children of `pkg-agent-runtime` |
| `MCP *` entries (live guidance, tool authorization, tool handlers, `Orchestrator planning tools`) | `pkg-projects-mcp` | keep as children of `pkg-projects-mcp` |
| `Live view v2 presence` | none | keep, but check against the retired Live views rule in AGENTS.md; likely retire if the Live view is gone |
| Migration entities (`Migration: ...`, `... migration`, `... schema additions`, `Usage ledger migration`, `Accounts & quota windows migration`, `Machines and enrollments SQL migration`, `Daemon commands table migration`, `Machine ... columns migration`) | `projects-api` | retire (migrations are history, not durable concepts) |
| Domain/rule entities (execution policy, development policy, delegation, quota windows, HeavyQueue, guidance, OperationLock, Tenant model, sign-in/OIDC, S3 storage, runtime telemetry scrubber, worker execution task links, typed Brief research workflows, issue overview timeline, Remind me action) | `projects-api` / `projects-web` | keep, attach `parent` to the matching new entity |

Scope note: all CONS pages were read (4 pages); PROJ was read in full (2 pages). The groupings above are by name only; bindings were not inspected, so move/keep calls for ambiguous names (shared helpers, `Console *` vs `Core *`) need a binding check before any change. No archive tool for Software entities was found among the listed MCP tools (`software_entity_upsert` only), so retiring may need an API or status change; that was not investigated.
