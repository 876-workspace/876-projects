---
title: How 876 CRM works
summary: The request-centric customer operations service, its separation from Billing customers and 876 Work productivity records, and materialized tenant configuration.
layer: guides
kind: concept
sources:
  - apps/crm-api/prisma/schema/request.prisma
  - apps/crm-api/prisma/schema/customer.prisma
  - apps/crm-api/prisma/schema/tenant.prisma
  - apps/crm-api/src/http/routes.ts
  - packages/crm/src/index.ts
replaces:
  - /root/projects/876/docs/architecture/023-876-crm.md
---

# How 876 CRM works

876 CRM is the customer operations and request-management service for the 876 ecosystem. It models customer inquiries, support requests, and operational cases around a single Request primitive while delegating identity, financial customer profiles, and tasks or scheduling to their owning platform services.

{% callout type="note" title="Portfolio status" %}
The standalone 876 CRM frontend application is frozen in its own repository. The CRM API service, bounded CRM SDK, reusable CRM UI components, Console administration views, and first-party platform support intake ("Contact 876" in 876 Invoice and Console) remain active in the main platform.
{% /callout %}

## Definition

Instead of forcing every customer interaction into a rigid sales-deal pipeline, 876 CRM centers on **Requests**:

- **Unified case record:** One request type handles sales inquiries, customer onboarding, platform support, and ongoing account operations.
- **Sequential tenant numbering:** Each tenant allocates sequential request numbers (`#1`, `#2`, `#3`, ...) atomically from its tenant counter.
- **Status lifecycle:** `OPEN`, `IN_PROGRESS`, `WAITING`, `RESOLVED`, `CLOSED`, and `CANCELLED`.
- **Inbound channels:** `FORM`, `WIDGET`, `CHAT`, `EMAIL`, `API`, and `AGENT`.
- **Structured context and taxonomy:** Requests carry priority, category, subcategory, team, assignee, owner, requester attribution (signed-in user or customer contact), notes (descriptions, internal notes, or emails), form submissions, and optional opaque references to related product resources (resource type, resource ID, display snapshot, and source app).

## Invariants

- **Bounded datastore with opaque references:** CRM stores an opaque organization ID on each tenant with no cross-database foreign keys to Core Identity, Billing, or Work.
- **No duplicated financial customer data:** CRM customer profiles store only CRM-local attributes (such as status and owner) plus an opaque link to the Billing customer record. Financial identity, addresses, invoices, and receivables stay in Billing.
- **Productivity primitives live in 876 Work:** Tasks, reminders, and calendar events linked to CRM requests are stored in 876 Work with an opaque context reference back to the CRM request rather than CRM-owned task tables.
- **Materialized tenant configuration:** Platform defaults for priorities, categories, subcategories, and forms are materialized into tenant-scoped rows tagged with a provisioning key during organization setup. Organizations can customize names, colors, icons, and ordering without future reconciliation overwriting their edits.

## Relationships

| Concern | Owning service |
| --- | --- |
| Organization identity, member accounts, app entitlements | Core Identity |
| Financial customer profiles, addresses, ledger, invoices | 876 Billing |
| Tasks, reminders, calendar events, participants | 876 Work |
| Requests, notes, teams, priorities, categories, forms, support intake | 876 CRM |
| Cross-organization operator administration | Console |

## Examples

### Platform support intake from 876 Invoice

When a signed-in user opens the **Contact 876** support widget inside 876 Invoice, the Invoice server BFF authenticates the user's session and active organization, then submits the request through the narrow CRM support boundary into the platform support workspace. The caller's organization maps idempotently to a single customer profile in that support workspace so teammates share request history while individual requester attribution is preserved.

{% under-the-hood title="Under the hood" targetEntity="service:apps/crm-api" %}
`apps/crm-api` is an Express + Prisma service on port 4010 authenticating callers via Core-issued scoped service tokens (`crm.platform.manage`, `crm.service.use`, and `crm.support.use`) and calling Billing and Work with its own audience-bound service credentials.

{% source path="apps/crm-api/prisma/schema/request.prisma" symbol="Request" role="owner" /%}
{% source path="apps/crm-api/prisma/schema/customer.prisma" symbol="CustomerProfile" role="owner" /%}
{% source path="apps/crm-api/src/http/routes.ts" symbol="buildRoutes" role="owner" /%}
{% decision id="ADR-023" summary="876 CRM owns Request-centric customer operations while delegating Billing customers and Work productivity records" status="accepted" /%}
{% /under-the-hood %}
