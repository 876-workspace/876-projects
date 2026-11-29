# Phase 2 route, SDK and MCP inventory

Compared the hosted package source at monorepo revision `c8d90f67da15d680d2f57b8146bd3f0a4ff11b4f` with standalone revision `b6a1e52070f887ed8da06c321ea1cf533e370fd1` plus the lane 3 changes. The hosted feature route declarations match the revision used in audit B. This is a source inventory. Runtime verification is recorded on the lane's Execution Report.

## API routes

The tables list method and path suffix. `V` is `/v1/organizations/:organizationId`. `P` is `/portal/organizations/:organizationId`.

| Family | Hosted mount | Standalone mount | Owner |
| --- | --- | --- | --- |
| Time Tracking | `V/x/time-tracking` | `V` | `apps/api/src/modules/time/time.routes.ts` |
| Project Finance | `V/x/project-finance` | `V` | `apps/api/src/modules/finance/finance.routes.ts` |
| Time and budget variance reports | `V` through the shared app | `V` | `apps/api/src/modules/reports/reports.routes.ts` |
| Contact project portal | `P/x/client-portal/projects/:projectId` | Same, when `PROJECTS_PORTAL_AUTHOR_USER_ID` is configured | `apps/api/src/modules/portal/portal.routes.ts` |
| Signed-in user project portal | `P/projects/:projectId` through the shared app | Same | Same portal router with the signed-in user grant guard |
| Customers and change control | `V/x/customers` | Same | `apps/api/src/modules/customers/customers.routes.ts` and related routers |
| Contact sign-in and engagement portal | `P/x/customers` | Same | `apps/api/src/modules/customers/contact-portal.routes.ts` |
| Delivery Library | `V/x/delivery-library` | Same | `apps/api/src/modules/delivery-library/delivery-library.routes.ts` |

### Time, Finance and project portal

| Family | Methods and suffixes | Standalone coverage |
| --- | --- | --- |
| Time entries | `GET, POST /time-entries`, `GET, PATCH, DELETE /time-entries/:timeEntryId` | All five |
| Timer | `POST /time-entries/timer/start`, `POST /time-entries/timer/stop`, `GET /time-entries/timer/current` | All three |
| Timesheets | `GET, POST /timesheets`, `GET /timesheets/:timesheetId`, `POST /timesheets/:timesheetId/submit`, `POST /timesheets/:timesheetId/approve`, `POST /timesheets/:timesheetId/reject`, `POST /timesheets/:timesheetId/recall`, `GET /timesheets/:timesheetId/events` | All eight |
| Time summary | `GET /time-summary` | Same operation |
| Budgets | `GET, POST /projects/:projectId/budgets`, `GET, PATCH, DELETE /projects/:projectId/budgets/:budgetId` | All five |
| Rates | `GET, POST /projects/:projectId/rates`, `GET, PATCH, DELETE /projects/:projectId/rates/:rateId` | All five |
| Finance summary and draft | `GET /projects/:projectId/financial-summary`, `POST /projects/:projectId/invoice-drafts` | Both, plus `GET, PUT /projects/:projectId/billing`. A linked Billing project supplies the recipient and currency when the provider exposes the lookup and local billing configuration is absent. |
| Shared reporting | `GET /reports/time`, `GET /reports/budget-variance` | Both, plus local capacity management via `GET, POST /capacity` and `PATCH, DELETE /capacity/:capacityId`. |
| Portal work | `GET /issues`, `GET /issues/:issueRef`, `GET, POST /issues/:issueRef/comments` | All four on both portal mounts |
| Portal goals | `GET /goals`, `GET /goals/:goalId`, `GET, POST /goals/:goalId/comments` | All four on both portal mounts |
| Portal discussions | `GET /discussions`, `GET /discussions/:discussionId`, `POST /discussions/:discussionId/posts` | All three on both portal mounts |
| Other portal sections | `GET /attachments`, `GET /activity`, `GET /time-by-goal`, `GET /invoices` | All four on both portal mounts |
| Signed-in user grant management | Under `V/projects/:projectId/client-grants`, `GET, POST /`, `GET, PATCH /:grantId`, `POST /:grantId/revoke` | Shared app routes |
| Shared file links | Under `V/projects/:projectId/attachment-links`, `GET, POST /`, `GET, PATCH, DELETE /:attachmentId`, `PATCH /:attachmentId/client-visibility` | Shared app routes |

### Customers and contact portal

All listed routes have the same methods and suffixes in both repositories.

