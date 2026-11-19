---
title: Integrate CRM support and embedded workspaces into a host app
summary: Integrate platform support intake ("Contact 876") into a host app while keeping service workspaces separate from standalone CRM product entitlements.
layer: guides
kind: how-to
sources:
  - apps/crm-api/src/modules/support/support.routes.ts
  - apps/crm-api/src/http/support-service-auth.ts
  - packages/crm/src/support-client.ts
  - packages/crm/src/workspace.ts
  - packages/ui/src/crm/support-widget.tsx
  - apps/invoice/src/lib/clients/crm-support/index.ts
replaces:
  - /root/projects/876/docs/service-workspace-integration-guide.md
---

# Integrate CRM support and embedded workspaces into a host app

Exposing CRM capabilities inside another 876 product requires keeping two cross-product patterns strictly separate: **platform support intake** (writing to 876's own support workspace) and **embedded organization CRM** (future organization-owned CRM panels that must not grant the standalone CRM product entitlement).

## Before you begin

Identify the four distinct concepts before wiring any cross-service CRM surface:

- **Host product entitlement:** The organization's subscription to the host product (such as 876 Invoice).
- **Service workspace:** The tenant container inside the backing service. For platform support intake, this is always 876's configured support organization; for embedded organization CRM, it is the acting organization's own CRM tenant.
- **Service credential and scope:** The server-side scoped credential minted through Core (never exposed to browsers).
- **Embedded UI surface:** A reusable controlled component mounted inside the host product and fed by the host's same-origin BFF.

## Steps

{% steps variant="numbered" %}
{% step title="Keep platform support separate from organization CRM modules" scope="server" %}
Never combine platform support ("Contact 876") with an organization-owned CRM module. Finance apps declare an optional, disabled-by-default `crm` module seam for future embedded CRM; disabling that module must never hide platform support.
{% /step %}
{% step title="Configure scoped support credentials on the host server" scope="operator" %}
Ensure the host application holds a Core-issued service credential entitled to the `crm.support.use` scope, pointed at the server-only CRM API origin. On the CRM API side, configure the target support organization ID so every support request routes to the dedicated platform support workspace.
{% /step %}
{% step title="Expose host-owned BFF endpoints for the browser" scope="server" %}
Mount same-origin routes under the host application's own URL space (`/api/support` and `/api/support/categories`) rather than exposing backend service topology such as `/api/crm/*` or `/api/v1/*`.

In the route handler:
- Verify the signed-in user session and acting organization on the server.
- Derive organization ID, organization name, and requester user ID exclusively from server session context — never trust browser-supplied identity fields.
- Call the bounded CRM support client to list categories, list source-organization request history, or create a support request.
{% /step %}
{% step title="Mount the shared support popover component" scope="client" %}
Mount the reusable CRM support widget component in the host shell and pass thin callbacks that talk to `/api/support` and `/api/support/categories`. Load categories and request history lazily when the user opens the popover so the host layout never blocks on CRM availability.
{% /step %}
{% step title="Use workspace provisioning without granting product entitlements (for embedded workspaces)" scope="server" expanded=false %}
When server-side platform orchestration needs to ensure an organization's CRM or Work tenant without granting standalone product access, invoke the idempotent workspace client from an authorized control-plane path. Never treat a provisioned tenant row as proof of a standalone product subscription.
{% /step %}
{% /steps %}

## What happens next

When a user submits a support request from a host app:

1. CRM verifies the caller's `crm.support.use` scope and records the verified app slug from the token as caller attribution.
2. CRM idempotently links the caller's Core organization to a single business customer profile inside the fixed platform support workspace.
3. CRM creates a `WIDGET`-channel request linked to that customer profile with requester attribution set to the authenticated user.
4. Any teammate in the same source organization sees the shared support history while requester attribution remains accurate per item.

## When something goes wrong

| Problem | Cause | Fix |
| --- | --- | --- |
| Support endpoints return HTTP 401 (`crm/unauthorized`) | Missing or invalid Core-issued service credential, or Core JWKS unreachable from CRM API. | Verify the host exchanges its Core secret for a scoped token and `API_URL` is configured on CRM API. |
| Support endpoints return HTTP 403 | The calling app's Core credential is not granted the `crm.support.use` scope. | Grant `crm.support.use` to the calling application in Core. |
| Support endpoints fail with `crm/not-configured` | `CRM_SUPPORT_ORGANIZATION_ID` is missing on the CRM API service. | Set `CRM_SUPPORT_ORGANIZATION_ID` to the platform support organization's Core ID. |
| Host layout stalls when CRM is down | Support categories or history were fetched eagerly during initial page render. | Fetch support data lazily only when the user opens the support popover. |

## Test it

Verify regression coverage for every support host integration:

- Missing or unauthorized service credentials fail closed (401/403).
- Missing `CRM_SUPPORT_ORGANIZATION_ID` returns `crm/not-configured`.
- First request from a source organization creates one linked business customer; subsequent requests reuse it.
- Support history returns only requests for the caller's source organization.
- Browser-injected organization or requester fields are ignored in favor of server session identity, and signed-out viewers are rejected by the host BFF.

{% under-the-hood title="Under the hood" targetEntity="service:apps/crm-api" %}
CRM support endpoints live under `/v1/service/support` (`categories`, `requests`) guarded by `requireSupportService` (`crm.support.use` scoped token — static `CRM_SUPPORT_SERVICE_KEYS` maps and `x-876-service-app`/`x-876-service-key` headers are not accepted). Hosts consume them via `@876/crm/support` and render `@876/ui/crm/support-widget`.

{% source path="apps/crm-api/src/http/support-service-auth.ts" symbol="requireSupportService" role="enforcer" /%}
{% source path="apps/crm-api/src/modules/support/support.routes.ts" role="owner" /%}
{% source path="packages/crm/src/support-client.ts" role="owner" /%}
{% source path="packages/crm/src/workspace.ts" symbol="createCrmWorkspaceClient" role="owner" /%}
{% source path="packages/ui/src/crm/support-widget.tsx" role="owner" /%}
{% source path="apps/invoice/src/lib/clients/crm-support/index.ts" role="caller" /%}
{% /under-the-hood %}
