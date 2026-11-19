---
title: CRM architecture, data model, and scoped auth
summary: Express route layout, Prisma Request schema, scoped service authentication tiers, and bounded SDK entrypoints for the CRM service.
layer: internals
kind: architecture
sources:
  - apps/crm-api/src/http/routes.ts
  - apps/crm-api/src/http/internal-auth.ts
  - apps/crm-api/src/http/service-auth.ts
  - apps/crm-api/src/http/support-service-auth.ts
  - apps/crm-api/src/http/scoped-auth.ts
  - apps/crm-api/prisma/schema/request.prisma
  - apps/crm-api/prisma/schema/customer.prisma
  - apps/crm-api/.env.example
  - packages/crm/package.json
replaces:
  - /root/projects/876/docs/architecture/023-876-crm.md
  - /root/projects/876/docs/service-workspace-integration-guide.md
---

# CRM architecture, data model, and scoped auth

`apps/crm-api` is an Express + Prisma service (default port `4010`) with its own PostgreSQL database. It exposes operator, first-party service, and narrow platform-support routes authenticated exclusively through Core-issued scoped service tokens verified against `API_URL` JWKS.

## Authentication tiers

`apps/crm-api` authenticates callers exclusively through Core-issued scoped service tokens verified via `@876/core/service-auth/scoped` (static `CRM_INTERNAL_KEY` and `CRM_SUPPORT_SERVICE_KEYS` / `x-876-service-app` / `x-876-service-key` headers are not accepted):

| Guard | Required scope | Additional check | Intended callers |
| --- | --- | --- | --- |
| `requireInternal` (`internal-auth.ts`) | `crm.platform.manage` | None | Console operator administration (`@876/crm/operator`) and platform provisioning (`createCrmWorkspaceClient`). |
| `requireServiceApp` (`service-auth.ts`) | `crm.service.use` | `principal.appSlug` must be in `SERVICE_APPS` (`876-crm`, `876-console`, `876-invoice`, `876-billing`, `876-couriers`, `876-commerce`); recorded in `res.locals.crmServiceAppSlug`. | First-party product BFFs (`@876/crm/service`). |
| `requireInternalOrServiceApp` (`service-auth.ts`) | `crm.platform.manage` OR `crm.service.use` | Same `SERVICE_APPS` allowlist for `crm.service.use`. | Organization-scoped routes shared by Console and first-party apps. |
| `requireSupportService` (`support-service-auth.ts`) | `crm.support.use` | Scope grant in Core is the allowlist; records `principal.appSlug` in `res.locals.crmServiceAppSlug`. | First-party host BFFs calling "Contact 876" support (`@876/crm/support`). |

## Mounted route map

| Mount prefix | Purpose |
| --- | --- |
| `/v1/tenants` | Idempotent CRM workspace provisioning and tenant lifecycle. |
| `/v1/requests` | Cross-organization operator request queries for Console. |
| `/v1/service/support` | Platform support intake (`GET /categories`, `GET /requests`, `POST /requests`) routed to `CRM_SUPPORT_ORGANIZATION_ID`. |
| `/v1/organizations/:organizationId/billing-customers/:billingCustomerId/requests` | Requests scoped to a linked Billing customer ID. |
| `/v1/organizations/:organizationId/customers` | CRM customer profiles (`crm_customer_profiles`) storing CRM-local state + opaque `billing_customer_id`. |
| `/v1/organizations/:organizationId/teams` | CRM routing teams. |
| `/v1/organizations/:organizationId/request-priorities` | Tenant-materialized priority definitions (`provisioningKey`). |
| `/v1/organizations/:organizationId/request-categories` | Tenant-materialized categories and subcategories. |
| `/v1/organizations/:organizationId/request-forms` | Dynamic intake forms and submissions. |
| `/v1/organizations/:organizationId/requests` | Requests, notes, and Work-delegated task, reminder, and event adapters (`modules/{tasks,reminders,events}`). |

## The Request entity

{% entity name="Request" entityKey="data-model:apps/crm-api/Request" kind="data-model" owner="crm-api" %}
Core customer operations record scoped to a CRM tenant with sequential tenant numbering and optional cross-product context.

{% attribute name="id" type="string" required=true %}
Request identifier.
{% /attribute %}

{% attribute name="tenantId" type="string" required=true %}
Owning CRM tenant ID.
{% /attribute %}

{% attribute name="customerId" type="string" required=true %}
Foreign key to `CustomerProfile` within the same tenant.
{% /attribute %}