| Family | Methods and suffixes |
| --- | --- |
| Customers | `POST /bootstrap`, `GET /customers`, `GET /customers/:customerId`, `GET /customer-links` |
| Customer links | `GET, POST /projects/:projectId/customers`, `PATCH, DELETE /projects/:projectId/customers/:linkId` |
| Engagements | `GET, POST /engagements`, `GET, PATCH /engagements/:engagementId`, `POST /engagements/:engagementId/transition`, `GET /engagements/:engagementId/close-readiness`, `GET, POST /engagements/:engagementId/projects`, `DELETE /engagements/:engagementId/projects/:projectId` |
| Agreements | `GET, POST /agreements`, `GET, PATCH /agreements/:agreementId`, `POST /agreements/:agreementId/transition`, `POST /agreements/:agreementId/upload`, `POST /agreements/:agreementId/execute` |
| Approvals | `GET, POST /approvals`, `GET /approvals/:approvalId`, `POST /approvals/:approvalId/decide` |
| Requests and triage | `GET, POST /requests`, `POST /requests/intake-crm`, `GET, PATCH /requests/:requestId`, `POST /requests/:requestId/disposition`, `GET /engagements/:engagementId/requests`, `GET /requests/:requestId/triage-context`, `POST /requests/:requestId/triage` |
| Scope baselines | `GET, POST /engagements/:engagementId/baselines`, `GET, PATCH /baselines/:baselineId` |
| Change orders | `GET /change-orders`, `GET, POST /engagements/:engagementId/change-orders`, `GET, PATCH /change-orders/:changeOrderId`, `POST /change-orders/:changeOrderId/transition`, `POST /change-orders/:changeOrderId/issues`, `POST /change-orders/:changeOrderId/quote`, `POST /change-orders/:changeOrderId/promote-baseline`, `GET /change-orders/:changeOrderId/estimate-context`, `POST /change-orders/:changeOrderId/estimate`, `POST /change-orders/delegation-check`, `GET /issues/:issueId/delegation-authorization` |
| Deliverables | `GET /deliverables`, `GET, POST /engagements/:engagementId/deliverables`, `GET, PATCH /deliverables/:deliverableId`, `POST /deliverables/:deliverableId/transition`, `POST /deliverables/:deliverableId/evidence/uploads`, `POST /deliverables/:deliverableId/evidence/uploads/complete` |
| Document register | `GET, POST /document-register`, `GET, PATCH, DELETE /document-register/:entryId` |
| Handover | `GET /engagements/:engagementId/handover`, `POST /engagements/:engagementId/handover/initialize`, `POST /engagements/:engagementId/handover/items`, `PATCH, DELETE /handover/items/:itemId` |
| Renewals and changelog | `GET /renewals`, `GET /engagements/:engagementId/renewals`, `GET /engagements/:engagementId/changelog` |
| Contact access management | `GET, POST /contact-access`, `PATCH /contact-access/:accessId`, `POST /contact-access/:accessId/revoke`, `POST /contact-access/:accessId/send-link` |
| Contact session | `POST /session/verify`, `POST /session/end`, `GET /me` |
| Engagement portal | `GET /engagements/:engagementId`, `GET /engagements/:engagementId/baseline`, `GET /engagements/:engagementId/change-orders`, `GET /engagements/:engagementId/deliverables`, `GET /engagements/:engagementId/changelog`, `GET, POST /engagements/:engagementId/requests`, `GET /engagements/:engagementId/documents`, `GET /engagements/:engagementId/invoices`, `POST /approvals/:approvalId/decide` |

### Delivery Library

Both routers declare the same 25 operations.

| Family | Methods and suffixes |
| --- | --- |
| Catalog | `GET /catalog`, `POST /catalog/seed` |
| Offerings | `GET, POST /offerings`, `GET, PATCH, DELETE /offerings/:id` |
| Capabilities | `GET, POST /capabilities`, `GET, PATCH, DELETE /capabilities/:id`, `POST /capabilities/:id/prices`, `DELETE /capabilities/:id/prices/:linkId`, `POST /capabilities/:id/starters`, `DELETE /capabilities/:id/starters/:linkId` |
| Selections | `GET, POST /selections`, `GET /selections/:id`, `GET /selections/:id/preview`, `POST /selections/:id/generate` |
| Resources and discovery | `GET /resources`, `POST /sync`, `POST /discovery`, `GET /projects/:projectId/pins` |

## SDK resources

Hosted extension registrations are in `packages/projects-hosted/src/extensions/sdk.ts`. Standalone registrations are in `sdk/src/client.ts` and `sdk/src/resources/customers/index.ts`.

