# Projects resource operation completeness audit

## Outcome

The API and SDK expose a broad CRUD surface for the main work resources, with Plan deletion the confirmed API/SDK gap. The largest remaining operation gaps are in MCP and the CLI: MCP has focused tools for Issues, Goals and Initiatives, but most configuration resources have no corresponding actions; the CLI is an operator and agent runtime with only a few resource commands, not a general CRUD client. The web app has broad list, detail and create screens. Initiatives lack dedicated edit and delete routes, and several settings resources rely on in-page controls rather than distinct edit routes.

Customers is a special case. Customer records are read from Billing, which owns their mutations. Projects exposes customer and engagement reads and manages its own linked delivery records. A Customers load error is consistent with a failed Billing lookup: `listCustomers` forwards Billing errors, and the Billing adapter returns `projects/billing-unavailable` when its customer-list operation is missing or fails. The supplied assignment does not include an error code or reproduction, so the exact cause remains unverified.

## Scope and method

I enumerated the Prisma models in `apps/api/prisma/schema/*.prisma` and the API modules in `apps/api/src/modules/`. I treated the user-facing resources exposed by those modules as the CRUD inventory. Supporting models such as events, revisions, link rows, snapshots and delivery attempts are grouped under their owning resource; internal runtime, authorization and telemetry records are not presented as independently user-managed CRUD resources. `apps/api/src/db/index.ts` only initializes Prisma; the model definitions are in `apps/api/prisma/schema/`.

The table records missing operations, rather than repeating every operation that exists. `C`, `R`, `U` and `D` mean create, read, update and delete/archive. `—` means no gap found in the inspected source; `n/a` means the operation is not owned by that surface or is not a meaningful standalone operation. Screen gaps call out missing route-level screens; in-page controls were not inferred from route names. A finding marked unverified was not reproduced at runtime. Evidence paths name the inspected owners and representative entry points.

## Findings

### Resource by operation

