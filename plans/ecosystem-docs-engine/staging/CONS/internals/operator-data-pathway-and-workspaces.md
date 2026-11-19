---
title: Operator data pathway, workspace registry, and cross-org lists
summary: Five-joint operator capability architecture, APP_WORKSPACES registration, parallel sidebar slots, and cross-tenant list contracts in Console.
layer: internals
kind: architecture
sources:
  - apps/console/src/features/orgs/app-workspaces.ts
  - apps/console/src/features/orgs/workspace-contexts.ts
  - apps/console/src/features/orgs/workspace-return.ts
  - apps/console/src/lib/console/app-sections.ts
  - apps/console/src/lib/clients/crm/index.ts
  - apps/console/next.config.ts
  - apps/crm-api/src/modules/requests/requests.repository.ts
  - apps/crm-api/src/modules/requests/requests.routes.ts
replaces:
  - /root/projects/876/docs/architecture/017-console-app-data-management.md
  - /root/projects/876/docs/console-workspaces.md
---

# Operator data pathway, workspace registry, and cross-org lists

Console follows one architectural rule across all product data surfaces: **one capability, implemented once by the owning service, routed at as many tiers as it has legitimate callers.** Console always calls the **operator tier**, never an integration tier or customer-owned grant.

## The five-joint operator pathway

Every product or service capability reaches Console through five thin joints without duplicating domain logic:

1. **Owning capability:** Business logic implemented once in the owning API service (`apps/*-api`).
2. **Operator route:** Organization-scoped (`/v1/organizations/:organizationId/<resource>`) or unscoped cross-organization (`GET /v1/<resource>`) route pointing at the same controller/service function behind the service's operator/internal guard (`requireInternal`).
3. **Typed tier client:** Operator/admin client exported by the owning SDK package (`@876/billing`, `@876/crm`, `@876/platform`, `@876/projects-hosted`, etc.).
4. **Console domain client module:** Composed under `apps/console/src/lib/clients/<domain>/` (`account`, `billing`, `communications`, `crm`, `personalization`, `platform`, `projects`, `storage`, `widgets`, `widgets-member`, `work`, `workspace`) — never a monolithic `$876` aggregator.
5. **Console surface:** RSC pages and thin same-origin route handlers that check Console RBAC permissions before invoking the domain client module.

## Cross-organization operator list contract

{% rule id="cons-cross-org-list-contract" name="Cross-organization operator lists" status="specified" %}
Cross-organization operator endpoints use an unscoped path (`GET /v1/<resource>`), reuse the same soft-delete-safe filter builder (`deletedAt: null`) and bounded cursor pagination (`limit`, `starting_after`), attach each row's owning `organizationId`, and authenticate with the service's existing operator guard.
{% source path="apps/crm-api/src/modules/requests/requests.repository.ts" symbol="listAcrossOrganizations" role="owner" /%}
{% source path="apps/crm-api/src/modules/requests/requests.routes.ts" symbol="createOperatorRequestsRouter" role="enforcer" /%}
{% decision id="ADR-017" status="accepted" /%}
{% /rule %}

The canonical reference implementation is `GET /v1/requests` in `apps/crm-api`, consumed through `createCrmOperatorClient().requests.listAcrossOrganizations()`, wrapped in Console's CRM domain client, and rendered at `apps/console/src/app/(app)/requests/all/page.tsx` with `ViewHeading` and a `Suspense` boundary around `DataTableSkeleton`.

## Tenant-direction invariants

Console separates three request surfaces that all query CRM request records:

| Console route | Target organization | Meaning |
| --- | --- | --- |
| `/requests` | 876's own organization ID | Requests raised with 876's internal CRM service workspace. |
| `/orgs/[slug]/support` | Customer org filtered against 876's workspace | What that customer organization raised with 876. |
| `/workspace/[orgSlug]/crm/...` | Customer org's own CRM tenant | Records inside that customer's own CRM workspace. |

## Registering a product workspace (`APP_WORKSPACES`)

`apps/console/src/features/orgs/app-workspaces.ts` declares `APP_WORKSPACES` as plain serializable data (string `iconKey` values resolved client-side):

- **`876-projects` (`key: 'projects'`)**: imports `projectsWorkspaceSections` and `projectsNavigation` from `@876/projects-hosted/navigation`.
- **`876-billing` (`key: 'billing'`)**: imports `billingNavigation` from `@876/billing/navigation`.
- **`876-invoice` (`key: 'invoice'`)**: imports `invoiceNavigation` from `@876/billing/navigation`.
- **`876-crm` (`key: 'crm'`)**: declares static sections unfiltered (`navigationGroups` not yet extracted to a shared contract package).

URL construction must always use `workspaceBase(orgSlug, workspaceKey)` and `workspaceIndex(orgSlug)` — never string concatenation.

### Parallel navigation slots

Desktop (`@sidebar/workspace/[orgSlug]/[...section]/page.tsx`) and mobile (`@mobilenav/workspace/[orgSlug]/[...section]/page.tsx`) both call `resolveWorkspaceContexts` (`apps/console/src/features/orgs/workspace-contexts.ts`). Both slots deliberately use a required catch-all (`[...section]`) rather than an optional catch-all (`[[...section]]`) so `/workspace/[orgSlug]` retains the platform navigation rail via `default.tsx`.

### Adding a new workspace or all-organization app section

1. **Workspace:** Add an `AppWorkspace` entry to `APP_WORKSPACES`, ensure every `iconKey` is registered in `apps/console/src/components/shell/nav-icons.tsx` and mapped in `apps/console/src/features/orgs/components/workspace-icon.tsx`, add `apps/console/src/app/(app)/workspace/[orgSlug]/<key>/layout.tsx` exporting `createWorkspaceLayout('<key>')`, and implement section pages.
2. **All-organization app tabs:** Register contributed sections in `CONTRIBUTIONS` (`apps/console/src/lib/console/app-sections.ts`) gated by an `available()` environment check (wired for `876-invoice` via `BILLING_API_URL` and `876-projects` via `PROJECTS_API_URL`) and render shared record lists with `{ kind: 'platform' }`.

## Used by

{% used-by targets=["guide:CONS/console-workspaces"] %}
- Console workspace layouts, `@sidebar`/`@mobilenav` slots, and app record tabs (`apps/console/src/app/(app)/workspace/[orgSlug]/`, `apps/console/src/app/(app)/apps/[slug]/`).
- Console CRM request queues (`apps/console/src/app/(app)/requests/`).
{% /used-by %}

## Implementation and decisions

{% source path="apps/console/src/features/orgs/app-workspaces.ts" symbol="APP_WORKSPACES" role="owner" /%}
{% source path="apps/console/src/features/orgs/workspace-contexts.ts" symbol="resolveWorkspaceContexts" role="owner" /%}
{% source path="apps/console/src/features/orgs/workspace-return.ts" symbol="resolveWorkspaceReturn" role="enforcer" /%}
{% source path="apps/console/src/lib/console/app-sections.ts" symbol="CONTRIBUTIONS" role="owner" /%}
{% source path="apps/console/next.config.ts" symbol="redirects" role="enforcer" /%}
{% decision id="ADR-017" summary="Managing an organization's app data from Console" status="accepted" /%}