| Family | Hosted client | Standalone client |
| --- | --- | --- |
| Time | `extensions.timeEntries`, `extensions.timesheets`, shared `reports.time` | `timeEntries`, `timesheets`, `reports.time`. All timer, entry, summary and timesheet methods have canonical equivalents. |
| Finance | `extensions.budgets`, `extensions.rates`, shared `projectBilling`, `reports.budgetVariance`, `capacity` | `budgets`, `rates`, `projectBilling`, `reports.budgetVariance`, `capacity`. Budget and rate CRUD is canonical. |
| Project portal | Shared `createProjectsPortalClient` for user grants. The hosted contact project route had no registered extension SDK resource. | `createProjectsPortalClient` for user grants and `createContactProjectPortalClient` for contact sessions, both in `@876/projects/portal`. Both expose issues, goals, comments, discussions, attachments, activity, time-by-goal and invoices. |
| Clients and sharing | Shared `clientGrants` and project attachment-link methods | Same |
| Customers, agreements and approvals | `extensions.customers`, `extensions.engagements`, `extensions.agreements`, `extensions.deliverables`, `extensions.approvals` | `customers`, `engagements`, `agreements`, `deliverables`, `approvals` |
| Requests and change control | `extensions.clientRequests`, `extensions.scopeBaselines`, `extensions.changeOrders` | `clientRequests`, `scopeBaselines`, `changeOrders` |
| Contacts and engagement portal | `extensions.contactAccess`, `extensions.contactPortal` | `contactAccess`, `contactPortal` |
| Document register, handover, renewals and changelog | `extensions.documentRegister`, `extensions.handover`, `extensions.renewals`, `extensions.changelog` | `documentRegister`, `handover`, `renewals`, `changelog` |
| Delivery Library | `extensions.deliveryLibrary` | `deliveryLibrary` |

## MCP tools

Hosted registrations are in `packages/projects-hosted/src/extensions/mcp.ts`. Standalone registers the canonical operations in `mcp/src/tool-definitions.ts`, `mcp/src/customers-tools.ts` and `mcp/src/delivery-library-tools.ts`.

| Family | Hosted tool | Standalone operation |
| --- | --- | --- |
| Time | `time_entries_list` | `time_entry.list` |
| Time | `time_entry_create` | `time_entry.create` |
| Time | `time_summary` | `time_summary.get` |
| Time | `report_time` | `report.get_time` |
| Finance | `report_budget_variance` | `report.get_budget_variance` |
| Requests | `customers.get_triage_context` | `client_request.get_triage_context` |
| Requests | `customers.draft_request_triage` | `client_request.draft_triage` |
| Change orders | `customers.get_estimate_context` | `change_order.get_estimate_context` |
| Change orders | `customers.draft_change_order_impact` | `change_order.draft_impact` |
| Change orders | `customers.check_issue_delegation` | `issue.check_client_delegation` |
| Document register | `customers.document_register_list`, `customers.document_register_retrieve`, `customers.document_register_create`, `customers.document_register_update`, `customers.document_register_delete` | `document_register.list`, `document_register.get`, `document_register.create`, `document_register.update`, `document_register.delete` |
| Delivery Library | No hosted tool pack | `delivery_library.get_catalog`, `delivery_library.list_resources`, `delivery_library.get_project_pins`, `delivery_library.list_selections`, `delivery_library.preview_selection`, `delivery_library.generate_discovery`, `delivery_library.sync`, `delivery_library.generate_selection` |
| Project portal, contact portal, agreements, approvals, deliverables, handover, renewals and changelog | No dedicated hosted tools | No dedicated standalone tools |

The MCP operation catalog records the five Time and Finance legacy names. The Customers and document register aliases resolve to their canonical operations in the registry and use the same authorization policy.

## Web and guidance

- Time uses `/time`, `/time/approvals`, `/projects/:projectId/time` and `/reports/time`. The canonical UI covers weekly entries, timer start/stop/discard, submission, approvals and project time.
- Finance uses `/reports/budget-variance` and `/projects/:projectId/finance` with budget, rate and billing editors. External invoice and profitability actions depend on Billing capabilities.
- `/projects/:projectId/x/client-portal` manages Billing contact grants. The tab requires Customers, Client Portal and Projects read access. The owning API filters direct project grants by readable project IDs and checks writable project scope for mutations.
- `/portal/:projectId` serves the signed-in user portal. `/portal/contact/:organizationId` serves contact sign-in and engagement views. The contact project API uses live ContactAccess for the session's Billing customer on every request. Writes require the comment capability, and invoice reads require the invoice capability and show only invoices for that customer.
- The standalone Customers and Delivery Library modules supply the two guidance sources previously registered by the hosted API manifest. The hosted Time, Finance and project portal packages contribute no dedicated guidance source.

## Remaining gaps and rollout verification