| Resource | API gaps | SDK gaps | MCP gaps | CLI gaps | Screen gaps | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| Issues, comments, relations and dependencies | — | — | D (no issue delete operation) | C/R/U/D (no general Issue CRUD command) | — | `apps/api/src/modules/issues/issues.routes.ts`; `sdk/src/resources/issues.ts`; `mcp/src/operations/catalog.ts`; `src/app/(app)/issues/` |
| Goals and goal comments, fields and dependencies | — | — | — | C/R/U/D (no general Goal CRUD command) | — | `apps/api/src/modules/work-structure/`; `sdk/src/resources/goals.ts`; `mcp/src/goal-tools.ts`; `src/app/(app)/goals/` |
| Initiatives, labels, project links and updates | — | — | D (list/get/create/update/link/unlink exist) | C/R/U/D (no Initiative command) | U/D dedicated routes not found; in-page controls unverified | `apps/api/src/modules/initiatives/initiatives.routes.ts`; `sdk/src/resources/initiatives.ts`; `mcp/src/initiative-tools.ts`; `src/app/(app)/initiatives/` |
| Projects, members, teams, dependencies, custom fields and templates | — | — | D (project list/get/create/update exist) | C/R/U/D (the `projects` CLI command is operator configuration, not project CRUD) | — | `apps/api/src/modules/projects/`; `sdk/src/resources/projects.ts`; `mcp/src/operations/catalog.ts`; `cli/src/operator/projects.ts`; `src/app/(app)/projects/` |
| Teams, memberships, group bindings and cycle settings | — (retirement/restore, not hard delete) | — | C/R/U/D (no Team operations found) | C/R/U/D (no Team CRUD command) | — | `apps/api/src/modules/teams/teams.routes.ts`; `sdk/src/resources/teams.ts`; `mcp/src/operations/catalog.ts`; `src/app/(app)/settings/teams/` |
| Cycles | — | — | C/U/D (only `cycle.list` and `cycle.get`) | C/R/U/D (no Cycle command) | D dedicated route not found; in-page controls unverified | `apps/api/src/modules/teams/teams.routes.ts`; `sdk/src/resources/cycles.ts`; `mcp/src/operations/catalog.ts`; `src/app/(app)/cycles/` |
| Labels | — | — | U/D (MCP has create and list) | R/U/D (CLI only has `labels create`) | U/D dedicated routes not found; in-page controls unverified | `apps/api/src/modules/labels/labels.routes.ts`; `sdk/src/resources/labels.ts`; `mcp/src/operations/catalog.ts`; `cli/src/operator/labels.ts`; `src/app/(app)/labels/` |
| Workflow states and work item types | — | — | C/R/U/D (no operations found) | C/R/U/D (no commands found) | Dedicated create/edit/delete routes not found; settings pages exist, in-page controls unverified | `apps/api/src/modules/work-structure/work-structure.routes.ts`; `apps/api/src/modules/teams/teams.routes.ts`; `sdk/src/resources/workflows.ts`; `sdk/src/resources/workflow-states.ts`; `src/app/(app)/settings/workflows/`, `workflow-states/`, `work-item-types/` |
| Custom fields and custom field values | — | — | C/R/U/D (no operations found) | C/R/U/D (no commands found) | Dedicated create/edit routes not found; the settings page exists, in-page controls unverified | `apps/api/src/modules/custom-fields/`; `sdk/src/resources/custom-fields.ts`; `sdk/src/resources/custom-field-values.ts`; `src/app/(app)/settings/custom-fields/page.tsx` |
| Custom modules, fields, records and record values | — | — | C/R/U/D (no operations found) | C/R/U/D (no commands found) | Dedicated record CRUD routes not found; module list/new/detail routes exist, record controls unverified | `apps/api/src/modules/custom-modules/`; `sdk/src/resources/custom-modules.ts`; `src/app/(app)/settings/custom-modules/`; `src/app/(app)/projects/[projectId]/m/[moduleKey]/page.tsx` |
| Project and issue templates | — | — | C/U/D (MCP has `template.list` and `template.get`) | C/R/U/D (no template command) | — | `apps/api/src/modules/templates/templates.routes.ts`; `sdk/src/resources/issue-templates.ts`; `sdk/src/resources/project-templates.ts`; `mcp/src/operations/catalog.ts`; `src/app/(app)/settings/templates/` |
| Webhook endpoints and deliveries | — | — | C/R/U/D (no webhook endpoint actions found) | C/R/U/D (no webhook command) | — | `apps/api/src/modules/integration/integration.routes.ts`; `sdk/src/resources/webhook-endpoints.ts`; `src/app/(app)/settings/webhooks/` |
| Customer records | n/a (Billing-owned writes; Projects routes list/get) | n/a (SDK lists/gets; mutation belongs to Billing) | C/R/U/D (no general customer CRUD; focused triage/document-register tools only) | C/R/U/D (no Customers command) | Create/edit/delete are intentionally absent from Projects; Billing is the owner | `apps/api/src/modules/customers/customers.routes.ts`; `apps/api/src/modules/customers/customers.service.ts`; `sdk/src/resources/customers/customers.ts`; `mcp/src/customers-tools.ts`; `src/app/(app)/x/customers/[[...path]]/page.tsx` |
| Engagements, requests, baselines, change orders, approvals, deliverables, agreements, renewals and handover | — | — | C/R/U/D (only focused triage context, draft and document-register actions) | C/R/U/D (no Customers operations command) | No dedicated route per record type: organization pages use the Customers catch-all route; underlying forms/actions were not exhaustively audited | `apps/api/src/modules/customers/*.routes.ts`; `sdk/src/resources/customers/`; `mcp/src/customers-tools.ts`; `src/features/customers/pages/customers-org-page.tsx` |
| Plans, phases, decisions and feedback | D (Plan delete route not found) | D (no Plan delete method found) | D (Plan and Decision delete operations absent) | C/R/U/D direct CRUD (CLI supports plan import/export/reconcile only) | D (delete screen/control not established) | `apps/api/src/modules/plans/plans.routes.ts`; `sdk/src/resources/plans.ts`; `mcp/src/operations/catalog.ts`; `cli/src/plans.ts`; `src/app/(app)/projects/[projectId]/plans/` |
| Runs, Briefs, Executions and RunTasks | — | — | D (Run delete absent; Brief CRUD exists; execution/task operations are lifecycle actions) | C/R/U/D direct CRUD (CLI manages launch, wait, resume and finalize lifecycles) | — | `apps/api/src/modules/delivery/`; `apps/api/src/modules/run-tasks/`; `sdk/src/resources/delivery.ts`; `mcp/src/operations/catalog.ts`; `cli/src/cli.ts`; `src/app/(app)/runs/` |
| Releases, release units and change entries | — | — | D (release get/prepare/update and impact tools exist; delete absent) | D (release/deploy commands manage preparation and publication, not deletion) | Dedicated release edit route not found; detail and unit pages exist | `apps/api/src/modules/releases/releases.routes.ts`; `sdk/src/resources/releases.ts`; `mcp/src/operations/catalog.ts`; `cli/src/release.ts`; `src/app/(app)/projects/[projectId]/releases/` |
| Budgets, rates and project billing | — | — | C/R/U/D (no finance operations found) | C/R/U/D (no finance command) | — | `apps/api/src/modules/finance/finance.routes.ts`; `sdk/src/resources/budgets.ts`; `sdk/src/resources/rates.ts`; `src/app/(app)/projects/[projectId]/finance/` |
| Time entries and timesheets | — | — | U/D (MCP has `time_entry.create` and `time_entry.list`) | C/R/U/D (no time CRUD command) | — | `apps/api/src/modules/time/`; `sdk/src/resources/time-entries.ts`; `sdk/src/resources/timesheets.ts`; `mcp/src/operations/catalog.ts`; `src/app/(app)/time/` |
| Docs pages, teamspaces and revisions | — | — | U/D for page lifecycle (MCP documentation tools cover collection/requirements, not a complete page CRUD surface) | C/R/U/D (no Docs CRUD command) | — | `apps/api/src/modules/docs/`; `sdk/src/resources/docs.ts`; `sdk/src/resources/docs-teamspaces.ts`; `mcp/src/docs-unit-tools.ts`; `src/app/(app)/projects/[projectId]/docs/`, `src/app/(app)/settings/docs-teamspaces/` |
| Saved views, status updates, discussions and followers | — | — | C/R/U/D (no complete CRUD actions found) | C/R/U/D (no commands found) | Standalone saved-view management screen not found; discussion pages exist | `apps/api/src/modules/coordination/`; `apps/api/src/modules/discussions/`; `apps/api/src/modules/collaboration/`; `sdk/src/resources/saved-views.ts`; `sdk/src/resources/status-updates.ts`; `sdk/src/resources/discussions.ts`; `src/app/(app)/projects/[projectId]/discussions/` |
| Automation rules and notification preferences | — | — | C/R/U/D (no full rule/preference CRUD tools found) | C/R/U/D (no commands found) | — | `apps/api/src/modules/automation/`; `apps/api/src/modules/preferences/`; `sdk/src/resources/automation-rules.ts`; `sdk/src/resources/preferences.ts`; `src/app/(app)/settings/automation/`, `notifications/page.tsx` |
| Integrations and client grants | — | — | C/R/U/D (no management tools found) | C/R/U/D (setup/doctor commands configure local MCP connections, not integration CRUD) | — | `apps/api/src/modules/integration/`; `apps/api/src/modules/portal/client-grants.routes.ts`; `sdk/src/resources/integration-clients.ts`; `sdk/src/resources/client-grants.ts`; `src/app/(app)/settings/integrations/` |
| AI catalog, agent configuration, sessions, captures, claims and execution requests | n/a (catalog sync and session lifecycle actions, not uniform CRUD) | — | C/R/U/D (no full catalog/session CRUD surface) | C/R/U/D direct CRUD (CLI offers launch, claim, wait, resume and account/runtime commands) | — | `apps/api/src/modules/ai-catalog/`, `agent-configuration/`, `agent-sessions/`, `captures/`, `issue-claims/`, `execution-requests/`; `sdk/src/resources/agent-sessions.ts`, `sdk/src/ai-catalog/`; `mcp/src/agent-session-tools.ts`, `claim-tools.ts`; `cli/src/cli.ts`; `src/app/(app)/runs/`, `agents/` |
| Software entities, glossary, knowledge and delivery library | — | — | C/R/U/D (no complete entity/document CRUD surface) | C/R/U/D (no resource CRUD commands) | Dedicated screens vary by entity; glossary, software and Docs routes exist | `apps/api/src/modules/software/`, `glossary/`, `delivery-library/`; `sdk/src/resources/software.ts`, `knowledge.ts`, `delivery-library/`; `mcp/src/software-tools.ts`, `knowledge-tools.ts`, `delivery-library-tools.ts`; `src/app/(app)/projects/[projectId]/software/`, `glossary/`, `docs/` |
| Code links, external work items and GitHub synchronization | n/a (provider-synced records and callbacks) | — | C/R/U/D direct CRUD (MCP exposes focused code/GitHub actions) | C/R/U/D resource CRUD (CLI records attribution and manages repos, not work-item CRUD) | — | `apps/api/src/modules/code/`, `development-links/`, `external-work-items/`; `sdk/src/resources/code.ts`, `development-links.ts`, `external-work-items.ts`; `mcp/src/code-tools.ts`, `github-tools.ts`; `cli/src/commits.ts`, `operator/repos.ts`; `src/app/(app)/projects/[projectId]/code/` |
| Reports, metrics, dashboards, statistics, health and calendar | n/a (queries and generated views, not uniform CRUD) | — | C/R/U/D (MCP has report queries; saved report/view administration is incomplete) | C/R/U/D (no report/metric CRUD command) | — | `apps/api/src/modules/reports/`, `metrics/`, `statistics/`, `home-dashboard/`, `health/`, `calendar/`; `sdk/src/resources/reports.ts`, `metrics.ts`, `home-dashboard.ts`, `calendar.ts`; `mcp/src/metric-tools.ts`; `src/app/(app)/reports/`, `dashboards/`, `calendar/` |
| Imports, exports, attachments, reactions, reviews, guidance and local access | n/a (job, artifact and lifecycle endpoints vary by resource) | — | C/R/U/D (MCP has selected research, guidance, review and attachment operations, not a complete CRUD set) | C/R/U/D (CLI has knowledge/software sync and local setup, not full CRUD) | — | `apps/api/src/modules/imports/`, `exports/`, `record-attachments/`, `reactions/`, `reviews/`, `guidance/`, `local-access/`; matching `sdk/src/resources/` clients; `mcp/src/record-attachments-tools.ts`, `review-tools.ts`, `guidance-tools.ts`; `src/app/(app)/settings/imports/`, `runs/`, `projects/` |
| Tenants, auth sessions, host services, module state and platform access | n/a (session and platform operations span service owners) | — | C/R/U/D (no tenant/session administration CRUD tools found) | C/R/U/D direct CRUD (CLI supports sign-in/setup and host operation, not tenant CRUD) | User and access settings exist; no general tenant administration screen found | `apps/api/src/modules/tenants/`, `auth/`, `host-services/`, `module-state/`, `local-access/`; `sdk/src/resources/tenants.ts`, `sdk/src/host-services.ts`; `src/app/(app)/settings/users/`, `settings/integrations/` |

