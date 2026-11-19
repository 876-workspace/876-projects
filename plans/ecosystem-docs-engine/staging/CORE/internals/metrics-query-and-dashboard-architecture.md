---
title: Metrics batch query protocol and dashboard layout contracts
summary: Core and Billing metrics endpoints, integer-string result envelopes, unit conventions, and permission-filtered tile layouts.
layer: internals
kind: architecture
sources:
  - packages/core/src/metrics/definition.ts
  - packages/core/src/metrics/query.ts
  - packages/core/src/metrics/result.ts
  - packages/core/src/dashboards/layout.ts
  - packages/platform/src/metrics/registry.ts
  - apps/api/src/modules/metrics/metrics.routes.ts
  - apps/billing-api/src/modules/metrics/metrics.routes.ts
replaces:
  - /root/projects/876/docs/architecture/034-metrics-and-dashboards.md
---

# Metrics batch query protocol and dashboard layout contracts

Every service that exposes operational statistics implements the shared batch query and result contract defined in `@876/core/metrics`, paired with the layout resolver in `@876/core/dashboards`.

## Endpoints across services

| Service | Method & Path | Security / scope | Behavior |
| --- | --- | --- | --- |
| Core (`apps/api`) | `POST /metrics/query` | `admin` + `core.metrics.read` | Evaluates platform-wide Core metrics (users, organizations, sessions, sign-ins). Admin-only because queries aggregate cross-user country and session data. |
| Billing (`apps/billing-api`) | `POST /api/v1/metrics/query` | Tenant / session | Evaluates metrics whose `scopes` include `organization`. |
| Billing (`apps/billing-api`) | `POST /api/v1/admin/metrics/query` | Operator / admin | Accepts optional `organizationId`: when supplied, evaluates `organization`-scoped metrics for that tenant; when omitted, evaluates `platform`-scoped metrics (`invoices-issued`, `payments-recorded`, `organizations-invoicing`) across all orgs in Efesto's home timezone. |
| Billing (`apps/billing-api`) | `GET /api/v1/admin/billing/dispatcher-health` | Operator / admin | Returns billing dispatcher operational health metrics for Console. |

## Result envelope and unit encoding

Every metric item in the batch response returns:

- `status`: `'ok'` or `'unavailable'` (with structured `error` so UI never substitutes zero on failure).
- `window`, optional `comparisonWindow`, and resolved bucket `granularity`.
- `groups`: one group per currency (or one currency-less group with `currency: null`) containing `value`, nullable `previous`, nullable time `series`, and nullable dimension `breakdown`.
- `computedAt` and `dataAsOf` in Unix seconds.

All numeric values travel as **integer strings** to avoid floating-point loss:

| Metric unit | Encoded representation |
| --- | --- |
| Money | Minor units as integer string (grouped by currency; converted totals out of scope without a recorded FX source) |
| Count | Integer string |
| Percentage | Basis points as integer string |
| Duration | Whole seconds as integer string |

## Dashboard layout contract (`@876/core/dashboards`)

- A layout defines three zones (`notices`, `actions`, `grid`) over a 6-column responsive grid.
- Each tile declares its `kind`, allowed grid sizes, and access requirements; the layout resolver drops tiles the viewer lacks permission or module access to see before rendering.
- Invoice renders layouts via `@876/ui/dashboard`; Console renders with its local design system using identical export names. Mandatory system notices render outside the customizable layout so future Personalization overrides cannot hide them.

## Used by

{% used-by targets=["guide:CORE/metrics-and-dashboards", "architecture:CORE/shared-reporting-platform"] %}
- Invoice and Console home dashboards (`apps/invoice`, `apps/console`).
- Platform metric definitions (`@876/platform/metrics`) and Finance metric definitions (`@876/billing/metrics`).
{% /used-by %}

## Implementation and decisions

{% source path="packages/core/src/metrics/definition.ts" symbol="defineMetric" role="owner" /%}
{% source path="packages/core/src/metrics/query.ts" role="owner" /%}
{% source path="packages/core/src/metrics/result.ts" role="owner" /%}
{% source path="packages/core/src/dashboards/layout.ts" role="owner" /%}
{% source path="apps/api/src/modules/metrics/metrics.routes.ts" symbol="createMetricsRouter" role="owner" /%}
{% source path="apps/billing-api/src/modules/metrics/metrics.routes.ts" role="owner" /%}
{% decision id="ADR-034" summary="Metrics, shared period resolver, scopes, and tile dashboards" status="accepted" /%}
