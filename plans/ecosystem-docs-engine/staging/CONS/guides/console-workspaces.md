---
title: Console workspaces and organization app data
summary: Inspect and manage an organization's product records from top-level Console workspaces or across all organizations from app records.
layer: guides
kind: feature
sources:
  - apps/console/src/features/orgs/app-workspaces.ts
  - apps/console/src/features/orgs/workspace-return.ts
  - apps/console/src/features/orgs/workspace-contexts.ts
  - apps/console/next.config.ts
  - apps/console/src/lib/console/app-sections.ts
  - apps/console/src/app/(app)/requests/all/page.tsx
replaces:
  - /root/projects/876/docs/console-workspaces.md
  - /root/projects/876/docs/architecture/017-console-app-data-management.md
---

# Console workspaces and organization app data

## In plain words

A **workspace** is the operator view of one organization's live data inside a specific 876 product (such as 876 Invoice, 876 Billing, 876 CRM, or 876 Projects). Console also provides **all-organization record views** so operators can inspect records across every tenant at once without switching organizations one by one.

## How to use it

### Open a single organization's workspace

- Visit `/workspace/<orgSlug>` for the **launcher index**, which lists every product the organization is entitled to use.
- Open `/workspace/<orgSlug>/<appKey>` to enter that product's workspace directly. Entering a workspace swaps Console's entire sidebar and mobile navigation sheet to that product's navigation rail, showing the organization name as the rail subtitle.
- Use the workspace header to navigate cleanly:
  - **Return link:** Returns to the validated same-origin entry point from `?from=`, or defaults to `/orgs/<orgSlug>`.
  - **Organization switcher:** Keeps you in the same product while switching to another active organization (or to **All organizations** where supported).
  - **App switcher:** Switches to another entitled product for the same organization, or returns to **All workspaces**.

Legacy bookmark URLs under `/orgs/<orgSlug>/workspace` and `/orgs/<orgSlug>/workspace/*` redirect temporarily (HTTP 307) to `/workspace/<orgSlug>` and `/workspace/<orgSlug>/*`.

### View records across all organizations

For cross-tenant operations, Console exposes all-organization surfaces alongside per-organization workspaces:

| Scope | Example path | What it shows |
| --- | --- | --- |
| One organization's workspace | `/workspace/<orgSlug>/invoice/invoices` | Invoices, payments, and customers belonging to `<orgSlug>`. |
| All organizations under an app record | `/apps/876-invoice/invoices` | Invoices, payments, and customers across every organization, attributed by organization. |
| 876's own CRM inbox | `/requests` | Support and operational requests raised with 876's own CRM service workspace. |
| All organizations' CRM requests | `/requests/all` | Open and historical requests across every tenant workspace, with deep links to each organization's CRM workspace. |
| One customer's requests with 876 | `/orgs/<orgSlug>/support` | Requests that `<orgSlug>` raised with 876 (distinct from records inside `<orgSlug>`'s own CRM workspace). |

## How it works

Console never duplicates product business logic and never uses customer integration credentials. Every workspace and cross-tenant list calls the owning service's operator API using 876's operator tier, subject to Console's own RBAC permissions and audit trail.

### Available product workspaces

| Product | App slug | Workspace key | Sections |
| --- | --- | --- | --- |
| 876 Projects | `876-projects` | `projects` | Hosted projects workspace sections filtered by the product's navigation registry. |
| 876 CRM | `876-crm` | `crm` | Overview, Customers, Requests, Forms. |
| 876 Billing | `876-billing` | `billing` | Overview, Customers, Items, Invoices, Payments, Subscriptions, Banking. |
| 876 Invoice | `876-invoice` | `invoice` | Overview, Customers, Items, Invoices, Payments. |

## Rules

- **Entitlement is not operator access:** Product entitlement controls which workspaces appear in the launcher and app switcher, not what an operator is permitted to inspect. Opening a direct link to a workspace whose subscription lapsed still loads the data and streams a non-blocking entitlement notice above the page, because customer data outlives subscriptions and operators often troubleshoot lapsed accounts.
- **Standalone entitlement vs embedded service access:** Having a service tenant (for example a CRM support record) never grants or implies standalone product launch entitlement, and hiding an embedded operator workflow solely because the customer lacks a standalone license is prohibited.
- **Explicit tenant direction:** Console never infers organization scope from a missing value. Cross-tenant vs single-tenant scope always comes from the URL.
- **Safe return links:** Return destinations in `?from=` must be same-origin paths without protocol-relative prefixes (`//`), backslashes, or control characters. Labels are always derived by Console (`All workspaces`, the organization name, or `Back`), never accepted from the query string.

## When it fails

| Problem | Cause | Fix |
| --- | --- | --- |
| Product does not appear in `/workspace/<orgSlug>` | The organization has no active entitlement for that application. | Check the organization's entitlements tab, or navigate directly to `/workspace/<orgSlug>/<appKey>` to inspect lapsed data with the entitlement notice. |
| All-organization app tabs are missing on `/apps/<slug>` | The backing service URL environment variable (for example Billing API or Projects API URL) is not configured. | Verify the service URL configuration for that contributed section. |
| Workspace URL returns 404 | The `<appKey>` segment is not registered in the workspace registry. | Use one of the registered keys (`projects`, `crm`, `billing`, `invoice`) and always construct URLs via the workspace URL helper. |

{% under-the-hood title="Under the hood" targetEntity="module:apps/console/workspaces" %}
The plain-data registry `APP_WORKSPACES` (`apps/console/src/features/orgs/app-workspaces.ts`) drives the workspace launcher, `@sidebar` and `@mobilenav` parallel route slots (`resolveWorkspaceContexts`), and app/org switchers. Contributed all-organization app tabs are declared in `CONTRIBUTIONS` (`apps/console/src/lib/console/app-sections.ts`).

{% source path="apps/console/src/features/orgs/app-workspaces.ts" symbol="APP_WORKSPACES" role="owner" /%}
{% source path="apps/console/src/features/orgs/workspace-return.ts" symbol="resolveWorkspaceReturn" role="enforcer" /%}
{% source path="apps/console/src/features/orgs/workspace-contexts.ts" symbol="resolveWorkspaceContexts" role="owner" /%}
{% source path="apps/console/src/lib/console/app-sections.ts" symbol="contributedAppSections" role="owner" /%}
{% source path="apps/console/next.config.ts" symbol="redirects" role="enforcer" /%}
{% decision id="ADR-017" summary="Managing an organization's app data from Console via the operator tier" status="accepted" /%}
{% /under-the-hood %}