{% attribute name="number" type="Int" required=true %}
Sequential per-tenant request number (`@@unique([tenantId, number])`).
{% /attribute %}

{% attribute name="subject" type="string" required=true %}
Request title.
{% /attribute %}

{% attribute name="status" type="enum" required=true default="OPEN" %}
Lifecycle state.

{% enum-value value="OPEN" default=true %}Newly created request.{% /enum-value %}
{% enum-value value="IN_PROGRESS" %}Actively being worked.{% /enum-value %}
{% enum-value value="WAITING" %}Paused awaiting external input.{% /enum-value %}
{% enum-value value="RESOLVED" %}Work complete, pending closure.{% /enum-value %}
{% enum-value value="CLOSED" %}Finalized and closed.{% /enum-value %}
{% enum-value value="CANCELLED" %}Cancelled without resolution.{% /enum-value %}
{% /attribute %}

{% attribute name="channel" type="enum" required=true default="AGENT" %}
Intake origin (`FORM`, `WIDGET`, `CHAT`, `EMAIL`, `API`, `AGENT`).
{% /attribute %}

{% attribute name="priorityId" type="string" required=true %}
Reference to tenant-scoped `RequestPriorityDef`.
{% /attribute %}

{% attribute name="requesterUserId" type="string" nullable=true secondary=true %}
Opaque Core user ID of the individual who raised the request (null for org-level requests).
{% /attribute %}

{% attribute name="requesterContactId" type="string" nullable=true secondary=true %}
Opaque customer contact ID when raised on behalf of an external contact.
{% /attribute %}

{% attribute name="relatedResourceType" type="string" nullable=true secondary=true %}
Optional opaque resource type for cross-product context.
{% /attribute %}

{% attribute name="relatedResourceId" type="string" nullable=true secondary=true %}
Optional opaque resource identifier in the source product.
{% /attribute %}

{% attribute name="relatedResourceSnapshot" type="Json" nullable=true secondary=true %}
Optional read-only display snapshot captured when linking a related resource.
{% /attribute %}

{% attribute name="sourceApp" type="string" nullable=true secondary=true %}
App slug that submitted the request.
{% /attribute %}

{% source path="apps/crm-api/prisma/schema/request.prisma" symbol="Request" role="owner" /%}
{% /entity %}

## SDK entrypoints (`@876/crm`) and environment

- **Entrypoints:** `@876/crm` (root / `createCrmWorkspaceClient`), `@876/crm/contracts` (types and Zod schemas, zero runtime credentials), `@876/crm/operator` (`crm.platform.manage`), `@876/crm/service` (`crm.service.use`), and `@876/crm/support` (`crm.support.use`).
- **Environment (`apps/crm-api/.env.example`):** `CRM_DATABASE_URL`, `CRM_DIRECT_DATABASE_URL`, `API_URL`, `CRM_SUPPORT_ORGANIZATION_ID`, `API_876_SECRET_KEY` (exchanged for audience-bound tokens to Billing and Work), `BILLING_API_URL` (default `http://localhost:4004`), `WORK_API_URL` (default `http://localhost:4020`), `PORT` (default `4010`), `DELETION_MODE` (unset defaults to soft-delete in production; `.env.example` sets `hard` for local dev), `LOG_LEVEL`, `ENVIRONMENT`.

## Used by

{% used-by targets=["concept:CRM/how-876-crm-works", "how-to:CRM/service-workspace-and-support-integration"] %}
- 876 Invoice platform support BFF and popover (`apps/invoice/src/lib/clients/crm-support/index.ts`, `packages/ui/src/crm/support-widget.tsx`).
- Console organization CRM workspace and operator views (`apps/console/src/lib/clients/crm/`).
{% /used-by %}

## Implementation and decisions

{% source path="apps/crm-api/src/http/routes.ts" symbol="buildRoutes" role="owner" /%}
{% source path="apps/crm-api/src/http/internal-auth.ts" symbol="requireInternal" role="enforcer" /%}
{% source path="apps/crm-api/src/http/service-auth.ts" symbol="requireInternalOrServiceApp" role="enforcer" /%}
{% source path="apps/crm-api/src/http/support-service-auth.ts" symbol="requireSupportService" role="enforcer" /%}
{% source path="apps/crm-api/prisma/schema/request.prisma" symbol="Request" role="owner" /%}
{% decision id="ADR-023" summary="CRM uses scoped Core service credentials and delegates Billing customers and Work productivity items" status="accepted" /%}