## Missing screens

- Initiatives have list, detail and create routes, but no dedicated edit or delete route under `src/app/(app)/initiatives/`. The detail component may expose inline actions; that was not verified. API and SDK update/delete support exists.
- Cycles have list, detail, create and edit routes but no dedicated delete route under `src/app/(app)/cycles/`; any in-page delete control was not verified.
- Labels have list and create routes but no dedicated detail/edit routes under `src/app/(app)/labels/`. The list page may expose inline editing or deletion; this was not verified.
- Workflow states, work item types and custom fields have settings pages, but no separate create/edit/delete page routes. In-page controls were not inspected deeply enough to claim those actions are absent.
- Custom module records use the dynamic project module route. The route exists, but this pass did not establish the create/edit/delete controls for each generated module.
- Releases have list, unit and detail screens, but no dedicated release edit route. The API supports release update and delete; whether detail-page controls expose them is unverified.

## Missing SDK, MCP and CLI functions

### SDK

Plan deletion is the confirmed core SDK gap: `sdk/src/resources/plans.ts` has no delete method, and `apps/api/src/modules/plans/plans.routes.ts` has no delete route. Matching resource clients otherwise exist for Issues, Goals, Initiatives, Projects, Teams, Cycles, Labels, workflows, custom fields/modules, templates, releases, Customers, time, webhooks, finance and Docs. Some resources are intentionally read-only in Projects because another service owns mutation, including Billing-owned customers.

