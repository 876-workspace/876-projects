---
title: How bounded service clients and application BFFs work
summary: Explicit domain SDK roots, four caller principals, same-origin Next.js BFFs, presentation-only shared UI, and client lifetime rules.
layer: guides
kind: concept
sources:
  - packages/core/src/client/request.ts
  - packages/account/src/index.ts
  - packages/platform/package.json
  - apps/invoice/src/lib/clients/credential.ts
  - apps/console/src/lib/clients/credential.ts
replaces:
  - /root/projects/876/docs/architecture/020-bounded-service-clients-and-application-bffs.md
---

# How bounded service clients and application BFFs work

876 structures every service boundary around **bounded domain clients** and **application-owned Backend-for-Frontend (BFF) handlers** instead of a single mega-client aggregating unrelated domains.

## Definition

### Explicit domain roots

- **`$876` is the 876 Account root:** Owns signed-in account concerns only (authentication, current user, sessions, OAuth grants, data-sharing consents, verified mobile numbers). Product resources never live under `$876`.
- **`workspace` is the organization control plane:** Organizations, memberships, member directory, app assignments and roles, modules, features, entitlements, and provisioning.
- **`platform` is the 876 operator plane:** Cross-organization user and organization administration, API keys, auth attempts, devices, app registry, and catalog controls.
- **Product SDKs are explicit roots:** Application server code imports only the bounded packages it consumes (such as Billing invoices, CRM requests, Work tasks, Storage files, or Widgets notes), following a consistent domain-resource-verb structure with standard verbs `create`, `retrieve`, `list`, `search`, `update`, and `delete`. Resource nouns need only be unambiguous inside their owning domain.

### Four caller principals

A client entrypoint states whose authority the call executes under. The owning backend implements each capability once and varies only guards, credentials, scopes, and serializers across tiers:

| Principal | Authority | Typical credential | Example |
| --- | --- | --- | --- |
| `session` | Signed-in human acting in their account or org | Session / access token | Member opening Billing or Work |
| `service` | First-party 876 app or backend service | Scoped server credential / app grant | Invoice calling Billing |
| `operator` | 876 staff administering the platform | Server-only internal credential | Console calling CRM or Core |
| `integration` | Externally connected system or scoped cross-product grant | OAuth / app credential + explicit scopes | Calendar integration calling Work |

## Invariants

- **Same-origin BFF for every web app:** Browser code calls only same-origin `/api/<product-resource>` routes using the product's own vocabulary. Backend service origins, `/v1` prefixes, operator or integration paths, and server credentials never reach the browser.
- **No self-HTTP loops from Server Components:** Next.js Server Components call the host's server-side domain clients directly instead of looping HTTP requests through their own `/api` route handlers. (PostHog browser analytics and client feature flags remain direct provider calls.)
- **Console is always an operator host:** Console performs its local RBAC check and audit logging before invoking product operator clients. It never takes a customer integration grant.
- **Owning backend orchestrates cross-service writes:** A UI or BFF may read independent domains to render a page, but never coordinates multi-service writes for one business transaction. If attaching a file to a CRM request involves Storage, CRM owns the operation and calls Storage internally.
- **Presentation-only shared product UI:** Shared product UI modules receive plain data, hrefs, and action callbacks from their host app. They never import service clients, read sessions, authorize, mutate routes directly, or branch on the host app.
- **Explicit client lifetime:** Use a module singleton only when configuration and authority are static for the runtime. Use a request-scoped factory whenever an access token or active organization belongs to one request. Never hide request-scoped authority behind a lazy Proxy or construct SDK clients ad hoc inside UI components.

## Relationships

| Layer | Responsibility | Never does |
| --- | --- | --- |
| Browser UI / shared product UI | Renders plain data and submits mutations to same-origin host routes. | Calls backend origins directly or holds server keys. |
| App BFF route handlers & Server Components | Authenticates session, checks permissions, composes only the bounded SDKs that host needs. | Duplicates domain business logic or aggregates every ecosystem SDK into one global facade. |
| Owning backend service (`*-api`) | Enforces authorization, executes transactions, coordinates downstream service calls. | Forks business logic per caller tier. |

## Examples

### Browser-to-service request flow

{% sequence title="App-owned BFF request boundary" actors=[{id:"browser",label:"Browser UI"},{id:"bff",label:"Next.js App BFF"},{id:"service",label:"Owning Service API"}] %}
{% sequence-step from="browser" to="bff" label="POST /api/invoices (same-origin)" sync=true /%}
{% sequence-step from="bff" to="service" label="Bounded SDK call with server/session credential" sync=true /%}
{% sequence-step from="service" to="bff" label="Typed JSON envelope" sync=true /%}
{% sequence-step from="bff" to="browser" label="Sanitized product response" sync=true /%}
{% /sequence %}

{% under-the-hood title="Under the hood" targetEntity="module:packages/core/client" %}
Shared HTTP transport primitives live in `packages/core/src/client/request.ts` (`sendClientRequest`, `resolveClientUrl`). Hosts compose explicit domain clients under `src/lib/clients/` (for example `apps/console/src/lib/clients/` and `apps/invoice/src/lib/clients/`). The legacy `@876/client` mega-facade does not exist in the workspace.

{% source path="packages/core/src/client/request.ts" symbol="sendClientRequest" role="owner" /%}
{% source path="packages/account/src/index.ts" role="owner" /%}
{% source path="packages/platform/package.json" role="owner" /%}
{% decision id="ADR-020" summary="Bounded service clients and application BFFs supersede the universal $876 facade" status="accepted" /%}
{% /under-the-hood %}