- Hosted extension callers that still use `V/x/time-tracking`, `V/x/project-finance`, SDK `client.extensions.*`, or the Time and Finance MCP operation names in the hosted column need to switch to the canonical surfaces above. The contact project URL carries the contact session.
- Contact mail delivery is still optional at the Customers service boundary. The default standalone assembly and the prior hosted manifest do not inject a mailer. A deployment needs a scoped mail adapter to send sign-in links. The API continues to invalidate undelivered tokens and report the delivery failure.
- The contact project API and its SDK client are available to contact-session consumers. The contact-session browser shell continues to expose engagement views. The signed-in project portal uses the independent user-grant flow.
- The configured hosted Billing/Storage/mail services and deployment profiles require live integration verification. The bounded Billing fallback reads one scoped page and fails closed if a missing match could be on a later page.
- The [Phase 2 migration rehearsal](phase2-migration-rehearsal.md) records the empty database and standalone upgrade checks.

## Build proof

The standalone proof used a Git archive of `43773c64` and a fresh frozen pnpm install. The archive contained only this repository and its workspace packages. Builds ran with `PROJECTS_SCHEMA_EXTENSIONS_DIR`, all four private provider and extension entrypoint variables, and `NODE_PATH` unset. Prisma generation also ran with the database URL variables unset.

| Command run through `eight76 heavy` | Observed result |
| --- | --- |
| `pnpm install --frozen-lockfile` | Passed. Public registry dependencies and the in-repository workspaces installed. |
| `pnpm generate` | Passed. Prisma 7.9.1 generated its client from the committed schema. |
| `pnpm build:api` | Passed. Prisma generation and the Express tsup build completed. |
| `pnpm --filter @876/projects-mcp build` | Passed. The MCP server and CLI entrypoints bundled. |

### Finishing pass at `c19045ce`

Run on foxy-boxy in a detached checkout of the branch, one `eight76 heavy` job at a time, with `PROJECTS_SCHEMA_EXTENSIONS_DIR` and the provider and extension entrypoint variables unset. The worker memory cgroup is about 1.9 GB.

| Command | Observed result |
| --- | --- |
| `NODE_OPTIONS=--max-old-space-size=2560 pnpm build:next` | **Failed at the Next.js type-check step.** Webpack compiled successfully (11.8 min), then `Running TypeScript ...` ran out of heap (`FATAL ERROR: Ineffective mark-compacts near heap limit`). This is a memory limit, not a reported type error. Not retried with a larger heap. |
| API typecheck, `pnpm dlx @typescript/native-preview --noEmit` on `apps/api` | 241 diagnostics, none introduced by this branch (below). |

Notes on the API typecheck:

- `tsgo` rejects `"baseUrl"` (TS5102). The check used a temporary copy of `apps/api/tsconfig.json` without that line, since `paths` are already relative; the copy was deleted afterwards. The `baseUrl` entry in the committed config still works with `tsc` and was left alone.
- Without a generated Prisma client the run reports 2,273 diagnostics, almost all cascading from the missing `db/generated/prisma` module. Run `pnpm generate` first. It reports 241.
- The default `tsgo` run was killed by the cgroup at about 1.9 GB. `GOMEMLIMIT=1400MiB GOGC=50` with `--singleThreaded` completes.

Classification against `origin/main` (`1c5e7e74`), using a separate worktree with its own frozen install and generated client, same command and flags: main reports 239 diagnostics. Compared by file, code and message with line numbers removed, the branch has no diagnostic that main lacks, except two `TS18047: 'parsed.plan' is possibly 'null'` in `delivery/delivery.plan-import.ts`. The branch does not change that file since the merge base; main has since edited it, so that difference comes from main's newer code, not from this branch. Five branch-changed files carry diagnostics (`agent-session.service.ts`, `delivery.context-service.ts`, `delivery.repository.ts`, `guidance.service.ts`); each has a matching diagnostic on main. The remaining diagnostics are in files the branch does not change, mostly tests and the reviews, guidance and delivery modules.

Result: no diagnostics to fix on this branch, so no source files changed. The 239 on main are existing debt, not a Phase 2 blocker for the API.

### Web build on hostbox (2026-11-29)

The standalone web build (`next build --webpack`, provider and extension variables unset) was tried on hostbox in a scratch copy under a 3 GB cgroup cap, at low CPU and I/O priority, to protect the live services. It exceeded 3 GB in the webpack compile, even with one CPU and no separate build worker, and the separate `tsgo` typecheck also exceeded 3 GB. The live 876-projects units stayed active throughout. The web build needs more than 3 GB, which hostbox cannot spare while serving production. The Phase 5 cutover build on hostbox (serial and uncapped, the same path the current deploy already uses) is therefore the web build proof. A failed build stops the deploy before the switch.