### MCP

- Cycles expose list/get only (`mcp/src/operations/catalog.ts`); create, update and delete are absent.
- Labels expose create/list only; update and delete are absent.
- Project and initiative tools lack delete operations. Initiative list/get/create/update/link/unlink are present in `mcp/src/initiative-tools.ts`.
- Teams, workflow states, work item types, custom fields, custom modules, webhooks, finance, automation rules and integration management have no corresponding resource CRUD operations in the MCP operation catalog.
- Templates expose list/get only. Time entries expose create/list only. Plans and decisions do not expose delete operations. Runs and Briefs also lack delete actions; their lifecycle tools are not generic CRUD.
- Customers MCP tools provide a narrow set of triage/context and document-register actions; they do not provide general CRUD for customers or the related engagement records.
- Issue deletion is available through the API and SDK, but no `issue.delete` MCP operation exists. The MCP Issue tools support create/get/list/update and related issue workflows.

### CLI

The CLI command surface in `cli/src/cli.ts` is centered on agent sessions, fleet/runtime, delegation, release operations, planning-folder import/export/reconciliation, and operator commands. It does not provide generic CRUD for Issues, Goals, Initiatives, Projects, Teams, Cycles, workflow configuration, custom data, templates, Customers, finance, time, Docs, integrations or webhooks. `eight76 labels` only creates labels (`cli/src/operator/labels.ts`); `eight76 projects` manages operator project configuration (`cli/src/operator/projects.ts`), not Projects resources. Plan and release commands are lifecycle-specific rather than full CRUD.

