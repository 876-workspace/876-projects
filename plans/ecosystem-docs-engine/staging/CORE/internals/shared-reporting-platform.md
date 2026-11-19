---
title: Shared reporting platform architecture
summary: Separation of code-defined report catalogs from service-owned saved queries, Billing execution, data formatting contracts, and deferred exports.
layer: internals
kind: architecture
sources:
  - packages/core/src/reports/definition.ts
  - packages/core/src/reports/registry.ts
  - packages/core/src/reports/periods.ts
  - packages/billing/src/reports/registry.ts
  - apps/billing-api/src/modules/reporting/reporting.routes.ts
  - apps/billing-api/src/modules/reporting/report-run.service.ts
  - apps/billing-api/src/modules/reporting/saved-reports.service.ts
  - apps/billing-api/src/modules/reporting/report-pins.service.ts
replaces:
  - /root/projects/876/docs/architecture/029-shared-reporting-platform.md
  - /root/projects/876/docs/reporting/authoring-guide.md
---

# Shared reporting platform architecture

876 follows the Zoho/QuickBooks separation between **code-defined standard reports** and **tenant-saved custom query specifications**. Standard report definitions live in product SDK packages (`@876/billing/reports`, validated at import time by `@876/core/reports`), while each executing service persists only organization state (pins, saved custom reports, preferences) in its own database.

## Ownership boundaries

| Layer | Owner | Responsibilities | Forbidden |
| --- | --- | --- | --- |
| Report contracts & shared periods | `@876/core/reports` | `defineReport()`, `createReportRegistry()`, period resolver, query/result/saved/pin/CSV schemas, URL state helpers. | Never imports any product schema or executes queries. |
| Product report catalog | `@876/<product>/reports` (e.g. `@876/billing/reports`) | Declares standard report definitions (`sales`, `payments`, `receivables`, `expenses`, `organizations`). | Never stores definitions in database tables. |
| Report execution & saved state | Owning API service (`apps/billing-api/src/modules/reporting/`, future `apps/time-api`) | Catalog availability filtering, permission checks, query validation, SQL executors, tenant-scoped `saved-reports`, `report-pins`, and `report-preferences`. | Never accepts raw SQL, table names, or join clauses from clients; never stores saved specs in Core. |
| Reports Center UI | `@876/ui/reports` | Pure presentational report viewer, toolbar, print, and CSV trigger wired by host apps (`apps/invoice`). | Never fetches directly, reads sessions, or evaluates permissions. |

## Data and naming contracts

- **Timestamps:** Unix-second integers (`generatedAt`, `asOf`, period boundaries) via `@876/core/timestamps`.
- **Money:** Strings (`z.string()`), never floating-point JSON numbers.
- **Keys and casing:** JSON property names are `camelCase`; report keys, column keys, and enum values are `kebab-case`.
- **Capabilities:** Uses `pin` (not legacy `favorite`), `customize`, `save`, `export`, `print`, `compare`, `group`, `chart`.
- **Permissions:** Reuses existing product permissions (`reports:read` / `reports.view`, plus `reports:export` for CSV exports) rather than introducing snake_case or per-category permission namespaces.
- **Domain ownership:** Finance reports execute exclusively in `apps/billing-api` (serving Invoice and Console; there is no separate `invoice-api`). Timesheet and project time reports belong to `apps/time-api`, not Billing.

## Deferred capabilities

- **Scheduled delivery & async XLSX/email export:** Deferred until durable job scheduling and Communications delivery pipelines are wired; the platform ships synchronous CSV and print.
- **Activity Logs report:** Deferred in Billing because Billing has no standalone activity/audit table (may later source from Communications deliveries or a dedicated audit log).

## Used by

{% used-by targets=["guide:CORE/author-a-shared-report", "architecture:CORE/metrics-query-and-dashboard-architecture"] %}
- 876 Invoice Reports Center (`/reports` and `/api/reports/[key]/export.csv`).
- Billing reporting endpoints (`apps/billing-api/src/modules/reporting/`) and Finance metrics reusing shared reporting repositories.
{% /used-by %}

## Implementation and decisions

{% source path="packages/core/src/reports/definition.ts" symbol="defineReport" role="owner" /%}
{% source path="packages/core/src/reports/periods.ts" role="owner" /%}
{% source path="packages/billing/src/reports/registry.ts" symbol="financeReportRegistry" role="owner" /%}
{% source path="apps/billing-api/src/modules/reporting/report-run.service.ts" role="owner" /%}
{% source path="apps/billing-api/src/modules/reporting/saved-reports.service.ts" role="owner" /%}
{% source path="apps/billing-api/src/modules/reporting/report-pins.service.ts" role="owner" /%}
{% decision id="ADR-028" summary="Unified Time ownership boundary for timesheet and project time reports" status="accepted" /%}
{% decision id="ADR-029" summary="Shared reporting platform" status="accepted" /%}
{% decision id="ADR-034" summary="Extends shared period resolver for metrics and dashboards" status="accepted" /%}
{% decision id="ADR-035" summary="Data Protection export permissions (reports:export)" status="accepted" /%}
