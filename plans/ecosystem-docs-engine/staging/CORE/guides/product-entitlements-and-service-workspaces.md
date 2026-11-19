---
title: How product entitlements and service workspaces stay separate
summary: Why provisioning a backend service workspace never grants a standalone product license, and how embedded surfaces share history when a product activates later.
layer: guides
kind: concept
sources:
  - apps/api/src/services/workspace.ts
  - apps/api/src/modules/products/products.routes.ts
  - packages/crm/src/service.ts
  - packages/crm/src/workspace.ts
replaces:
  - /root/projects/876/docs/architecture/018-product-entitlements-and-service-workspaces.md
---

# How product entitlements and service workspaces stay separate

876 distinguishes between **a product an organization is licensed to open** and **a backend service workspace where that organization's canonical records live**. One product can provision and call another service's workspace through a scoped service connection without unlocking that service's standalone application.

## Definition

| Term | Meaning |
| --- | --- |
| **876 Workspace** | An organization's overall 876 environment. |
| **Product** | A launchable standalone application (for example 876 Invoice, 876 Billing, 876 Projects, or 876 CRM). |
| **Product entitlement** | A Core subscription authorizing an organization to launch and use a standalone product. |
| **Service** | A bounded backend context owning canonical capabilities and data (such as CRM or Finance/Billing). |
| **Service workspace** | An organization's tenant record inside a service. It can exist without the corresponding standalone product entitlement. |
| **Service connection** | An organization-scoped, scope-limited integration grant allowing one product to invoke specific capabilities on another service. |
| **Module** | An organization-controlled functional area inside a product. |
| **Plan / Add-on / Bundle** | Commercial packaging layers above services; never authorization tiers or database tenancy primitives. |

## Invariants

- **Service workspace is infrastructure, not entitlement:** A CRM tenant row, a Billing tenant/finance workspace, a customer-registry row, or a service connection never proves that an organization owns the standalone `876-crm` or `876-billing` product.
- **Historical continuity with zero migration:** When an organization that already used embedded CRM or Finance capabilities later activates the standalone product, Core grants the product entitlement and opens the **exact same service workspace** by opaque organization ID. No second tenant or data copy is created.
- **Three access tiers, one implementation:** Every service capability is implemented once and routed across three authority tiers:
  - **Operator** (876 / Console acting across organizations).
  - **Integration** (one product acting for one organization under explicit scopes — first-party products use the same integration boundary as third parties, never Console's operator key).
  - **Session** (one signed-in member acting inside their organization).
- **Separate catalogs, shared mechanism:** Console's operator plane (`console:requests`) and CRM's workspace plane (`requests.edit`, etc.) are neither merged nor duplicated. An operator performing a CRM write from Console's `/requests` view needs both `console:requests` and the exact CRM permission. The retired `console:support` key grants nothing.
- **Control plane vs data plane:** Workspace preparation (`ensure`) lives on the service workspace client; ordinary business CRUD stays on the owning service's bounded domain client.

## Relationships

| Gate | Standalone product (e.g. 876 CRM) | Embedded surface inside a host product (e.g. 876 Invoice) |
| --- | --- | --- |
| Entry authorization | Core `876-crm` product entitlement | Host product entitlement + authorized CRM service connection and scopes |
| Capabilities exposed | Full standalone product interface | Only the narrow, contextual capabilities granted to the host connection |
| Underlying workspace | Organization's CRM service workspace | The exact same CRM service workspace (reused if standalone launches later) |

## Examples

### Provisioning a CRM service workspace without granting 876 CRM

A backend workflow calls the CRM workspace ensure operation (`POST /v1/tenants`) to prepare a CRM service workspace for an organization. That call creates or reuses the CRM tenant row without touching Core subscriptions. If the organization later purchases 876 CRM, Core activates the `876-crm` entitlement and the user immediately sees all historical requests created through embedded workflows.

Similarly, every new organization receives an `876-enterprise` entitlement and an ensured Finance workspace without receiving a standalone `876-billing` subscription.

{% under-the-hood title="Under the hood" targetEntity="module:packages/crm/workspace" %}
`packages/crm/src/service.ts` exports `CRM_SERVICE_KEY` (`'crm'`) and `CRM_PRODUCT_APP_SLUG` (`'876-crm'`), and `packages/crm/src/workspace.ts` exports `createCrmWorkspaceClient` calling `POST /v1/tenants`. Core workspace and product entitlement services live in `apps/api/src/services/workspace.ts` and `apps/api/src/modules/products/`.

{% source path="packages/crm/src/service.ts" symbol="CRM_SERVICE_KEY" role="owner" /%}
{% source path="packages/crm/src/workspace.ts" symbol="createCrmWorkspaceClient" role="owner" /%}
{% source path="apps/api/src/services/workspace.ts" role="owner" /%}
{% decision id="ADR-018" summary="Separate product entitlements from backend service workspaces" status="accepted" /%}
{% /under-the-hood %}