## Customers error findings

**Suspected: the displayed error is returned by a failed Billing customer lookup.** The organization Customers route loads the page through `CustomersOrgPage` (`src/app/(app)/x/customers/[[...path]]/page.tsx:17-24`). The loader calls `ctx.client.customers.list` and turns the SDK result error or a thrown exception into the page's error state (`src/features/customers/data/loaders.ts:85-104`). The API's `listCustomers` service delegates to Billing and forwards its error (`apps/api/src/modules/customers/customers.service.ts:535-553`). The Billing adapter emits `projects/billing-unavailable` if the Billing customer-list method is absent or returns/throws an error (`apps/api/src/modules/customers/billing.ts:286-318`). The UI then renders the load error (`src/features/customers/pages/customers-org-page.tsx:199-210`).

This establishes a plausible error path, not the environment's actual failure. The task prohibited running the app, and no response code/message or error capture was supplied. The error remains **unverified**; inspect the displayed error code and the Billing response to distinguish an unavailable Billing client from authorization, tenant, or data errors.

## Sources

Source evidence is the checked-in code, not external research. The table cites representative route, SDK, MCP, CLI and screen owners for each grouped resource. The schema baseline is `apps/api/prisma/schema/*.prisma`; API registration is implemented in `apps/api/src/modules/**`. No external sources were used.

## Proposed Issues

These are proposals only; no Issues were created because this assignment delivers the audit report for review.

| Proposed title | Resource and kind | Evidence |
| --- | --- | --- |
| Add cycle management tools to MCP | Cycles; missing MCP create/update/delete | `mcp/src/operations/catalog.ts` has only `cycle.get` and `cycle.list` |
| Update and delete labels through MCP and CLI | Labels; missing MCP update/delete and CLI read/update/delete | `mcp/src/operations/catalog.ts`; `cli/src/operator/labels.ts` |
| Manage teams and workflow configuration through MCP | Teams, workflows and work item types; missing MCP operations | `mcp/src/operations/catalog.ts`; `apps/api/src/modules/teams/teams.routes.ts`; `apps/api/src/modules/workflows/` |
| Manage custom data through MCP | Custom fields and modules; missing MCP CRUD | `apps/api/src/modules/custom-fields/`; `apps/api/src/modules/custom-modules/`; no matching operation entries found |
| Add initiative edit and delete screens | Initiatives; missing dedicated screen routes | `src/app/(app)/initiatives/` has list, detail and new pages; API/SDK mutation methods exist |
| Add resource CRUD commands to the CLI | Work resources; missing general CRUD command coverage | `cli/src/cli.ts`; `cli/src/operator/labels.ts`; `cli/src/operator/projects.ts` |

## Recommendation

Prioritize MCP coverage for Cycles, Teams, workflow configuration, labels and custom data, using the existing SDK resource clients. Add route-level Initiative edit/delete UX after confirming whether its detail page intentionally handles those actions inline. Keep Customers mutation in Billing; first diagnose the runtime error from its returned code before proposing a Projects-side fix.

## Uncertainty

- No app, tests, builds or lint commands were run, as required by the Brief.
- Route existence was used as evidence for screens, but in-page actions were not exhaustively inspected. Any table entry limited to route-level gaps says so.
- The Customers error was not reproduced and its runtime code/message is unknown.
- “No operation found” means no matching public operation was found in the inspected MCP/CLI catalogs and command registrations; it does not rule out an undocumented path outside those surfaces.

## Verification

| Check | Result |
| --- | --- |
| Enumerate Prisma models and API module directories | Observed `apps/api/prisma/schema/*.prisma` and `apps/api/src/modules/*`; route-backed public resources are represented in the table, with support/event/link models grouped under owners. |
| Match SDK, MCP and CLI resources | Observed matching SDK clients, MCP operation catalog entries and CLI command registrations for the cited paths. |
| Match screen routes | Observed route files for listed list/detail/create/edit paths; absent route claims are limited to the route tree and are labeled where inline controls are unverified. |
| Inspect Customers error path | Observed Billing delegation and UI error handling; runtime reproduction not run. |
| Tests, builds and lint | Not run: the Brief prohibits running them. |
