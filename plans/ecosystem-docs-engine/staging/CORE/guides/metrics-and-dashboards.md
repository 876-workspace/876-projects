---
title: How metrics and dashboards work
summary: Code-defined metrics, three temporal kinds, shared rolling and comparison windows, currency grouping, and tile-based dashboard layouts.
layer: guides
kind: concept
sources:
  - packages/core/src/metrics/definition.ts
  - packages/core/src/metrics/result.ts
  - packages/core/src/dashboards/layout.ts
  - packages/core/src/reports/periods.ts
  - apps/api/src/modules/metrics/metrics.routes.ts
  - apps/billing-api/src/modules/metrics/metrics.routes.ts
replaces:
  - /root/projects/876/docs/architecture/034-metrics-and-dashboards.md
---

# How metrics and dashboards work

876 replaces one-off dashboard summary endpoints with **code-defined metrics** and **declarative tile layouts**. One metric definition powers home-page tiles, detail pages, and operator overviews while staying numerically reconciled with its backing report.

## Definition

### Metrics and temporal kinds

Every metric is declared and validated at import time inside the SDK package of the domain that owns the data (for example Billing metrics or Core Platform metrics). Metrics carry no database copy and no version field. Each metric declares one of three **temporal kinds**:

| Temporal kind | Meaning | Example |
| --- | --- | --- |
| **Flow** | Total accumulated over a time window. | Net sales, payments recorded, new signups. |
| **Snapshot** | Balance or count measured at a point in time; never summed across days. | Open receivables, active sessions. |
| **Cohort** | Population selected in a time window and observed later (definition states the selection rule). | Quote acceptance rate. |

### Dashboards and tiles

A dashboard layout is plain data organized into three zones: **notices**, **actions** ("Needs attention" items kept separate from statistics), and a six-column **grid** of **tiles**. Mandatory system notices render above the dashboard outside the layout so future customization can never hide them.

Dashboard visual cards are deliberately called **tiles** rather than **widgets**: widgets belong to the host-mounted user-tool platform (Notepad, Calendar, Live Logs), whereas tiles are read-only views over domain metrics.

## Invariants

- **Execution lives with the data owner:** Finance metrics run in Billing and platform metrics (users, organizations, sessions, sign-ins) run in Core. There is no separate analytics warehouse duplicating domain tables, and dashboard tiles never execute full tabular reports.
- **Reconciled with reports:** Each metric reuses the same repository helpers as its corresponding report, backed by reconciliation tests proving identical numbers for the same window.
- **Failures never render as zero:** Every metric item in a batch response explicitly returns `status: 'ok'` or `status: 'unavailable'` with an error payload so a failed query never misleads an operator with `$0.00`.
- **One period resolver:** Reports and metrics share the same period engine supporting calendar presets, rolling windows (`last-24-hours`, `last-7-days`, `last-30-days`, `last-90-days`, `last-12-months`), comparison windows (`previous-period`, `same-period-last-year`), and automatic bucket granularity in the organization's timezone and fiscal year.
- **Strict currency separation:** Money metrics always group by currency and never sum distinct currencies. Money metrics cannot declare `platform` scope (platform-scope metrics are counts, percentages, and durations only, such as `invoices-issued`, `payments-recorded`, and `organizations-invoicing`).
- **Fixed definitions, safe batch queries:** Callers request metric keys, windows, comparisons, granularities, and breakdown dimensions permitted by each definition. Clients never pass SQL, column names, or join clauses.

## Relationships

| Concern | Owner | Notes |
| --- | --- | --- |
| Metric & dashboard layout contracts | Core library | Defines metric declarations, batch query and result envelopes, and permission/module layout filtering. |
| Finance metrics | Billing API | Serves both organization-scoped queries and Console operator/platform queries. |
| Platform metrics | Core API | Serves admin-only platform queries (users, orgs, sessions, sign-ins). |
| Future user layout overrides | Personalization (planned) | Default code-defined layouts apply until Personalization layout storage lands. |

## Examples

### Organization vs platform scope

An organization viewing its Invoice home page queries `organization`-scoped metrics (such as net sales and receivables grouped by currency) in its own timezone. A Console operator inspecting global platform activity queries the operator endpoint without an organization ID to fetch `platform`-scoped metrics (`invoices-issued`, `payments-recorded`, `organizations-invoicing`) computed across all organizations in Efesto's home timezone, or supplies an organization ID to inspect one tenant's organization-scoped metrics.

{% under-the-hood title="Under the hood" targetEntity="module:packages/core/metrics" %}
Contracts live in `packages/core/src/metrics/` and `packages/core/src/dashboards/layout.ts`; shared rolling and comparison windows live in `packages/core/src/reports/periods.ts`. Core serves `POST /metrics/query` (`apps/api/src/modules/metrics/`) and Billing serves `POST /api/v1/metrics/query` and `POST /api/v1/admin/metrics/query` (`apps/billing-api/src/modules/metrics/`).

{% source path="packages/core/src/metrics/definition.ts" symbol="defineMetric" role="owner" /%}
{% source path="packages/core/src/dashboards/layout.ts" role="owner" /%}
{% source path="apps/api/src/modules/metrics/metrics.routes.ts" symbol="createMetricsRouter" role="owner" /%}
{% source path="apps/billing-api/src/modules/metrics/metrics.routes.ts" role="owner" /%}
{% decision id="ADR-034" summary="Metrics and dashboards architecture" status="accepted" /%}
{% /under-the-hood %}
