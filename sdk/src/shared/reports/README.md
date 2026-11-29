# Folded reports contracts

This directory is part of the public `@876/projects` SDK. The former
`@876/reports` package is no longer a workspace or publication in this repository.
Reports remain framework-neutral contracts here; consumers use Projects
resource methods. The reference below preserves upstream wire and
contract details rather than an instruction to install the former package.

# `@876/reports`

Framework-neutral contracts for the 876 shared reporting platform. No React, no
database, no product schemas.

## What this package owns

- **`defineReport()`** — validates and returns a typed `ReportDefinition` at
  import time. Throws on constraint violations (duplicate keys, sort field not
  sortable, filter not a column, etc.).
- **Definition types** — `ReportDefinition`, `ReportColumn`, `ReportFilter`,
  `ReportSort`, `FilterOperator`, `ReportCapabilities`, and their Zod schemas.
- **Filter AST** — the validated query schema that a run endpoint parses;
  `parseReportQuery()` validates an incoming request against a definition.
- **Periods** — `relativePeriodKeySchema`, `resolvePeriod()`, and the period
  resolution logic (relative keys → Unix-second boundaries, timezone-aware,
  fiscal-year-aware).
- **Result envelope** — `ReportResult` (rows, totals, pagination cursor,
  `generatedAt` as Unix seconds).
- **Registry utilities** — typed `Map`-based registry helpers used by product
  packages.

This package must never import a product schema (`@876/billing`, `@876/couriers`,
etc.). It is the framework; product packages depend on it, never the reverse.

## Public entry points

| Subpath | Exports |
| --- | --- |
| `@876/reports/definition` | `defineReport`, `ReportDefinition` and related types, all Zod schemas |
| `@876/reports/query` | `parseReportQuery`, query types |
| `@876/reports/periods` | `resolvePeriod`, `relativePeriodKeySchema`, period types |
| `@876/reports/result` | `ReportResult` type and envelope helpers |
| `@876/reports/registry` | Registry map type and helpers |

## Adding a report

See [`docs/reporting/authoring-guide.md`](../../docs/reporting/authoring-guide.md).

The short version: call `defineReport()` in your *product* package
(e.g. `@876/billing/reports`), add an executor to your *service*
(e.g. `billing-api`), and mount `@876/reports-ui` in your *host app*.
Nothing in this package changes when a new report is added to a product.
