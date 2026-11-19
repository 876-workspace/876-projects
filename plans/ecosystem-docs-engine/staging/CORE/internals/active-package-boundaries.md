---
title: Active monorepo package boundaries
summary: Current ownership map of all 27 active workspace packages in the 876 monorepo and the boundaries separating frozen products.
layer: internals
kind: architecture
sources:
  - packages/account/package.json
  - packages/platform/package.json
  - packages/core/package.json
  - packages/data-protection/package.json
  - packages/billing/package.json
  - packages/invoice/package.json
  - packages/projects-hosted/package.json
  - AGENTS.md
replaces:
  - /root/projects/876/docs/packages.md
---

# Active monorepo package boundaries

The `876` monorepo organizes shared contracts, bounded service clients, and presentation components into 27 independently owned workspace packages under `packages/`. Hosts compose only the packages they require under `src/lib/clients/`.

## Core, identity, and platform packages

| Package | Owner / purpose | Key entrypoints / notes |
| --- | --- | --- |
| `@876/core` | Shared contracts, HTTP transport (`sendClientRequest`), access catalogs & `decideModuleAccess`, crypto (`secure-field`), error registry, metrics/dashboards, and shared report definitions. | Foundation imported across services and SDKs. |
| `@876/account` | Account and session-facing identity client (`$876` Account root). | Auth, current user, sessions, OAuth grants, data-sharing consents, mobile numbers. |
| `@876/platform` | Server-only Core platform and organization workspace clients. | Exports `.`, `./operator`, `./metrics`, `./internal`, `./workspace`, `./workspace/session`, `./workspace/service`, `./workspace/operator` (no legacy `./compat`). |
| `@876/console` | Typed Console contracts (members and roles schemas, session client). | Used by Console and cross-service super-admin verification. |
| `@876/data-protection` | Pure data catalog: sensitivity levels, categories, identifier registry, reveal policy, and drift checks. | Depends only on `@876/core`; zero I/O, Prisma, or React. |
| `@876/personalization` | Typed user preference and view-preference contracts, session client, and React hook. | Talks to `apps/personalization-api`. |
| `@876/server` | Shared Express server middleware, HTTP helpers, and service plumbing. | Server-only across Express APIs. |
| `@876/telemetry` | Shared telemetry redaction, Sentry scrubbing, analytics sanitization, and request context. | Enforces Data Protection telemetry redaction and leakage controls. |

## Finance and document packages

| Package | Owner / purpose | Key entrypoints / notes |
| --- | --- | --- |
| `@876/billing` | Typed clients, navigation, modules, and shared report definitions for `apps/billing-api`. | Financial and commercial data plane; Invoice shares this plane without its own finance DB. |
| `@876/invoice` | Invoice SDK, module declarations (`INVOICE_MODULES`), and shared React surfaces. | Active flagship product in the monorepo. |
| `@876/documents` | Domain-free document rendering contracts and templates for web and PDF. | Paired with `apps/documents-api`. |

## Supporting service and UI packages

| Package | Owner / purpose | Key entrypoints / notes |
| --- | --- | --- |
| `@876/crm` | Bounded CRM service clients (operator, workspace, integration) and contracts. | Supports Invoice and Console; standalone CRM frontend is frozen outside the workspace. |
| `@876/work` | Bounded Work service clients and contracts. | Paired with `apps/work-api`. |
| `@876/time` | Bounded Time service clients and contracts. | Paired with `apps/time-api`. |
| `@876/storage` | Server-only clients and key contracts for `apps/storage-api` (Cloudflare R2). | Canonical file ownership. |
| `@876/communications` | Transactional email/delivery client, templates, and placeholder contracts. | Paired with `apps/communications-api`. |
| `@876/widgets` | Single widget SDK: catalog, dock UI, Widgets service clients, and native widgets (Notepad). | Does **not** depend on `@876/work`. |
| `@876/work-widget` | 876 Calendar (Work) widget UI built on top of `@876/widgets`. | Keeps `@876/widgets` decoupled from Work. |
| `@876/ui` | Shared design-system primitives, auth UI, onboarding UI, service-worker registration, and product presentation modules (`@876/ui/crm`, `@876/ui/work`, `@876/ui/reports`, `@876/ui/time`). | Strictly presentation-only; never acquires credentials or owns transport. |

## Active Projects Cloud packages

Projects Cloud (`apps/projects` + Community pinned in `.projects-source/`) is actively developed in the monorepo through eight bounded packages:

- `@876/projects-hosted` (hosted extensions, Console sections, navigation, Cloud modules, operator client)
- `@876/projects-ai` and `@876/projects-ai-contracts`
- `@876/projects-customers`
- `@876/projects-delivery-library`
- `@876/projects-finance`
- `@876/projects-portal`
- `@876/projects-time`

## Frozen and removed packages

- `@876/client` (legacy universal facade) is removed from the workspace and must never be reintroduced.
- Shop/Commerce (`apps/commerce`, `packages/commerce`), Events (`apps/events`, `packages/events`), Couriers (`apps/couriers`, `packages/couriers`), HR (`apps/hr-api`, `packages/hr`), Books (`apps/books`), and the standalone CRM frontend (`apps/crm`) are frozen in separate recovery repositories outside this workspace.

## Used by

{% used-by targets=["guide:CORE/bounded-service-clients-and-bffs"] %}
- All monorepo web apps (`apps/invoice`, `apps/console`, `apps/enterprise`, `apps/876`, `apps/projects`) and API services (`apps/*-api`).
{% /used-by %}

## Implementation and decisions

{% source path="AGENTS.md" role="owner" /%}
{% source path="packages/platform/package.json" role="owner" /%}
{% source path="packages/core/package.json" role="owner" /%}
{% source path="packages/data-protection/package.json" role="owner" /%}
{% source path="packages/projects-hosted/package.json" role="owner" /%}
{% decision id="ADR-020" summary="Bounded service clients and removal of the universal @876/client facade" status="accepted" /%}
{% decision id="ADR-035" summary="Data Protection catalog and telemetry redaction boundaries" status="accepted" /%}
