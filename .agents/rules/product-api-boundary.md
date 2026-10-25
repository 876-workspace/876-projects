# Product API Boundary Rules

**Read when:** changing an Projects browser API or server facade.

**Skip when:** the task does not involve an Projects browser API or server facade.

Read this before adding or changing data access in a first-party 876 product app that is backed by a dedicated service, including `apps/projects`.

## Core Rule

**A product app must present its own API and resource vocabulary to its own frontend. Dedicated service topology is a server-side implementation detail.**

Browser-visible requests use product-owned URLs:

```text
/api/projects
/api/projects/:id
/api/issues
/api/issues/:id
```

Do not expose service-oriented URLs from a Next.js product app:

```text
/api/v1/*
/api/billing-gateway/*
/api/integrations/*
```

The standalone service may continue to expose versioned and integration routes on its own origin. The rule applies to the product application boundary, not to the service API itself.

## Browser Boundary

- Browser code calls the product's typed `src/lib/client` resources.
- Those clients must resolve to same-origin `/api/<resource>` URLs.
- Do not add a Next.js rewrite that aliases `/api/v1/*` to another service.
- Do not add a global `[...path]` gateway that lets the browser choose an arbitrary top-level service path.
- A resource-scoped optional path route such as `app/api/projects/[[...path]]/route.ts` is allowed only when the top-level resource is fixed in server code and the backend remains the authoritative operation/permission boundary.
- Register each top-level resource explicitly. Adding a backend route does not automatically expose it through a product app.

## Server Component Boundary

Server Components must not HTTP-loop back through their own `/api` routes, and feature code must not construct cross-service clients directly.

Use a request-scoped product facade instead:

```ts
import { projects } from '@/lib/clients/projects'
const issues = await projects.issues.list(organizationId)
```

The facade may bind organization context and call the formal service client internally. Feature pages should not need to know service URLs, integration paths, API keys, or organization path parameters.

## Route Handler Responsibilities

Product route handlers are transport adapters only. They may:

- validate the product session;
- resolve the active organization/workspace;
- resolve the request ID;
- select the product's approved service credential;
- forward request/response bodies and approved transport headers.

They must not own financial/domain business logic, database access, or provider logic. Those remain in the dedicated backend service.

## Projects and external service authorization

Projects validates its session and active organization before calling
`apps/projects-api`. The API remains authoritative for tenant access,
permissions, and resource policy. MCP uses the same canonical API contracts.

Core identity and Billing live in the monorepo. Consume their typed clients
at the correct session or service entrypoint; integration scopes do not grant
a browser user access. Do not copy their business rules into Projects.

## Adding a capability

1. Implement the canonical operation in `apps/projects-api`, or coordinate an
   upstream change when Core/Billing owns it.
2. Expose it in the owning typed package, usually `packages/projects`.
3. Bind the existing host server client and explicit `/api/<resource>` route.
4. Add the typed browser resource only for client-driven interaction.
5. Verify tenant permissions, actor attestation, response envelopes, and the
   absence of browser service URLs or credentials.

Do not add placeholder 501 endpoints or a global service gateway.
